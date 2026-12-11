/**
 * /admin/audit — who did what, with which item, and when.
 * /admin/audit?item=<report id> — everything that happened to one item.
 *
 * Entries cannot be changed: each one stores the hash of the one before it, so editing or
 * deleting an old entry breaks the chain. "Verify chain" re-computes every hash on the server
 * and reports the first broken entry, if any.
 */

import { History, ScrollText, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { Button } from '../../components/ui/Button.jsx';
import { Callout, EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback.jsx';
import { Input, SearchInput, Select } from '../../components/ui/Form.jsx';
import { PageHeader, Pagination, Tabs } from '../../components/ui/Layout.jsx';
import { api } from '../../lib/api.js';
import {
	campusDate,
	CAMPUS_UTC_OFFSET,
	daysAgoInCampus,
	formatDay,
	todayInCampus,
} from '../../lib/format.js';
import { useDebounced, usePageTitle } from '../../lib/hooks.js';
import { useAdmin } from '../../lib/queries.js';
import { AuditEntry } from './AuditEntry.jsx';
import { PAGE_SIZE } from './shared.jsx';

/** The stages of an item, in order, then the rest (backend: GROUPS in auditActions.js). */
const TABS = [
	{ value: 'all', label: 'Everything' },
	{ value: 'lost', label: 'Reported lost' },
	{ value: 'found', label: 'Reported found' },
	{ value: 'stored', label: 'Put in locker' },
	{ value: 'matched', label: 'Matched' },
	{ value: 'claimed', label: 'Claimed' },
	{ value: 'returned', label: 'Returned' },
	{ value: 'problem', label: 'Problems' },
	{ value: 'other', label: 'Other' },
];

const ACTORS = [
	{ value: 'user', label: 'Students' },
	{ value: 'admin', label: 'Admins' },
	{ value: 'device', label: 'Kiosks' },
	{ value: 'system', label: 'Automatic' },
];

const NO_FILTERS = { group: 'all', actorType: '', search: '', from: '', to: '' };

/** "2026-12-11" (a campus day) → the moment it starts or ends. */
function dayStart(day) {
	return day ? new Date(`${day}T00:00:00${CAMPUS_UTC_OFFSET}`).toISOString() : undefined;
}

function dayEnd(day) {
	return day ? new Date(`${day}T23:59:59.999${CAMPUS_UTC_OFFSET}`).toISOString() : undefined;
}

/** Newest first → [{ day, entries }] */
function groupByDay(entries) {
	const days = [];

	for (const entry of entries) {
		const day = campusDate(entry.at);
		const last = days.at(-1);

		if (last?.day === day) {
			last.entries.push(entry);
		} else {
			days.push({ day, entries: [entry] });
		}
	}

	return days;
}

function dayTitle(day) {
	if (day === todayInCampus()) {
		return 'Today';
	}

	return day === daysAgoInCampus(1) ? 'Yesterday' : formatDay(day);
}

function LoadingList() {
	return (
		<div className="divide-y divide-line rounded-2xl border border-line bg-surface">
			{Array.from({ length: 6 }, (_, index) => (
				<div key={index} className="flex gap-4 px-5 py-5">
					<Skeleton className="size-10 rounded-xl" />
					<div className="flex-1 space-y-2">
						<Skeleton className="h-4 w-32" />
						<Skeleton className="h-4 w-3/4" />
					</div>
				</div>
			))}
		</div>
	);
}

/** Result of "Verify chain". */
function Verification({ result }) {
	if (result.ok) {
		return (
			<Callout tone="ok" icon={ShieldCheck} title="Chain intact">
				All {result.checked} entries match their hashes.
			</Callout>
		);
	}

	return (
		<Callout tone="bad" icon={ShieldAlert} title="Chain broken">
			{result.firstBrokenId ? `Entry #${result.firstBrokenId}: ` : ''}
			{result.problem}
		</Callout>
	);
}

export function AdminAudit() {
	usePageTitle('Audit log');

	const [params, setParams] = useSearchParams();
	const itemId = params.get('item') ?? undefined;

	const [page, setPage] = useState(1);
	const [filters, setFilters] = useState(NO_FILTERS);
	const search = useDebounced(filters.search.trim(), 350);

	const [verifying, setVerifying] = useState(false);
	const [verification, setVerification] = useState(null);

	const entries = useAdmin('/admin/audit', {
		group: filters.group === 'all' ? undefined : filters.group,
		actorType: filters.actorType || undefined,
		search: search || undefined,
		from: dayStart(filters.from),
		to: dayEnd(filters.to),
		itemId,
		page,
		pageSize: PAGE_SIZE,
	});

	const verify = async () => {
		setVerifying(true);

		try {
			setVerification(await api.get('/admin/audit/verify'));
		} catch (error) {
			setVerification({ ok: false, problem: error.message });
		} finally {
			setVerifying(false);
		}
	};

	const change = (name) => (value) => {
		setFilters((current) => ({ ...current, [name]: value }));
		setPage(1);
	};

	/** One item's history starts without filters, so nothing of it is hidden. */
	const showItem = (reportId) => {
		setFilters(NO_FILTERS);
		setPage(1);
		setParams({ item: reportId });
		window.scrollTo({ top: 0, behavior: 'smooth' });
	};

	const showEverything = () => {
		setFilters(NO_FILTERS);
		setPage(1);
		setParams({});
	};

	const filtered = Object.keys(NO_FILTERS).some((name) => filters[name] !== NO_FILTERS[name]);
	const list = entries.data?.entries ?? [];

	return (
		<>
			<PageHeader
				eyebrow="Admin"
				title="Audit log"
				description="Who did what, with which item, and when. Entries cannot be edited or deleted."
				actions={
					<Button icon={ShieldQuestion} loading={verifying} onClick={verify}>
						Verify chain
					</Button>
				}
			/>

			<AnimatePresence>
				{verification && (
					<motion.div
						initial={{ opacity: 0, y: -8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0 }}
						className="mb-6"
					>
						<Verification result={verification} />
					</motion.div>
				)}
			</AnimatePresence>

			{itemId && (
				<Callout
					tone="brand"
					icon={History}
					title="History of one item"
					className="mb-4"
					action={
						<Button size="sm" variant="outline" onClick={showEverything}>
							Show all items
						</Button>
					}
				>
					Only entries about this item are shown.
				</Callout>
			)}

			<Tabs
				id="audit"
				items={TABS}
				value={filters.group}
				onChange={change('group')}
				className="mb-4"
			/>

			<div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_12rem_auto_auto]">
				<SearchInput
					value={filters.search}
					onChange={change('search')}
					placeholder="Name, student ID, item or locker"
				/>

				<Select
					value={filters.actorType}
					onChange={(event) => change('actorType')(event.target.value)}
					aria-label="Done by"
				>
					<option value="">Done by anyone</option>
					{ACTORS.map((actor) => (
						<option key={actor.value} value={actor.value}>
							{actor.label}
						</option>
					))}
				</Select>

				<label className="flex items-center gap-2 text-sm text-muted">
					<span className="w-10 shrink-0 sm:w-auto">From</span>
					<Input
						type="date"
						value={filters.from}
						max={filters.to || todayInCampus()}
						onChange={(event) => change('from')(event.target.value)}
					/>
				</label>

				<label className="flex items-center gap-2 text-sm text-muted">
					<span className="w-10 shrink-0 sm:w-auto">To</span>
					<Input
						type="date"
						value={filters.to}
						min={filters.from}
						max={todayInCampus()}
						onChange={(event) => change('to')(event.target.value)}
					/>
				</label>
			</div>

			{entries.isError ? (
				<ErrorState error={entries.error} onRetry={entries.refetch} />
			) : entries.isPending ? (
				<LoadingList />
			) : list.length === 0 ? (
				<EmptyState
					icon={ScrollText}
					title="Nothing found"
					description={
						filtered
							? 'No entry matches these filters.'
							: 'Nothing has been recorded here yet.'
					}
					action={
						filtered && (
							<Button
								variant="outline"
								onClick={() => {
									setFilters(NO_FILTERS);
									setPage(1);
								}}
							>
								Clear filters
							</Button>
						)
					}
				/>
			) : (
				<>
					{groupByDay(list).map(({ day, entries: ofDay }) => (
						<section key={day} className="mb-6">
							<h2 className="mb-2 text-sm font-semibold text-muted">
								{dayTitle(day)}
							</h2>
							<ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
								{ofDay.map((entry) => (
									<AuditEntry
										key={entry.id}
										entry={entry}
										onShowItem={showItem}
									/>
								))}
							</ul>
						</section>
					))}

					<Pagination
						page={page}
						pageSize={PAGE_SIZE}
						total={entries.data.total}
						onChange={(next) => {
							setPage(next);
							window.scrollTo({ top: 0, behavior: 'smooth' });
						}}
					/>
				</>
			)}
		</>
	);
}
