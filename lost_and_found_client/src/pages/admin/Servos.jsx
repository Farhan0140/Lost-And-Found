/**
 * /admin/servos — try out and adjust the bolt servo of every locker.
 *
 *   Servo test   On = bolt unlocked, Off = bolt locked. The kiosk ends a test after 60 s.
 *   Angles       where "locked" and "unlocked" are, 0–180°. Saved in the ESP32's flash memory;
 *                the values shown here are the ones the kiosk reported back.
 *
 * Only for a locker nobody is using (available or in maintenance) on an online kiosk.
 * Every action is saved in the audit log with the reason at the top of the page.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, LockOpen, RotateCcw, Save, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Callout, EmptyState, ErrorState, PageLoader } from '../../components/ui/Feedback.jsx';
import { Field, Input } from '../../components/ui/Form.jsx';
import { PageHeader } from '../../components/ui/Layout.jsx';
import { api } from '../../lib/api.js';
import { usePageTitle } from '../../lib/hooks.js';
import { useAdmin } from '../../lib/queries.js';
import { isUnderConstruction, lockerStatus } from '../../lib/statuses.js';

const MIN_REASON = 5;

/** Keep in sync with SERVO_MIN_TRAVEL on the server and in the firmware. */
const MIN_TRAVEL = 10;

// The kiosk polls every second, so an answer normally takes 1–2 s.
const ANSWER_TIMEOUT_MS = 12_000;
const ANSWER_CHECK_MS = 600;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends a command and waits until the kiosk has executed (or refused) it. */
async function runOnKiosk({ path, body }) {
	const { commandId } = await api.post(path, body);
	const giveUpAt = Date.now() + ANSWER_TIMEOUT_MS;

	while (Date.now() < giveUpAt) {
		await pause(ANSWER_CHECK_MS);

		const { command } = await api.get(`/admin/commands/${commandId}`);

		if (command.status === 'done') {
			return command;
		}

		if (command.status === 'failed') {
			throw new Error(
				command.message === 'unknown command type'
					? 'This kiosk’s firmware is too old for servo setup. Upload the new firmware.'
					: `The kiosk refused: ${command.message ?? 'unknown reason'}.`,
			);
		}
	}

	throw new Error('The kiosk did not answer. Check that it is online and try again.');
}

function useKioskCommand() {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: runOnKiosk,
		onSuccess: (command, { success }) => toast.success(success),
		onError: (error) => toast.error(error.message),
		onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
	});
}

function isAngle(value) {
	return Number.isInteger(value) && value >= 0 && value <= 180;
}

/** What is wrong with the two angles: { lockedAngle?, unlockedAngle? } */
function angleErrors({ lockedAngle, unlockedAngle }) {
	const errors = {};

	if (!isAngle(lockedAngle)) {
		errors.lockedAngle = 'Enter a whole number from 0 to 180.';
	}

	if (!isAngle(unlockedAngle)) {
		errors.unlockedAngle = 'Enter a whole number from 0 to 180.';
	} else if (isAngle(lockedAngle) && Math.abs(lockedAngle - unlockedAngle) < MIN_TRAVEL) {
		errors.unlockedAngle = `Must be at least ${MIN_TRAVEL}° away from the locked angle.`;
	}

	return errors;
}

/** Why this locker's servo cannot be moved now, or null. */
function blockedBecause(locker) {
	if (!locker.deviceOnline) {
		return 'The kiosk is offline.';
	}

	if (!['available', 'maintenance'].includes(locker.status)) {
		return 'This locker is in use. Its servo can be set up once it is free or in maintenance.';
	}

	if (!locker.servoAngles) {
		return 'Waiting for the kiosk to report its servo angles (up to 30 s). If this stays, the kiosk needs firmware 1.1.0 or newer.';
	}

	return null;
}

// ─────────────────────────────────────────────────────────────
//  One angle: slider + number
// ─────────────────────────────────────────────────────────────

function AngleField({ label, value, onChange, disabled, error }) {
	return (
		<Field label={label} error={error}>
			<AngleInput label={label} value={value} onChange={onChange} disabled={disabled} />
		</Field>
	);
}

function AngleInput({ label, value, onChange, disabled, ...props }) {
	// Kept exactly as typed: a typo must show an error, never turn into another angle.
	const set = (event) => onChange(event.target.value === '' ? '' : Number(event.target.value));

	return (
		<div className="flex items-center gap-3">
			<input
				type="range"
				min={0}
				max={180}
				value={value === '' ? 0 : value}
				onChange={set}
				disabled={disabled}
				aria-label={`${label} slider`}
				className="h-2 min-w-0 flex-1 cursor-pointer accent-brand disabled:cursor-not-allowed disabled:opacity-50"
			/>
			<Input
				type="number"
				min={0}
				max={180}
				value={value}
				onChange={set}
				disabled={disabled}
				className="max-w-20 text-center font-mono"
				{...props}
			/>
			<span className="text-sm text-subtle" aria-hidden>
				°
			</span>
		</div>
	);
}

// ─────────────────────────────────────────────────────────────
//  One locker
// ─────────────────────────────────────────────────────────────

function ServoCard({ locker, reason, reasonOk }) {
	const [draft, setDraft] = useState(null);

	const test = useKioskCommand();
	const save = useKioskCommand();

	const status = lockerStatus(locker.status, locker.deviceOnline);
	const blocked = blockedBecause(locker);

	const stored = locker.servoAngles;
	const angles = draft ?? stored ?? { lockedAngle: 0, unlockedAngle: 0 };

	const changed =
		stored !== null &&
		(angles.lockedAngle !== stored.lockedAngle ||
			angles.unlockedAngle !== stored.unlockedAngle);

	const errors = changed ? angleErrors(angles) : {};
	const invalid = Object.keys(errors).length > 0;

	const busy = test.isPending || save.isPending;
	const disabled = Boolean(blocked) || !reasonOk || busy;

	const runTest = (on) =>
		test.mutate({
			path: `/admin/lockers/${locker.id}/servo-test`,
			body: { on, reason },
			success: on ? `${locker.label}: bolt unlocked` : `${locker.label}: bolt locked`,
		});

	const saveAngles = () =>
		save.mutate({
			path: `/admin/lockers/${locker.id}/servo-angles`,
			body: { ...angles, reason },
			success: `${locker.label}: angles saved in the kiosk`,
		});

	return (
		<Card
			title={`Locker ${locker.label}`}
			description={`${locker.deviceName} · slot ${locker.slot}`}
			icon={SlidersHorizontal}
			action={
				<Badge tone={status.tone} dot>
					{status.label}
				</Badge>
			}
		>
			<div className="space-y-6">
				{blocked && (
					<Callout tone="warn" icon={TriangleAlert}>
						{blocked}
					</Callout>
				)}

				<section>
					<div className="mb-3 flex items-center justify-between gap-3">
						<h4 className="text-sm font-semibold text-ink">Servo test</h4>
						<p className="text-sm text-muted">
							Now:{' '}
							<span className="font-semibold text-ink">
								{locker.servoLocked === null
									? '—'
									: locker.servoLocked
										? 'Locked'
										: 'Unlocked'}
							</span>
						</p>
					</div>

					<div className="grid grid-cols-2 gap-2">
						<Button
							variant="success"
							icon={LockOpen}
							disabled={disabled}
							loading={test.isPending && test.variables.body.on}
							onClick={() => runTest(true)}
						>
							On (unlock)
						</Button>
						<Button
							variant="outline"
							icon={Lock}
							disabled={disabled}
							loading={test.isPending && !test.variables.body.on}
							onClick={() => runTest(false)}
						>
							Off (lock)
						</Button>
					</div>

					<p className="mt-2 text-xs text-subtle">
						The kiosk ends a test by itself after 60 seconds.
					</p>
				</section>

				<section className="space-y-4 border-t border-line pt-5">
					<h4 className="text-sm font-semibold text-ink">Servo angles</h4>

					<AngleField
						label="Locked angle"
						value={angles.lockedAngle}
						onChange={(lockedAngle) => setDraft({ ...angles, lockedAngle })}
						disabled={Boolean(blocked) || busy}
						error={errors.lockedAngle}
					/>
					<AngleField
						label="Unlocked angle"
						value={angles.unlockedAngle}
						onChange={(unlockedAngle) => setDraft({ ...angles, unlockedAngle })}
						disabled={Boolean(blocked) || busy}
						error={errors.unlockedAngle}
					/>

					<div className="flex flex-wrap items-center gap-2">
						<Button
							icon={Save}
							disabled={disabled || !changed || invalid}
							loading={save.isPending}
							onClick={saveAngles}
						>
							Save to kiosk
						</Button>

						{changed && !busy && (
							<Button variant="ghost" icon={RotateCcw} onClick={() => setDraft(null)}>
								Undo
							</Button>
						)}
					</div>

					{stored && (
						<p className="text-xs text-subtle">
							Saved in the kiosk: locked {stored.lockedAngle}°, unlocked{' '}
							{stored.unlockedAngle}°. Saving moves the bolt to the new angle.
						</p>
					)}
				</section>
			</div>
		</Card>
	);
}

// ─────────────────────────────────────────────────────────────
//  Page
// ─────────────────────────────────────────────────────────────

export function AdminServos() {
	usePageTitle('Servo setup');

	const lockers = useAdmin('/admin/lockers', undefined, { refetchInterval: 4000 });
	const [reason, setReason] = useState('Servo test and calibration');

	if (lockers.isPending) {
		return <PageLoader label="Loading lockers…" />;
	}

	if (lockers.isError) {
		return <ErrorState error={lockers.error} onRetry={lockers.refetch} />;
	}

	const list = lockers.data.lockers.filter((locker) => !isUnderConstruction(locker));
	const reasonOk = reason.trim().length >= MIN_REASON;

	return (
		<>
			<PageHeader
				eyebrow="Admin"
				title="Servo setup"
				description="Test each locker's bolt and set its locked and unlocked angles. The kiosk keeps the angles in its own memory."
			/>

			<Card className="mb-6">
				<Field
					label="Reason"
					required
					hint="Saved in the audit log with every test and every change on this page."
					error={
						reasonOk
							? null
							: `Please give a reason (at least ${MIN_REASON} characters).`
					}
				>
					<Input
						value={reason}
						maxLength={500}
						onChange={(event) => setReason(event.target.value)}
					/>
				</Field>
			</Card>

			{list.length === 0 ? (
				<EmptyState
					icon={Lock}
					title="No lockers yet"
					description="Add a kiosk under Kiosks (ESP32) to create its lockers."
				/>
			) : (
				<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
					{list.map((locker) => (
						<ServoCard
							key={locker.id}
							locker={locker}
							reason={reason.trim()}
							reasonOk={reasonOk}
						/>
					))}
				</div>
			)}
		</>
	);
}
