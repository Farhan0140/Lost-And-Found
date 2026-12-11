/**
 * Which step the person at the locker is at (no database).
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

// The module imports the database pool, which reads the config. Give it harmless values.
process.env.DATABASE_URL ??= 'postgresql://user:pass@127.0.0.1:5432/smartfind_activity_test';
process.env.JWT_SECRET ??= 'activity-test-secret-aaaaaaaaaaaaaaaaaaaaaaaaaaaa';
process.env.NID_HMAC_KEY ??= 'activity-test-nid-key-bbbbbbbbbbbbbbbbbbbbbbbbbbb';

const { lockerStage } = await import('../src/modules/lockers/lockerActivity.js');

/** An open deposit: code accepted, door still closed. Override what the test is about. */
function stage(changes = {}) {
	return lockerStage({
		status: 'open',
		action: 'deposit',
		doorClosed: true,
		itemPresent: false,
		doorWasOpened: false,
		warned: false,
		...changes,
	});
}

const open = { doorClosed: false, doorWasOpened: true };

describe('locker stages', () => {
	test('found item: unlocked → open → item in → closed → stored', () => {
		assert.equal(stage(), 'unlocked');
		assert.equal(stage(open), 'door_open');
		assert.equal(stage({ ...open, itemPresent: true }), 'item_moved');
		assert.equal(stage({ doorWasOpened: true, itemPresent: true }), 'checking');
		assert.equal(stage({ status: 'completed', itemPresent: true }), 'done');
	});

	test('lost item: open → item out → closed → collected', () => {
		const collect = { action: 'collect' };

		assert.equal(stage({ ...collect, itemPresent: true }), 'unlocked');
		assert.equal(stage({ ...collect, ...open, itemPresent: true }), 'door_open');
		assert.equal(stage({ ...collect, ...open, itemPresent: false }), 'item_moved');
		assert.equal(stage({ ...collect, doorWasOpened: true }), 'checking');
		assert.equal(stage({ ...collect, status: 'completed' }), 'done');
	});

	test('a closed door alone never confirms anything', () => {
		assert.equal(stage({ doorWasOpened: true, itemPresent: true }), 'checking');
		assert.equal(stage({ action: 'collect', doorWasOpened: true }), 'checking');
	});

	test('the open-door warning comes first, and ends when the door closes', () => {
		assert.equal(stage({ ...open, itemPresent: true, warned: true }), 'door_warning');
		assert.equal(stage({ doorWasOpened: true, warned: true }), 'checking');
	});

	test('an unknown item reading never counts as "item taken"', () => {
		assert.equal(stage({ action: 'collect', ...open, itemPresent: null }), 'door_open');
	});

	test('failed and cancelled sessions', () => {
		assert.equal(stage({ status: 'failed' }), 'failed');
		assert.equal(stage({ status: 'cancelled' }), 'failed');
	});
});
