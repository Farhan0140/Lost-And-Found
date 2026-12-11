/**
 * Live status while a locker is open: "Item detected. Close the door".
 * The kiosk's LCD shows the same step at the same time.
 *
 *     <LockerActivity activity={report.lockerActivity} />
 *
 * Renders nothing when no locker is in use. Also shows a toast when it finishes.
 */

import clsx from 'clsx';
import {
	Check,
	CircleCheck,
	CircleX,
	DoorOpen,
	LoaderCircle,
	TriangleAlert,
	WifiOff,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

import { lockerMessage, lockerSteps } from '../lib/lockerActivity.js';

const TONE = {
	info: { box: 'border-info/30 bg-info/8', text: 'text-info' },
	ok: { box: 'border-ok/30 bg-ok/8', text: 'text-ok' },
	warn: { box: 'border-warn/35 bg-warn/8', text: 'text-warn' },
	bad: { box: 'border-bad/30 bg-bad/8', text: 'text-bad' },
};

const STAGE_ICON = {
	unlocked: DoorOpen,
	door_open: DoorOpen,
	item_moved: TriangleAlert,
	door_warning: TriangleAlert,
	checking: LoaderCircle,
	done: CircleCheck,
	failed: CircleX,
};

/** A toast when the step changes to a warning or a result (not when the page is opened). */
function useActivityToast(activity) {
	const last = useRef(null);

	useEffect(() => {
		const before = last.current;
		last.current = activity ? { id: activity.id, stage: activity.stage } : null;

		if (!activity || before?.id !== activity.id || before.stage === activity.stage) {
			return;
		}

		const { title, text } = lockerMessage(activity) ?? {};

		// One toast per locker visit: a new one replaces the old one.
		const options = { id: `locker-${activity.id}`, description: text };

		if (activity.stage === 'done') {
			toast.success(title, options);
		} else if (activity.stage === 'failed') {
			toast.error(title, options);
		} else if (activity.stage === 'door_warning') {
			toast.warning(title, options);
		}
	}, [activity]);
}

export function LockerActivity({ activity, className }) {
	useActivityToast(activity);

	const message = lockerMessage(activity);

	if (!message) {
		return null;
	}

	// The page itself celebrates a collected item.
	if (activity.stage === 'done' && activity.action === 'collect') {
		return null;
	}

	const Icon = STAGE_ICON[activity.stage] ?? DoorOpen;
	const tone = TONE[message.tone];

	return (
		<motion.section
			initial={{ opacity: 0, y: 8 }}
			animate={{ opacity: 1, y: 0 }}
			role="status"
			aria-live="polite"
			data-stage={activity.stage}
			className={clsx('rounded-2xl border p-5', tone.box, className)}
		>
			<div className="flex gap-4">
				<Icon
					className={clsx(
						'mt-0.5 size-7 shrink-0',
						tone.text,
						activity.stage === 'checking' && 'animate-spin',
					)}
					aria-hidden
				/>
				<div className="min-w-0">
					<p className={clsx('text-lg font-bold', tone.text)}>{message.title}</p>
					<p className="mt-0.5 text-sm text-ink/80">{message.text}</p>
				</div>
			</div>

			{activity.stage !== 'failed' && (
				<ol className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
					{lockerSteps(activity).map((step) => (
						<li
							key={step.label}
							className={clsx(
								'flex items-center gap-2 text-sm',
								step.done ? 'font-medium text-ink' : 'text-muted',
							)}
						>
							<span
								className={clsx(
									'grid size-5 shrink-0 place-items-center rounded-full border',
									step.done ? 'border-ok bg-ok/15 text-ok' : 'border-line-strong',
								)}
							>
								{step.done && (
									<Check className="size-3" strokeWidth={3} aria-label="done" />
								)}
							</span>
							{step.label}
						</li>
					))}
				</ol>
			)}

			{activity.live && !activity.kioskOnline && (
				<p className="mt-4 flex items-center gap-2 text-sm text-warn">
					<WifiOff className="size-4 shrink-0" aria-hidden />
					The kiosk is offline, so this may be out of date.
				</p>
			)}
		</motion.section>
	);
}
