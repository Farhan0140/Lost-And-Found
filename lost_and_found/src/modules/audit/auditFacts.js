/**
 * Database side of the readable audit log.
 *
 *     const stories = await tellStories(rows);          one story per audit row, same order
 *     const links = await linksOfSearch('nusrat');      which rows a search text is about
 *     const links = await linksOfItem(reportId);        which rows one item is about
 *
 * One page of the log needs about ten small queries, whatever its length.
 */

import { query } from '../../db/pool.js';
import { tellStory } from './auditStory.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Unique, real UUIDs only: entity_id is plain text and may hold anything. */
function uuids(values) {
	return [...new Set(values.filter((value) => UUID.test(value ?? '')))];
}

function numbers(values) {
	return [...new Set(values.map(Number).filter(Number.isInteger))];
}

/** Rows → Map(id → row) */
function byId(rows, value = (row) => row) {
	return new Map(rows.map((row) => [row.id, value(row)]));
}

/** entity_ids of the rows with this entity_type */
function entities(rows, type) {
	return rows.filter((row) => row.entity_type === type).map((row) => row.entity_id);
}

// ─────────────────────────────────────────────────────────────
//  Loading what the stories need
// ─────────────────────────────────────────────────────────────

async function loadOtps(ids) {
	const { rows } = await query(
		`
		select o.id, o.report_id, o.match_id, l.label as locker
		from otps o
		join lockers l on l.id = o.locker_id
		where o.id = any($1::uuid[])
		`,
		[ids],
	);

	return byId(rows, (row) => ({
		reportId: row.report_id,
		matchId: row.match_id,
		locker: row.locker,
	}));
}

const toMatch = (row) => ({
	id: row.id,
	foundId: row.found_report_id,
	lostId: row.lost_report_id,
	status: row.status,
});

async function loadMatches(ids) {
	const { rows } = await query(
		'select id, found_report_id, lost_report_id, status from matches where id = any($1::uuid[])',
		[ids],
	);

	return byId(rows, toMatch);
}

/** The match that counts now for each report: at most one per report (see migration 001). */
async function loadLiveMatches(reportIds) {
	const { rows } = await query(
		`
		select id, found_report_id, lost_report_id, status
		from matches
		where (found_report_id = any($1::uuid[]) or lost_report_id = any($1::uuid[]))
		  and status in ('auto_matched', 'approved', 'otp_issued', 'collected')
		`,
		[reportIds],
	);

	const result = new Map();

	for (const row of rows) {
		const match = toMatch(row);

		result.set(match.foundId, match);
		result.set(match.lostId, match);
	}

	return result;
}

/** When each match was made, and when its owner first asked for a code. */
async function loadMatchTimes(matchIds) {
	const { rows } = await query(
		`
		select m.id,
		       (select min(a.at) from audit_log a
		        where a.entity_type = 'match' and a.entity_id = m.id::text
		          and a.action in ('match.auto_matched', 'match.approved')) as matched_at,
		       (select min(o.created_at) from otps o
		        where o.match_id = m.id and o.action = 'collect') as claimed_at
		from matches m
		where m.id = any($1::uuid[])
		`,
		[matchIds],
	);

	return byId(rows, (row) => ({ matchedAt: row.matched_at, claimedAt: row.claimed_at }));
}

async function loadReports(ids) {
	const { rows } = await query(
		`
		select r.id, r.kind, r.status, r.answers, r.occurred_on, r.submitted_at, r.first_stored_at,
		       r.collected_at, r.question_set_id, c.name as category, z.name as zone, l.label as locker,
		       u.full_name, u.student_id
		from reports r
		join users u on u.id = r.user_id
		left join categories c on c.id = r.category_id
		left join campus_zones z on z.id = r.zone_id
		left join lockers l on l.id = r.locker_id
		where r.id = any($1::uuid[])
		`,
		[ids],
	);

	// Many reports share a question set, so it is loaded once.
	const sets = await query('select id, questions from question_sets where id = any($1::int[])', [
		numbers(rows.map((row) => row.question_set_id).filter(Boolean)),
	]);

	const questions = byId(sets.rows, (row) => row.questions);

	return byId(rows, (row) => ({
		id: row.id,
		kind: row.kind,
		status: row.status,
		answers: row.answers,
		questions: questions.get(row.question_set_id) ?? [],
		category: row.category,
		zone: row.zone,
		locker: row.locker,
		occurredOn: row.occurred_on,
		submittedAt: row.submitted_at,
		storedAt: row.first_stored_at,
		collectedAt: row.collected_at,
		user: { name: row.full_name, studentId: row.student_id },
	}));
}

async function loadCommands(ids) {
	const { rows } = await query(
		`
		select c.id, c.type, c.issued_by, l.label as locker
		from device_commands c
		left join lockers l on l.id = c.locker_id
		where c.id = any($1::uuid[])
		`,
		[ids],
	);

	return byId(rows, (row) => ({
		type: row.type,
		issuedBy: row.issued_by,
		locker: row.locker,
	}));
}

async function loadUsers(ids) {
	const { rows } = await query(
		'select id, full_name, student_id from users where id = any($1::uuid[])',
		[ids],
	);

	return byId(rows, (row) => ({ name: row.full_name, studentId: row.student_id }));
}

async function loadNames(sql, ids) {
	const { rows } = await query(sql, [ids]);

	return byId(rows, (row) => row.name);
}

async function loadFacts(rows) {
	const details = rows.map((row) => row.details ?? {});

	const [otps, overflow, commands] = await Promise.all([
		loadOtps(uuids(details.map((item) => item.otpId))),

		loadNames(
			'select id, report_id as name from overflow_reports where id = any($1::uuid[])',
			uuids(entities(rows, 'overflow_report')),
		),

		loadCommands(uuids(entities(rows, 'device_command'))),
	]);

	const matches = await loadMatches(
		uuids([...entities(rows, 'match'), ...[...otps.values()].map((otp) => otp.matchId)]),
	);

	const reportIds = uuids([
		...entities(rows, 'report'),
		...details.map((item) => item.reportId),
		...[...otps.values()].map((otp) => otp.reportId),
		...[...overflow.values()],
		...[...matches.values()].flatMap((match) => [match.foundId, match.lostId]),
	]);

	const liveMatches = await loadLiveMatches(reportIds);
	const live = [...liveMatches.values()];

	const [reports, matchTimes, users, lockers, zones, students, categories, questionSets] =
		await Promise.all([
			loadReports(
				uuids([...reportIds, ...live.flatMap((match) => [match.foundId, match.lostId])]),
			),

			loadMatchTimes(uuids(live.map((match) => match.id))),

			loadUsers(
				uuids([
					...rows.map((row) => row.actor_id),
					...entities(rows, 'user'),
					...[...commands.values()].map((command) => command.issuedBy),
				]),
			),

			loadNames(
				'select id, label as name from lockers where id = any($1::int[])',
				numbers(entities(rows, 'locker')),
			),

			loadNames(
				'select id, name from campus_zones where id = any($1::int[])',
				numbers(entities(rows, 'zone')),
			),

			loadNames(
				`select student_id as id, full_name as name
				 from university_students where student_id = any($1::text[])`,
				entities(rows, 'university_student'),
			),

			loadNames(
				'select id, name from categories where id = any($1::int[])',
				numbers(details.map((item) => item.categoryId).filter(Boolean)),
			),

			loadNames(
				`select s.id, c.name
				 from question_sets s join categories c on c.id = s.category_id
				 where s.id = any($1::int[])`,
				numbers(entities(rows, 'question_set')),
			),
		]);

	return {
		otps,
		overflow,
		commands,
		matches,
		liveMatches,
		matchTimes,
		reports,
		users,
		lockers,
		zones,
		students,
		categories,
		questionSets,
	};
}

/** One story per row, in the same order. */
export async function tellStories(rows) {
	if (rows.length === 0) {
		return [];
	}

	const facts = await loadFacts(rows);

	return rows.map((row) => tellStory(row, facts));
}

// ─────────────────────────────────────────────────────────────
//  Finding rows: by text, or by item
// ─────────────────────────────────────────────────────────────

/** Adds the matches, codes and overflow cases of these reports. */
async function linksOfReports(reports, matchReports = reports) {
	const matches = await query(
		`
		select id from matches
		where found_report_id = any($1::uuid[]) or lost_report_id = any($1::uuid[])
		`,
		[matchReports],
	);

	const matchIds = matches.rows.map((row) => row.id);

	const [otps, overflow] = await Promise.all([
		query(
			'select id from otps where report_id = any($1::uuid[]) or match_id = any($2::uuid[])',
			[reports, matchIds],
		),
		query('select id from overflow_reports where report_id = any($1::uuid[])', [reports]),
	]);

	return {
		reports,
		matches: matchIds,
		otps: otps.rows.map((row) => row.id),
		overflow: overflow.rows.map((row) => row.id),
	};
}

/**
 * Everything that happened to one item: the report itself, its matches and codes, and the
 * report on the other side (but only if they really belong together).
 */
export async function linksOfItem(reportId) {
	const live = await loadLiveMatches([reportId]);
	const match = live.get(reportId);

	const reports = match ? [match.foundId, match.lostId] : [reportId];

	return linksOfReports(reports, [match?.foundId ?? reportId]);
}

/** Names, student IDs, kinds of item, brands, reference numbers, lockers, kiosks, reasons. */
export async function linksOfSearch(text) {
	// % and _ are wildcards in ILIKE: search for them as normal characters
	const escaped = text.replace(/[\\%_]/g, (character) => `\\${character}`);
	const anywhere = `%${escaped}%`;

	const [users, students, commands] = await Promise.all([
		query('select id from users where full_name ilike $1 or student_id ilike $1', [anywhere]),

		query(
			'select student_id from university_students where full_name ilike $1 or student_id ilike $1',
			[anywhere],
		),

		query(
			`select c.id from device_commands c join lockers l on l.id = c.locker_id
			 where upper(l.label) = upper($1)`,
			[text],
		),
	]);

	const userIds = users.rows.map((row) => row.id);

	const reports = await query(
		`
		select r.id
		from reports r
		left join categories c on c.id = r.category_id
		where r.user_id = any($1::uuid[])
		   or c.name ilike $2
		   or r.answers #>> '{brand,text}' ilike $2
		   or r.id::text ilike $3
		`,
		[userIds, anywhere, `${escaped}%`],
	);

	return {
		...(await linksOfReports(reports.rows.map((row) => row.id))),
		users: userIds,
		students: students.rows.map((row) => row.student_id),
		commands: commands.rows.map((row) => row.id),
		text,
		anywhere,
	};
}

/**
 * SQL for "this row is about one of these". `add(value)` puts a value in the query's
 * parameters and returns its "$5".
 */
export function linksToSql(links, add) {
	const entity = (type, ids) =>
		`(a.entity_type = '${type}' and a.entity_id = any(${add(ids)}::text[]))`;

	const parts = [
		entity('report', links.reports),
		entity('match', links.matches),
		entity('overflow_report', links.overflow),
		`a.details->>'otpId' = any(${add(links.otps)}::text[])`,
		`a.details->>'reportId' = any(${add(links.reports)}::text[])`,
	];

	if (links.text) {
		parts.push(
			entity('user', links.users),
			entity('university_student', links.students),
			entity('device_command', links.commands),
			`a.actor_id = any(${add(links.users)}::text[])`,
			`upper(a.details->>'locker') = upper(${add(links.text)})`,
			`(a.actor_type = 'device' and a.actor_id ilike ${add(links.anywhere)})`,
			`a.reason ilike ${add(links.anywhere)}`,

			// deleted students and zones are only in the log now
			`(a.entity_type = 'university_student' and a.entity_id ilike ${add(links.anywhere)})`,
			`a.details->>'fullName' ilike ${add(links.anywhere)}`,
			`a.details->>'name' ilike ${add(links.anywhere)}`,
		);
	}

	return `(${parts.join(' or ')})`;
}
