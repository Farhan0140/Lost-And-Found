/**
 * One entry of the audit log, in plain words.
 *
 *     <AuditSentence pieces={story.pieces} />     the sentence, with names in bold
 *     <AuditEntry entry={entry} onShowItem={…} /> a row that opens to show people + progress
 *
 * The server writes all the text (backend: modules/audit/auditActions.js). An entry says what
 * happened THEN; "Where the item is now" says what is true today.
 */

import clsx from 'clsx';
import {
	Archive,
	Box,
	Check,
	ChevronDown,
	Cpu,
	FileText,
	History,
	KeyRound,
	Link2,
	ListChecks,
	Lock,
	MapPin,
	Minus,
	PackageCheck,
	PackageOpen,
	PackageSearch,
	TriangleAlert,
	User,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { formatDateTime, formatDay, formatTime } from '../../lib/format.js';

// ─────────────────────────────────────────────────────────────
//  Icons and colours
// ─────────────────────────────────────────────────────────────

const GROUP_ICONS = {
	lost: PackageSearch,
	found: PackageOpen,
	stored: Lock,
	matched: Link2,
	claimed: KeyRound,
	returned: PackageCheck,
	problem: TriangleAlert,
};

const ENTITY_ICONS = {
	user: User,
	university_student: User,
	locker: Box,
	device: Cpu,
	device_command: Cpu,
	question_set: ListChecks,
	zone: MapPin,
	match: Link2,
	overflow_report: Archive,
};

const ICON_TONES = {
	neutral: 'bg-surface-2 text-muted',
	brand: 'bg-brand/12 text-brand-strong',
	accent: 'bg-accent/12 text-accent-strong',
	info: 'bg-info/12 text-info',
	ok: 'bg-ok/12 text-ok',
	warn: 'bg-warn/12 text-warn',
	bad: 'bg-bad/12 text-bad',
};

// ─────────────────────────────────────────────────────────────
//  The sentence
// ─────────────────────────────────────────────────────────────

export function AuditSentence({ pieces, className }) {
	return (
		<span className={className}>
			{pieces.map((piece, index) =>
				piece.strong ? (
					<strong key={index} className="font-semibold text-ink">
						{piece.text}
					</strong>
				) : (
					<span key={index}>{piece.text}</span>
				),
			)}
		</span>
	);
}

// ─────────────────────────────────────────────────────────────
//  Details
// ─────────────────────────────────────────────────────────────

function Heading({ children, hint }) {
	return (
		<div className="mb-3">
			<h4 className="text-sm font-semibold text-ink">{children}</h4>
			{hint && <p className="text-xs text-subtle">{hint}</p>}
		</div>
	);
}

function Fact({ label, children }) {
	return (
		<div className="flex gap-4 py-2">
			<dt className="w-28 shrink-0 text-sm text-subtle">{label}</dt>
			<dd className="min-w-0 flex-1 break-words text-sm text-ink">{children}</dd>
		</div>
	);
}

/** "Nusrat Jahan  2125051004 · Student" */
function Person({ person }) {
	if (person.missing) {
		return <span className="text-subtle">{person.name}</span>;
	}

	const more = [person.studentId, person.hint].filter(Boolean).join(' · ');

	return (
		<>
			<span className="font-medium">{person.name}</span>
			{more && <span className="block text-xs text-subtle">{more}</span>}
		</>
	);
}

const STEP_STYLES = {
	done: 'border-ok bg-ok text-white',
	waiting: 'border-line-strong bg-surface text-subtle',
	stopped: 'border-warn bg-warn/12 text-warn',
};

const STEP_WORDS = { done: 'Done', waiting: 'Not yet', stopped: 'Stopped' };

function JourneyStep({ step, last, nextDone }) {
	return (
		<li className="relative flex gap-3 pb-4 last:pb-0">
			{/* the line down to the next step */}
			{!last && (
				<span
					aria-hidden
					className={clsx(
						'absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5',
						nextDone ? 'bg-ok' : 'bg-line',
					)}
				/>
			)}

			<span
				className={clsx(
					'grid size-6 shrink-0 place-items-center rounded-full border-2',
					STEP_STYLES[step.state],
				)}
				title={STEP_WORDS[step.state]}
			>
				{step.state === 'done' && <Check className="size-3.5" strokeWidth={3} />}
				{step.state === 'stopped' && <Minus className="size-3.5" strokeWidth={3} />}
				<span className="sr-only">{STEP_WORDS[step.state]}</span>
			</span>

			<div className="min-w-0 pt-0.5">
				<p
					className={clsx(
						'text-sm',
						step.state === 'waiting' ? 'text-muted' : 'font-semibold text-ink',
					)}
				>
					{step.label}
				</p>
				<p className="text-xs text-subtle">
					{[step.text, step.at && formatDateTime(step.at)].filter(Boolean).join(' · ')}
				</p>
			</div>
		</li>
	);
}

function AuditDetails({ entry, onShowItem }) {
	const { story } = entry;

	return (
		<div className="border-t border-line bg-surface-2/30 px-4 py-5 sm:px-5 sm:pl-[4.75rem]">
			<div className="grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-2">
				<div>
					<Heading>Details</Heading>
					<dl className="divide-y divide-line">
						<Fact label="When">
							{formatDay(entry.at)}, {formatTime(entry.at)}
						</Fact>

						{story.people.map((person) => (
							<Fact key={person.role} label={person.role}>
								<Person person={person} />
							</Fact>
						))}

						{story.item && <Fact label="Item">{story.item.name}</Fact>}
						{story.locker && <Fact label="Locker">{story.locker}</Fact>}
						{entry.reason && <Fact label="Reason given">{entry.reason}</Fact>}

						{story.extra.map((item) => (
							<Fact key={item.label} label={item.label}>
								{item.value}
							</Fact>
						))}
					</dl>
				</div>

				{story.journey.length > 0 && (
					<div>
						<Heading hint="Today, not at the time of this entry">
							Where the item is now
						</Heading>
						<ol>
							{story.journey.map((step, index) => (
								<JourneyStep
									key={step.key}
									step={step}
									last={index === story.journey.length - 1}
									nextDone={story.journey[index + 1]?.state === 'done'}
								/>
							))}
						</ol>
					</div>
				)}
			</div>

			<div className="mt-5 flex flex-wrap items-center gap-2">
				{story.item && onShowItem && (
					<Button
						size="sm"
						variant="secondary"
						icon={History}
						onClick={() => onShowItem(story.item.reportId)}
					>
						Full history of this item
					</Button>
				)}

				{story.item && (
					<Button
						as={Link}
						to={`/admin/reports/${story.item.reportId}`}
						size="sm"
						variant="outline"
						icon={FileText}
					>
						Open report
					</Button>
				)}

				<p className="w-full break-all text-xs text-subtle sm:ml-auto sm:w-auto">
					Record #{entry.id} · {entry.action} · fingerprint {entry.hash?.slice(0, 12)}
				</p>
			</div>
		</div>
	);
}

// ─────────────────────────────────────────────────────────────
//  The row
// ─────────────────────────────────────────────────────────────

export function AuditEntry({ entry, onShowItem }) {
	const [open, setOpen] = useState(false);

	const { story } = entry;
	const Icon = GROUP_ICONS[story.group] ?? ENTITY_ICONS[entry.entity_type] ?? FileText;

	return (
		<li data-group={story.group}>
			<button
				type="button"
				onClick={() => setOpen((value) => !value)}
				aria-expanded={open}
				className="flex w-full items-start gap-4 px-4 py-4 text-left transition-colors hover:bg-surface-2/40 sm:px-5"
			>
				<span
					className={clsx(
						'hidden size-10 shrink-0 place-items-center rounded-xl sm:grid',
						ICON_TONES[story.tone] ?? ICON_TONES.neutral,
					)}
				>
					<Icon className="size-[18px]" aria-hidden />
				</span>

				<span className="min-w-0 flex-1">
					<span className="mb-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
						<Badge tone={story.tone}>{story.label}</Badge>
						<span className="text-xs tabular-nums text-subtle">
							{formatTime(entry.at)}
						</span>
					</span>

					<AuditSentence
						pieces={story.pieces}
						className="block text-[15px] leading-relaxed text-muted [overflow-wrap:anywhere]"
					/>

					{story.note && (
						<span className="mt-0.5 block text-sm text-subtle">{story.note}</span>
					)}

					{entry.reason && (
						<span className="mt-0.5 block text-sm text-subtle [overflow-wrap:anywhere]">
							Reason: {entry.reason}
						</span>
					)}
				</span>

				<ChevronDown
					className={clsx(
						'mt-1 size-4 shrink-0 text-subtle transition-transform',
						open && 'rotate-180',
					)}
					aria-hidden
				/>
			</button>

			<AnimatePresence initial={false}>
				{open && (
					<motion.div
						initial={{ height: 0, opacity: 0 }}
						animate={{ height: 'auto', opacity: 1 }}
						exit={{ height: 0, opacity: 0 }}
						transition={{ duration: 0.2 }}
						className="overflow-hidden"
					>
						<AuditDetails entry={entry} onShowItem={onShowItem} />
					</motion.div>
				)}
			</AnimatePresence>
		</li>
	);
}
