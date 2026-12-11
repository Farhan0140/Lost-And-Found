/**
 * The readable audit log: every action has words, and the words never say more than what
 * really happened (no database).
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { ACTIONS, GROUPS } from '../src/modules/audit/auditActions.js';
import { itemWords, tellStory } from '../src/modules/audit/auditStory.js';

// ─────────────────────────────────────────────────────────────
//  A small world: Nusrat found the phone that Tanvir lost
// ─────────────────────────────────────────────────────────────

const questions = [
	{
		key: 'body_colour',
		type: 'single_select',
		options: [{ code: 'dark_blue', label: 'Dark blue' }],
	},
];

const answers = { body_colour: { codes: ['dark_blue'] }, brand: { text: 'Samsung' } };

function report(id, kind, changes = {}) {
	return {
		id,
		kind,
		status: kind === 'found' ? 'awaiting_deposit' : 'open',
		answers,
		questions,
		category: 'Phone',
		zone: 'Library',
		locker: null,
		occurredOn: '2026-12-10',
		submittedAt: '2026-12-10T08:00:00Z',
		storedAt: null,
		collectedAt: null,
		user:
			kind === 'found'
				? { name: 'Nusrat Jahan', studentId: '111' }
				: { name: 'Tanvir Ahmed', studentId: '222' },
		...changes,
	};
}

function world({ found = {}, lost = {}, match = null, changes = {} } = {}) {
	const theMatch = match && { id: 'm1', foundId: 'f1', lostId: 'l1', status: match };
	const live = ['auto_matched', 'approved', 'otp_issued', 'collected'].includes(match);

	return {
		otps: new Map([['o1', { reportId: 'f1', matchId: null, locker: 'L1' }]]),
		overflow: new Map(),
		commands: new Map([['c1', { type: 'force_open', issuedBy: 'a1', locker: 'L1' }]]),
		matches: new Map(theMatch ? [['m1', theMatch]] : []),
		liveMatches: new Map(
			live
				? [
						['f1', theMatch],
						['l1', theMatch],
					]
				: [],
		),
		matchTimes: new Map(
			live ? [['m1', { matchedAt: '2026-12-10T10:00:00Z', claimedAt: null }]] : [],
		),
		reports: new Map([
			['f1', report('f1', 'found', found)],
			['l1', report('l1', 'lost', lost)],
		]),
		users: new Map([
			['u1', { name: 'Nusrat Jahan', studentId: '111' }],
			['u2', { name: 'Tanvir Ahmed', studentId: '222' }],
			['a1', { name: 'Rahim Admin', studentId: 'ADMIN001' }],
		]),
		lockers: new Map([[1, 'L1']]),
		zones: new Map(),
		students: new Map(),
		categories: new Map(),
		questionSets: new Map(),
		...changes,
	};
}

function row(action, changes = {}) {
	return {
		id: 1,
		at: '2026-12-10T09:00:00Z',
		actor_type: 'user',
		actor_id: 'u1',
		action,
		entity_type: 'report',
		entity_id: 'f1',
		details: {},
		...changes,
	};
}

const kiosk = { actor_type: 'device', actor_id: 'KIOSK-01' };
const aboutMatch = { entity_type: 'match', entity_id: 'm1' };

const states = (story) => story.journey.map((step) => `${step.key}:${step.state}`).join(' ');
const person = (story, role) => story.people.find((item) => item.role === role);

// ─────────────────────────────────────────────────────────────

describe('every action has words', () => {
	/** Every action name written as text in the code that calls audit() / auditSystem(). */
	function actionsInCode(folder = new URL('../src/', import.meta.url)) {
		const found = new Set();

		for (const item of readdirSync(folder, { withFileTypes: true })) {
			const url = new URL(item.isDirectory() ? `${item.name}/` : item.name, folder);

			if (item.isDirectory()) {
				// docs only hold examples
				if (item.name !== 'docs') {
					actionsInCode(url).forEach((action) => found.add(action));
				}

				continue;
			}

			const source = item.name.endsWith('.js') ? readFileSync(url, 'utf8') : '';

			for (const call of source.matchAll(/\baudit\(\s*(?:client|null),\s*\{[\s\S]*?\}\);/g)) {
				const value = call[0].match(/\baction:([\s\S]*?),\n/)?.[1] ?? '';

				for (const name of value.matchAll(/'([a-z_]+\.[a-z_]+)'/g)) {
					found.add(name[1]);
				}
			}

			for (const call of source.matchAll(
				/\bauditSystem\(\s*(?:client|null),\s*'([a-z_.]+)'/g,
			)) {
				found.add(call[1]);
			}
		}

		return found;
	}

	test('no action in the code is missing', () => {
		const actions = actionsInCode();

		// a few that are built from parts in the code: `otp.${action}_used` and so on
		[
			'otp.deposit_used',
			'otp.collect_used',
			'match.auto_matched',
			'match.approved',
			'locker.servo_test',
			'locker.servo_angles',
		].forEach((action) => actions.add(action));

		const missing = [...actions].filter(
			(action) => !ACTIONS[action] && !ACTIONS[`${action}:lost`],
		);

		assert.ok(actions.size > 45, `only ${actions.size} actions were found in the code`);
		assert.deepEqual(missing, []);
	});

	test('every action can be told, even when everything it is about is gone', () => {
		const empty = world({ changes: { reports: new Map(), users: new Map() } });

		for (const key of Object.keys(ACTIONS)) {
			const [action, kind] = key.split(':');
			const story = tellStory(row(action, { details: { kind } }), empty);

			assert.match(story.text, /^[A-Z].*\.$/, `${key}: ${story.text}`);
			assert.doesNotMatch(story.text, /undefined|null|NaN|\[object/, key);
			assert.ok(GROUPS.includes(story.group), key);
		}
	});

	test('an unknown action is still readable', () => {
		assert.equal(tellStory(row('robot.danced'), world()).text, 'Nusrat Jahan: robot danced.');
	});
});

describe('item names', () => {
	test('colour + brand + kind', () => {
		assert.deepEqual(itemWords(report('f1', 'found')), {
			name: 'Dark blue Samsung phone',
			plain: 'dark blue Samsung phone',
			a: 'a dark blue Samsung phone',
			the: 'the dark blue Samsung phone',
		});
	});

	test('a / an / nothing', () => {
		const a = (category) => itemWords({ category, answers: {}, questions: [] }).a;

		assert.equal(a('Umbrella'), 'an umbrella');
		assert.equal(a('USB drive'), 'a USB drive');
		assert.equal(a('Keys'), 'keys');
		assert.equal(a('Glasses'), 'glasses');
	});

	test('"don\'t know" is not a colour, and a draft is just an item', () => {
		const unknown = { body_colour: { codes: ['dont_know'] } };

		assert.equal(itemWords(report('f1', 'found', { answers: unknown })).name, 'Phone');
		assert.equal(itemWords(report('f1', 'found', { category: null })).a, 'an item');
	});
});

describe('the stages are kept apart', () => {
	test('reporting a found item is not handing it in', () => {
		const story = tellStory(row('report.submitted', { details: { kind: 'found' } }), world());

		assert.equal(story.group, 'found');
		assert.equal(
			story.text,
			'Nusrat Jahan reported finding a dark blue Samsung phone in Library on 10 Dec 2026.',
		);
		assert.match(story.note, /not in a locker/);
		assert.equal(
			states(story),
			'found:done stored:waiting matched:waiting claimed:waiting returned:waiting',
		);
		assert.equal(person(story, 'Received by').name, 'Nobody yet');
	});

	test('reporting a lost item', () => {
		const story = tellStory(
			row('report.submitted', {
				actor_id: 'u2',
				entity_id: 'l1',
				details: { kind: 'lost' },
			}),
			world(),
		);

		assert.equal(story.group, 'lost');
		assert.match(story.text, /^Tanvir Ahmed reported losing a dark blue Samsung phone/);
		assert.equal(person(story, 'Lost by').studentId, '222');
		assert.equal(person(story, 'Found by').missing, true);
		assert.match(states(story), /^lost:done found:waiting stored:waiting/);
	});

	test('getting a code and opening the door are not storing', () => {
		const issued = tellStory(
			row('otp.deposit_issued', { details: { locker: 'L1', otpId: 'o1' } }),
			world(),
		);
		const used = tellStory(
			row('otp.deposit_used', {
				...kiosk,
				entity_type: 'locker',
				entity_id: '1',
				details: { locker: 'L1', otpId: 'o1', userId: 'u1' },
			}),
			world(),
		);

		assert.equal(issued.group, 'other');
		assert.equal(used.group, 'other');
		assert.equal(
			used.text,
			'Locker L1 was opened with the code of Nusrat Jahan, to put the dark blue Samsung phone inside.',
		);
		assert.match(states(used), /stored:waiting/);
	});

	test('put in the locker', () => {
		const story = tellStory(
			row('custody.deposit_confirmed', { ...kiosk, details: { locker: 'L1' } }),
			world({
				found: { status: 'stored', storedAt: '2026-12-10T09:00:00Z', locker: 'L1' },
			}),
		);

		assert.equal(story.group, 'stored');
		assert.equal(story.text, 'Nusrat Jahan put the dark blue Samsung phone in locker L1.');
		assert.equal(person(story, 'Done by').name, 'Nusrat Jahan');
		assert.equal(person(story, 'Recorded by').name, 'KIOSK-01');
		assert.match(states(story), /stored:done matched:waiting/);
	});

	test('closed empty', () => {
		const story = tellStory(
			row('custody.deposit_failed_empty', { ...kiosk, details: { locker: 'L1' } }),
			world(),
		);

		assert.equal(story.group, 'problem');
		assert.match(story.text, /closed with nothing inside/);
		assert.match(story.note, /NOT handed in/);
	});

	test('matched, claimed and returned are three different things', () => {
		const stored = {
			status: 'matched',
			storedAt: '2026-12-10T09:00:00Z',
			locker: 'L1',
		};

		const matched = tellStory(
			row('match.auto_matched', {
				actor_type: 'system',
				actor_id: 'system',
				...aboutMatch,
				details: { score: 0.871 },
			}),
			world({ found: stored, match: 'auto_matched' }),
		);

		assert.equal(matched.group, 'matched');
		assert.deepEqual(matched.extra, [{ label: 'Match strength', value: '87%' }]);
		assert.match(states(matched), /matched:done claimed:waiting returned:waiting/);
		assert.equal(person(matched, 'Owner').name, 'Tanvir Ahmed');
		assert.equal(person(matched, 'Received by').missing, true);

		const claimedWorld = world({ found: stored, match: 'otp_issued' });

		claimedWorld.matchTimes.set('m1', {
			matchedAt: '2026-12-10T10:00:00Z',
			claimedAt: '2026-12-10T11:00:00Z',
		});

		const claimed = tellStory(
			row('otp.collect_issued', {
				actor_id: 'u2',
				...aboutMatch,
				details: { locker: 'L1' },
			}),
			claimedWorld,
		);

		assert.equal(claimed.group, 'claimed');
		assert.match(claimed.text, /^Tanvir Ahmed claimed the dark blue Samsung phone found by/);
		assert.match(states(claimed), /claimed:done returned:waiting/);
		assert.equal(person(claimed, 'Received by').missing, true);

		const returned = tellStory(
			row('custody.collection_confirmed', {
				...kiosk,
				...aboutMatch,
				details: { locker: 'L1' },
			}),
			world({
				found: {
					...stored,
					status: 'collected',
					collectedAt: '2026-12-10T12:00:00Z',
				},
				lost: { status: 'collected' },
				match: 'collected',
			}),
		);

		assert.equal(returned.group, 'returned');
		assert.equal(
			returned.text,
			'Tanvir Ahmed received the dark blue Samsung phone from locker L1. It was found by Nusrat Jahan.',
		);
		assert.match(states(returned), /returned:done$/);
		assert.equal(person(returned, 'Received by').name, 'Tanvir Ahmed');
		assert.equal(person(returned, 'Done by').name, 'Tanvir Ahmed');
	});

	test('a rejected match never calls that student the owner', () => {
		const story = tellStory(
			row('match.rejected', { actor_type: 'admin', actor_id: 'a1', ...aboutMatch }),
			world({ match: 'rejected' }),
		);

		assert.match(story.text, /^Rahim Admin decided that .* does not belong to Tanvir Ahmed\.$/);
		assert.equal(person(story, 'Compared with').hint, 'not the owner');
		assert.equal(person(story, 'Owner').missing, true);
		assert.doesNotMatch(states(story), /lost:/);
	});

	test('a cancelled report stops the journey', () => {
		const story = tellStory(row('report.cancelled'), world({ found: { status: 'cancelled' } }));

		assert.equal(states(story), 'found:done stored:stopped');
	});

	test('asking the kiosk and the kiosk doing it are two entries', () => {
		const asked = tellStory(
			row('locker.force_open', {
				actor_type: 'admin',
				actor_id: 'a1',
				entity_type: 'locker',
				entity_id: '1',
				details: { locker: 'L1', reportId: 'f1' },
			}),
			world(),
		);
		const done = tellStory(
			row('command.executed', {
				...kiosk,
				entity_type: 'device_command',
				entity_id: 'c1',
			}),
			world(),
		);

		assert.match(asked.text, /told the kiosk to open locker L1 with the dark blue Samsung/);
		assert.match(asked.note, /request/);
		assert.equal(done.text, 'KIOSK-01 opened locker L1, as Rahim Admin asked.');
	});
});

describe('the pieces', () => {
	test('names are bold, and the pieces make up the same text', () => {
		const story = tellStory(
			row('custody.deposit_confirmed', { ...kiosk, details: { locker: 'L1' } }),
			world(),
		);

		assert.equal(story.pieces.map((piece) => piece.text).join(''), story.text);
		assert.deepEqual(
			story.pieces.filter((piece) => piece.strong).map((piece) => piece.text),
			['Nusrat Jahan', 'the dark blue Samsung phone', 'locker L1'],
		);
	});
});
