/**
 * What is happening at the locker RIGHT NOW, for the person who is standing in front of it.
 *
 * It follows one locker session (one code typed on the kiosk) from its sensors:
 *
 *   stage           deposit (found item)               collect (lost item)
 *   ─────────────   ────────────────────────────────   ─────────────────────────────────
 *   unlocked        locker open, door not opened yet   the same
 *   door_open       door open, no item inside yet      door open, item still inside
 *   item_moved      item placed → close the door       item taken → close the door
 *   door_warning    door open for too long             the same
 *   checking        door closed, sensors settling      the same
 *   done            item stored                        item collected
 *   failed          door closed without an item        door closed, item still inside
 *
 * The kiosk shows the same stages on its LCD (LockerSteps.cpp in both firmware folders), and the
 * website shows the texts in lost_and_found_client/src/lib/lockerActivity.js. Change them together.
 *
 * `done` and `failed` only ever come from the session's result (custody.service.js), never
 * from a sensor alone.
 */

import { query } from '../../db/pool.js';
import { isOnline } from '../devices/deviceState.js';

export function lockerStage({ status, action, doorClosed, itemPresent, doorWasOpened, warned }) {
	if (status === 'completed') {
		return 'done';
	}

	if (status !== 'open') {
		return 'failed';
	}

	if (doorClosed !== false) {
		return doorWasOpened ? 'checking' : 'unlocked';
	}

	if (warned) {
		return 'door_warning';
	}

	return isItemMoved(action, itemPresent) ? 'item_moved' : 'door_open';
}

/** Deposit: the item is inside. Collect: the item is out. */
function isItemMoved(action, itemPresent) {
	return action === 'deposit' ? itemPresent === true : itemPresent === false;
}

/**
 * The current (or just finished) locker session of this user, or null.
 *
 *     getLockerActivity(userId, { reportId })   a report page: finder's deposit / owner's collection
 *     getLockerActivity(userId, { matchId })    the owner's match page
 *
 * Only the person whose code opened the locker gets it: a finder never sees the owner
 * collecting. A result stays visible for 2 minutes, or until a new code is made. A session
 * the kiosk never finished (power cut) is forgotten after 30 minutes.
 */
export async function getLockerActivity(userId, { reportId = null, matchId = null }) {
	const { rows } = await query(
		`
		select
			s.id, s.action, s.status, s.result, s.device_id, s.opened_at, s.finished_at,
			l.label, l.door_closed, l.item_present,
			exists (
				select 1 from device_events e
				where e.device_id = s.device_id and e.received_at >= s.opened_at
				  and e.session_id = s.id and e.type = 'door_opened'
			) as door_was_opened,
			exists (
				select 1 from device_events e
				where e.device_id = s.device_id and e.received_at >= s.opened_at
				  and e.session_id = s.id and e.type = 'door_warning'
			) as warned
		from locker_sessions s
		join otps o on o.id = s.otp_id
		join lockers l on l.id = s.locker_id
		left join matches m on m.id = s.match_id
		where o.user_id = $1
		  and ($2::uuid is null
		       or (s.action = 'deposit' and s.report_id = $2)
		       or (s.action = 'collect' and m.lost_report_id = $2))
		  and ($3::uuid is null or s.match_id = $3)
		  and (
		      (s.status = 'open' and s.opened_at > now() - interval '30 minutes')
		      or (
		          s.finished_at > now() - interval '2 minutes'
		          and not exists (
		              select 1 from otps newer
		              where newer.user_id = o.user_id
		                and newer.report_id = o.report_id
		                and newer.status = 'active'
		                and newer.expires_at > now()
		          )
		      )
		  )
		order by s.opened_at desc
		limit 1
		`,
		[userId, reportId, matchId],
	);

	const session = rows[0];

	if (!session) {
		return null;
	}

	const stage = lockerStage({
		status: session.status,
		action: session.action,
		doorClosed: session.door_closed,
		itemPresent: session.item_present,
		doorWasOpened: session.door_was_opened,
		warned: session.warned,
	});

	return {
		id: session.id,
		action: session.action,
		stage,
		live: session.status === 'open',
		lockerLabel: session.label,
		doorClosed: session.door_closed,
		itemMoved: stage === 'done' || isItemMoved(session.action, session.item_present),
		result: session.result,
		kioskOnline: isOnline(session.device_id),
		startedAt: session.opened_at,
		finishedAt: session.finished_at,
	};
}

/** Who is using these lockers now? (Their pages refetch when a door or an item moves.) */
export async function usersAtLockers(deviceId, slots) {
	if (slots.length === 0) {
		return [];
	}

	const { rows } = await query(
		`
		select distinct o.user_id
		from locker_sessions s
		join lockers l on l.id = s.locker_id
		join otps o on o.id = s.otp_id
		where l.device_id = $1 and l.slot = any($2::int[]) and s.status = 'open'
		`,
		[deviceId, slots],
	);

	return rows.map((row) => row.user_id);
}

/**
 * How did these sessions end? Sent back to the kiosk, so its LCD confirms exactly what the
 * server decided: [{ sessionId, ok, result }]. Sessions that are still open are left out.
 */
export async function finishedSessions(deviceId, sessionIds) {
	if (sessionIds.length === 0) {
		return [];
	}

	const { rows } = await query(
		`
		select id, status, result
		from locker_sessions
		where device_id = $1 and id = any($2::uuid[]) and status <> 'open'
		`,
		[deviceId, sessionIds],
	);

	return rows.map((row) => ({
		sessionId: row.id,
		ok: row.status === 'completed',
		result: row.result,
	}));
}
