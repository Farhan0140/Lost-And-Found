/**
 * Turns one audit log row into something an admin can read (no database: see auditFacts.js).
 *
 *     tellStory(row, facts)
 *     → {
 *           group: 'stored', label: 'Put in locker', tone: 'info',
 *           text: 'Nusrat Jahan put the black Samsung phone in locker L1.',
 *           pieces: [{ text: 'Nusrat Jahan', strong: true }, …],     ← the same, with bold parts
 *           note: 'Confirmed by the locker: …',
 *           people: [{ role: 'Found by', name, studentId }, …],
 *           extra: [{ label: 'Match strength', value: '87%' }],
 *           item: { name: 'Black Samsung phone', reportId, status },
 *           journey: [{ key, label, state, at, text }, …],           ← where the item is NOW
 *       }
 *
 * The audit rows themselves are never changed (they are hash-chained). The text is made when
 * the log is read, so old entries get it too.
 */

import { ACTIONS, plain, say } from './auditActions.js';

const LIVE_MATCH = ['auto_matched', 'approved', 'otp_issued', 'collected'];

// ─────────────────────────────────────────────────────────────
//  Names
// ─────────────────────────────────────────────────────────────

/** Colour questions that are about the item itself (not its case, strap, second colour …). */
const MAIN_COLOUR_KEYS = ['body_colour', 'main_colour', 'case_colour'];

const NOT_A_COLOUR = ['dont_know', 'no_case', 'none'];

function mainColour(report) {
	const question = (report.questions ?? []).find((item) => MAIN_COLOUR_KEYS.includes(item.key));
	const code = report.answers?.[question?.key]?.codes?.[0];

	if (!code || NOT_A_COLOUR.includes(code)) {
		return null;
	}

	const label = question.options?.find((option) => option.code === code)?.label ?? code;

	// "Multicolour / pattern" → "multicolour"
	return label.split('/')[0].replace(/_/g, ' ').trim().toLowerCase();
}

function brandOf(report) {
	const text = String(report.answers?.brand?.text ?? '').trim();

	return text.length > 0 && text.length <= 30 ? text : null;
}

/** "Phone" → "phone", but "USB drive" stays. */
function lowerFirst(text) {
	return /^[A-Z]{2}/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

function upperFirst(text) {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "keys", "glasses" and "clothing" take no "a". "Earbuds case" does. */
const NO_ARTICLE = /(keys|headphones|glasses|clothing|jewelry)$/i;

function article(words) {
	return /^(usb|uni|eu)/i.test(words) || !/^[aeiou]/i.test(words) ? 'a' : 'an';
}

/**
 * { name: 'Black Samsung phone', a: 'a black Samsung phone', the: 'the black Samsung phone' }
 * A draft may have no category yet: then it is just "item".
 */
export function itemWords(report) {
	if (!report?.category) {
		return { name: 'Item', plain: 'item', a: 'an item', the: 'the item' };
	}

	const words = [mainColour(report), brandOf(report), lowerFirst(report.category)]
		.filter(Boolean)
		.join(' ');

	return {
		name: upperFirst(words),
		plain: words,
		a: NO_ARTICLE.test(words) ? words : `${article(words)} ${words}`,
		the: `the ${words}`,
	};
}

const dayFormatter = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	timeZone: 'UTC',
});

/** " in Library on 10 Dec 2026" (as the person wrote it in the report). */
function whereWhen(report) {
	if (!report) {
		return '';
	}

	const place = report.zone ? ` in ${report.zone}` : '';
	const day = report.occurredOn
		? ` on ${dayFormatter.format(new Date(`${report.occurredOn}T12:00:00Z`))}`
		: '';

	return place + day;
}

// ─────────────────────────────────────────────────────────────
//  What the entry is about
// ─────────────────────────────────────────────────────────────

/** "report.submitted" is two stages: lost and found. */
function storyActionKey(row, report) {
	if (row.action === 'report.submitted') {
		return `report.submitted:${row.details?.kind ?? report?.kind}`;
	}

	return row.action;
}

/** The report(s) and match this entry is about. */
function subjectsOf(row, facts) {
	const details = row.details ?? {};
	const otp = facts.otps.get(details.otpId);

	let match = null;
	let report = null;

	if (row.entity_type === 'match') {
		match = facts.matches.get(row.entity_id) ?? null;
	} else if (otp?.matchId) {
		match = facts.matches.get(otp.matchId) ?? null;
	}

	if (row.entity_type === 'report') {
		report = facts.reports.get(row.entity_id) ?? null;
	} else if (row.entity_type === 'overflow_report') {
		report = facts.reports.get(facts.overflow.get(row.entity_id)) ?? null;
	} else if (details.reportId) {
		report = facts.reports.get(details.reportId) ?? null;
	} else if (otp && !match) {
		report = facts.reports.get(otp.reportId) ?? null;
	}

	let found = report?.kind === 'found' ? report : null;
	let lost = report?.kind === 'lost' ? report : null;

	if (match) {
		found = facts.reports.get(match.foundId) ?? null;
		lost = facts.reports.get(match.lostId) ?? null;
	}

	return { otp, match, report: report ?? found ?? lost, found, lost };
}

/** The match that counts today, e.g. for a found report: who owns the item now. */
function currentMatch({ match, found, lost }, facts) {
	if (match && LIVE_MATCH.includes(match.status)) {
		return match;
	}

	return facts.liveMatches.get(found?.id ?? lost?.id) ?? null;
}

// ─────────────────────────────────────────────────────────────
//  People
// ─────────────────────────────────────────────────────────────

function actorOf(row, facts) {
	if (row.actor_type === 'user' || row.actor_type === 'admin') {
		const user = facts.users.get(row.actor_id);

		return {
			type: row.actor_type,
			name: user?.name ?? `Unknown ${row.actor_type}`,
			studentId: user?.studentId ?? null,
		};
	}

	if (row.actor_type === 'device') {
		return { type: 'device', name: kioskName(row.actor_id), studentId: null };
	}

	return {
		type: 'system',
		name: row.actor_id === 'ai' ? 'The AI' : 'SmartFind',
		studentId: null,
	};
}

function kioskName(deviceId) {
	if (!deviceId) {
		return 'the kiosk';
	}

	// "KIOSK-01" already says what it is
	return /kiosk/i.test(deviceId) ? deviceId : `kiosk ${deviceId}`;
}

const ACTOR_ROLE = { user: 'Student', admin: 'Admin', device: 'Kiosk', system: 'Automatic' };

/**
 * Who did it, whose item it is, who found it and who has it now. "Nobody yet" is shown on
 * purpose: an admin should not have to guess whether something is missing or did not happen.
 */
function peopleOf({ actor, words, subjects, current, facts }) {
	const { match, found, lost } = subjects;

	const people = [
		{
			role: actor.type === 'device' ? 'Recorded by' : 'Done by',
			name: actor.name,
			studentId: actor.studentId,
			hint: ACTOR_ROLE[actor.type],
		},
	];

	// The kiosk only saw the code, so this is the person the code was given to.
	const doer = { finder: found, owner: lost }[words?.by]?.user;

	if (doer) {
		people.unshift({ role: 'Done by', ...doer, hint: 'used their locker code' });
	}

	const submitted = found?.submittedAt || lost?.submittedAt;

	if (!submitted) {
		return people;
	}

	const currentFound = found ?? facts.reports.get(current?.foundId) ?? null;
	const currentLost = current ? (facts.reports.get(current.lostId) ?? null) : lost;

	const person = (role, user, hint) => ({
		role,
		name: user?.name ?? (role === 'Owner' ? 'Not known yet' : 'Nobody yet'),
		studentId: user?.studentId ?? null,
		hint: hint ?? null,
		missing: !user,
	});

	people.push(person('Found by', currentFound?.user));

	// A match that fell through: show who it was about, without calling them the owner.
	const fellThrough = match && !LIVE_MATCH.includes(match.status) && lost;

	if (fellThrough && lost !== currentLost) {
		people.push(person('Compared with', lost.user, matchEnding(match.status)));
		people.push(person('Owner', current ? currentLost?.user : null));
	} else if (fellThrough && !current) {
		people.push(person('Compared with', lost.user, matchEnding(match.status)));
		people.push(person('Owner', null));
	} else {
		people.push(person(lost && !current ? 'Lost by' : 'Owner', currentLost?.user ?? null));
	}

	const received = current?.status === 'collected' ? currentLost?.user : null;

	people.push(person('Received by', received ?? null));

	return people;
}

function matchEnding(status) {
	const words = {
		review: 'waiting for an admin',
		rejected: 'not the owner',
		expired: 'match released',
		superseded: 'another match was chosen',
	};

	return words[status] ?? null;
}

// ─────────────────────────────────────────────────────────────
//  Where the item is now
// ─────────────────────────────────────────────────────────────

/** Why an item will never reach a locker. */
const NEVER_STORED = {
	cancelled: 'The report was cancelled',
	discarded: 'The draft was deleted',
	abandoned: 'It was never handed in',
	overflow: 'Too big for a locker: admin desk',
};

function step(key, label, done, at, text) {
	return { key, label, state: done ? 'done' : 'waiting', at: done ? at : null, text };
}

function stopped(key, label, text) {
	return { key, label, state: 'stopped', at: null, text };
}

/** Reported lost → reported found → in a locker → matched → claimed → returned. */
function journeyOf({ subjects, current, facts }) {
	const found = subjects.found ?? facts.reports.get(current?.foundId) ?? null;
	const matchedLost = current ? facts.reports.get(current.lostId) : null;
	const lost = matchedLost ?? (subjects.match ? null : subjects.lost);

	if (!found?.submittedAt && !lost?.submittedAt) {
		return [];
	}

	const steps = [];
	const times = facts.matchTimes.get(current?.id) ?? {};

	if (lost) {
		steps.push(step('lost', 'Reported lost', true, lost.submittedAt, `by ${lost.user.name}`));
	}

	if (found) {
		steps.push(
			step('found', 'Reported found', true, found.submittedAt, `by ${found.user.name}`),
		);
	} else if (lost.status === 'cancelled') {
		steps.push(stopped('found', 'Reported found', 'The report was cancelled'));

		return steps;
	} else {
		steps.push(step('found', 'Reported found', false, null, 'Nobody has found it yet'));
	}

	if (found?.storedAt) {
		steps.push(
			step(
				'stored',
				'Put in a locker',
				true,
				found.storedAt,
				`Locker ${found.locker ?? '—'}`,
			),
		);
	} else if (found && NEVER_STORED[found.status]) {
		steps.push(stopped('stored', 'Put in a locker', NEVER_STORED[found.status]));

		return steps;
	} else {
		steps.push(step('stored', 'Put in a locker', false, null, 'Not in a locker yet'));
	}

	if (found?.status === 'unclaimed_expired') {
		steps.push(stopped('matched', 'Matched with owner', 'Nobody claimed it in 10 days'));

		return steps;
	}

	const owner = matchedLost?.user.name;

	steps.push(
		step(
			'matched',
			'Matched with owner',
			Boolean(current),
			times.matchedAt ?? null,
			current ? owner : 'No owner found yet',
		),
	);

	const claimed = Boolean(current && times.claimedAt);

	steps.push(
		step(
			'claimed',
			'Claimed',
			claimed,
			times.claimedAt ?? null,
			claimed ? `by ${owner}` : 'Nobody has claimed it yet',
		),
	);

	const returned = current?.status === 'collected';

	steps.push(
		step(
			'returned',
			'Returned',
			returned,
			found?.collectedAt ?? null,
			returned ? `${owner} received it` : 'Not returned yet',
		),
	);

	return steps;
}

// ─────────────────────────────────────────────────────────────
//  The whole story
// ─────────────────────────────────────────────────────────────

function lockerLabel(row, { otp, report }, command, facts) {
	const locker =
		row.details?.locker ??
		command?.locker ??
		otp?.locker ??
		(row.entity_type === 'locker' ? facts.lockers.get(Number(row.entity_id)) : null) ??
		null;

	// Only a stored item has a locker of its own (e.g. "unclaimed" entries).
	return locker ?? (report?.storedAt ? report.locker : null);
}

/** Never "unknown" in the middle of a sentence when the entry has no such person. */
function nameOf(user, fallback) {
	return user?.name ?? fallback;
}

export function tellStory(row, facts) {
	const details = row.details ?? {};
	const subjects = subjectsOf(row, facts);
	const { match, report, found, lost } = subjects;

	const current = currentMatch(subjects, facts);
	const actor = actorOf(row, facts);
	const command = facts.commands.get(row.entity_id) ?? null;
	const label = lockerLabel(row, subjects, command, facts);

	// A match: the finder's description names the item, because that is what is in the locker.
	const item = itemWords(found ?? report);
	const subjectUser = row.entity_type === 'user' ? facts.users.get(row.entity_id) : null;

	const studentName = details.fullName ?? facts.students.get(row.entity_id);

	const context = {
		row,
		details,
		match,
		report,
		found,
		lost,
		item,
		command,
		kind: report?.kind ?? details.kind ?? 'found',
		actor: upperFirst(actor.name),
		reporter: nameOf(report?.user, 'A student'),
		finder: nameOf(found?.user, 'the finder'),
		owner: nameOf(lost?.user, 'the owner'),
		subject: nameOf(subjectUser, details.studentId ?? 'a user'),
		commandBy: nameOf(facts.users.get(command?.issuedBy), 'an admin'),
		whereWhen: whereWhen(report),
		locker: label ? `locker ${label}` : 'a locker',
		lockerStart: label ? `Locker ${label}` : 'A locker',
		kiosk: kioskName(row.entity_type === 'device' ? row.entity_id : row.actor_id),
		zone: details.name ?? facts.zones.get(Number(row.entity_id)) ?? `#${row.entity_id}`,
		student: studentName ? `${studentName} (${row.entity_id})` : String(row.entity_id),
		category:
			facts.categories.get(Number(details.categoryId)) ??
			facts.questionSets.get(Number(row.entity_id)) ??
			'a category',
	};

	const words = ACTIONS[storyActionKey(row, report)];
	const pieces = words ? words.tell(context) : unknownAction(row, context);

	const first = pieces[0];

	// "the finder …" at the start of a sentence → "The finder …"
	if (first) {
		pieces[0] = { ...first, text: upperFirst(first.text) };
	}

	const journey = journeyOf({ subjects, current, facts });
	const main = found ?? report;

	return {
		group: words?.group ?? 'other',
		label: words?.label ?? readable(row.action),
		tone: words?.tone ?? 'neutral',
		text: pieces.map((piece) => piece.text).join(''),
		pieces,
		note: words?.note?.(context) ?? null,
		people: peopleOf({ actor, words, subjects, current, facts }),
		extra: (words?.extra?.(context) ?? []).map(([name, value]) => ({ label: name, value })),
		locker: label,
		item: main
			? { reportId: main.id, kind: main.kind, name: item.name, status: main.status }
			: null,
		journey,
	};
}

/** "some.new_action" → "Some new action". Only for actions nobody wrote words for. */
function readable(action) {
	return upperFirst(String(action).replace(/[._]+/g, ' '));
}

function unknownAction(row, context) {
	return say`${context.actor}: ${plain(readable(row.action).toLowerCase())}.`;
}
