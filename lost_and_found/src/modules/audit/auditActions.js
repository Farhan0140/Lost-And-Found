/**
 * The words for every action in the audit log.
 *
 *     ACTIONS['custody.deposit_confirmed'] = {
 *         group: 'stored',                      ← which tab it belongs to (GROUPS below)
 *         label: 'Put in locker',               ← the badge
 *         tone: 'info',                         ← neutral | brand | accent | info | ok | warn | bad
 *         tell: (c) => say`${c.finder} put ${c.item.the} in ${c.locker}.`,
 *         note: (c) => 'What this does NOT mean yet, or what happens next.',
 *         extra: (c) => [['Match strength', '87%']],
 *         by: 'finder',                         ← the kiosk recorded it, but the finder (or owner) did it
 *     }
 *
 * RULE: a sentence only says what that one entry proves. Reporting an item is not handing it
 * in, opening a locker is not storing an item, and asking for a code is not collecting. Where
 * it would be easy to assume more, `note` says so.
 *
 * `c` (the context) is built in auditStory.js. tests/auditStory.test.js fails when the code
 * writes an action that has no words here.
 */

// ─────────────────────────────────────────────────────────────
//  Sentences
// ─────────────────────────────────────────────────────────────

/**
 * A sentence as pieces, so the website can show the names in bold:
 *
 *     say`${'Nusrat'} put it in ${'locker L1'}.`
 *     → [{ text: 'Nusrat', strong: true }, { text: ' put it in ' }, { text: 'locker L1', strong: true }, …]
 *
 * A value made with plain() stays normal text. Empty values are skipped.
 */
export function say(strings, ...values) {
	const pieces = [];

	strings.forEach((text, index) => {
		if (text) {
			pieces.push({ text });
		}

		const value = values[index];

		if (Array.isArray(value)) {
			pieces.push(...value);
		} else if (value) {
			pieces.push({ text: String(value), strong: true });
		}
	});

	return pieces;
}

export function plain(text) {
	return text ? [{ text: String(text) }] : [];
}

function plural(count, word) {
	return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// ─────────────────────────────────────────────────────────────
//  Reports
// ─────────────────────────────────────────────────────────────

const REPORTS = {
	'report.draft_created': {
		label: 'Draft started',
		tell: (c) => say`${c.actor} started writing a ${plain(c.kind)} item report.`,
		note: () => 'Only a draft. Nothing has been reported yet.',
	},

	'report.photos_extracted': {
		label: 'Photos read',
		tell: (c) =>
			say`${c.actor} added ${plain(plural(c.details.photos ?? 0, 'photo'))} to a ${plain(c.kind)} item report and the AI read them.`,
		note: () => 'Still a draft. The photos themselves are never saved.',
	},

	'report.followups_generated': {
		label: 'AI questions',
		tell: (c) =>
			say`The AI wrote ${plain(plural(c.details.count ?? 0, 'question'))} about ${c.item.the} for ${c.reporter}.`,
		note: () => 'Still a draft. Nothing has been reported yet.',
	},

	// Two different stages: see storyActionKey() in auditStory.js.
	'report.submitted:lost': {
		group: 'lost',
		label: 'Reported lost',
		tone: 'warn',
		tell: (c) => say`${c.reporter} reported losing ${c.item.a}${plain(c.whereWhen)}.`,
		note: () => 'Only a report: it does not mean that the item has been found.',
	},

	'report.submitted:found': {
		group: 'found',
		label: 'Reported found',
		tone: 'brand',
		tell: (c) => say`${c.reporter} reported finding ${c.item.a}${plain(c.whereWhen)}.`,
		note: () => 'Only a report: at this point the item was not in a locker.',
	},

	'report.overflow': {
		group: 'found',
		label: 'Reported found',
		tone: 'brand',
		tell: (c) =>
			say`${c.reporter} reported finding ${c.item.a}${plain(c.whereWhen)}. It is too big for a locker.`,
		note: () =>
			'Only a report: the finder was asked to bring it to the admin desk. This does not confirm that they did.',
	},

	'overflow.resolved': {
		label: 'Oversize item closed',
		tone: 'accent',
		tell: (c) => say`${c.actor} closed the case of ${c.item.the}, found by ${c.finder}.`,
	},

	'report.draft_discarded': {
		label: 'Draft deleted',
		tell: (c) => say`${c.actor} deleted a ${plain(c.kind)} item draft.`,
		note: () => 'It was never submitted.',
	},

	'report.draft_abandoned': {
		label: 'Draft expired',
		tell: (c) =>
			say`The ${plain(c.kind)} item draft of ${c.reporter} was closed after 7 days without changes.`,
		note: () => 'It was never submitted.',
	},

	'report.cancelled': {
		label: 'Report cancelled',
		tone: 'warn',
		tell: (c) =>
			say`${c.actor} cancelled their report of the ${plain(c.kind)} ${c.item.plain}.`,
		note: (c) =>
			c.kind === 'found' ? 'The item was never put in a locker.' : 'The search was stopped.',
	},

	'report.queued_for_locker': {
		label: 'Waiting for locker',
		tell: (c) =>
			say`${c.actor} wants to hand in ${c.item.the}, but every locker was taken. They joined the queue.`,
		note: () => 'The item was not in a locker yet.',
	},

	'report.deposit_codes_granted': {
		label: 'More codes given',
		tone: 'accent',
		tell: (c) => say`${c.actor} gave ${c.finder} more locker codes to hand in ${c.item.the}.`,
		note: () => 'The item was not in a locker yet.',
	},

	'report.abandoned_codes_used_up': {
		group: 'problem',
		label: 'Never handed in',
		tone: 'bad',
		tell: (c) =>
			say`${c.finder} used every locker code without putting ${c.item.the} in a locker. The report was closed.`,
		note: () =>
			'The item is still with the finder. They were asked to bring it to the admin desk.',
	},

	'report.unclaimed_expired': {
		group: 'problem',
		label: 'Unclaimed',
		tone: 'warn',
		tell: (c) =>
			say`Nobody claimed ${c.item.the} within 10 days. It is waiting in ${c.locker} for an admin to take it out. ${c.finder} found it.`,
	},
};

// ─────────────────────────────────────────────────────────────
//  Found item → locker
// ─────────────────────────────────────────────────────────────

const DEPOSIT = {
	'otp.deposit_issued': {
		label: 'Locker code',
		tell: (c) => say`${c.actor} got a code to put ${c.item.the} in ${c.locker}.`,
		note: () => 'The item was not in the locker yet.',
	},

	'otp.deposit_used': {
		by: 'finder',
		label: 'Locker opened',
		tone: 'info',
		tell: (c) =>
			say`${c.lockerStart} was opened with the code of ${c.finder}, to put ${c.item.the} inside.`,
		note: () => 'Opening the door does not mean the item was put inside.',
	},

	'custody.deposit_confirmed': {
		by: 'finder',
		group: 'stored',
		label: 'Put in locker',
		tone: 'info',
		tell: (c) => say`${c.finder} put ${c.item.the} in ${c.locker}.`,
		note: () => 'Confirmed by the locker: the sensor saw the item and the door was closed.',
	},

	'custody.deposit_failed_empty': {
		by: 'finder',
		group: 'problem',
		label: 'Locker closed empty',
		tone: 'warn',
		tell: (c) =>
			say`${c.finder} opened ${c.locker} to hand in ${c.item.the}, but it was closed with nothing inside.`,
		note: () => 'The item was NOT handed in.',
	},

	'otp.deposit_expired': {
		group: 'problem',
		label: 'Code ran out',
		tone: 'warn',
		tell: (c) =>
			say`The code ${c.finder} got to hand in ${c.item.the} ran out before it was used.`,
		note: () => 'The item was NOT handed in. The locker is free for someone else.',
	},
};

// ─────────────────────────────────────────────────────────────
//  Matching
// ─────────────────────────────────────────────────────────────

const strength = (c) =>
	c.details.score === undefined
		? []
		: [['Match strength', `${Math.round(Number(c.details.score) * 100)}%`]];

const MATCHING = {
	'match.auto_matched': {
		group: 'matched',
		label: 'Matched',
		tone: 'accent',
		tell: (c) =>
			say`SmartFind matched ${c.item.the} found by ${c.finder} with the lost report of ${c.owner}.`,
		note: () => 'The owner was told, but had not collected the item yet.',
		extra: strength,
	},

	'match.approved': {
		group: 'matched',
		label: 'Match approved',
		tone: 'accent',
		tell: (c) =>
			say`${c.actor} confirmed that ${c.item.the} found by ${c.finder} belongs to ${c.owner}.`,
		note: () => 'The owner was told, but had not collected the item yet.',
		extra: strength,
	},

	'match.rejected': {
		group: 'problem',
		label: 'Match rejected',
		tone: 'warn',
		tell: (c) =>
			say`${c.actor} decided that ${c.item.the} found by ${c.finder} does not belong to ${c.owner}.`,
	},

	'match.hold_expired': {
		group: 'problem',
		label: 'Not collected in time',
		tone: 'warn',
		tell: (c) =>
			say`${c.owner} did not come for ${c.item.the} in time, so the match was released.`,
		note: () => 'The item stayed in the locker. Both reports are open again.',
	},

	'match.sent_to_review_after_rescore': {
		group: 'problem',
		label: 'Needs a check',
		tone: 'warn',
		tell: (c) =>
			say`SmartFind is no longer sure that ${c.item.the} found by ${c.finder} belongs to ${c.owner}. An admin has to check it.`,
		extra: strength,
	},

	'match.codes_used_up_to_review': {
		group: 'problem',
		label: 'Needs a check',
		tone: 'warn',
		tell: (c) =>
			say`${c.owner} used every code without taking ${c.item.the} out of the locker. An admin has to check it.`,
	},
};

// ─────────────────────────────────────────────────────────────
//  Locker → owner
// ─────────────────────────────────────────────────────────────

const COLLECTION = {
	'otp.collect_issued': {
		group: 'claimed',
		label: 'Claimed',
		tone: 'accent',
		tell: (c) =>
			c.details.generation > 1
				? say`${c.actor} got a new code for ${c.locker}, to collect ${c.item.the} found by ${c.finder}.`
				: say`${c.actor} claimed ${c.item.the} found by ${c.finder} and got a code for ${c.locker}.`,
		note: () => 'The item was still in the locker.',
	},

	'otp.collect_used': {
		by: 'owner',
		label: 'Locker opened',
		tone: 'info',
		tell: (c) =>
			say`${c.lockerStart} was opened with the code of ${c.owner}, to take out ${c.item.the}.`,
		note: () => 'Opening the door does not mean the item was taken.',
	},

	'custody.collection_confirmed': {
		by: 'owner',
		group: 'returned',
		label: 'Returned',
		tone: 'ok',
		tell: (c) =>
			say`${c.owner} received ${c.item.the} from ${c.locker}. It was found by ${c.finder}.`,
		note: () => 'Confirmed by the locker: the item was taken out and the door was closed.',
	},

	'custody.collection_failed_item_present': {
		by: 'owner',
		group: 'problem',
		label: 'Item left inside',
		tone: 'warn',
		tell: (c) =>
			say`${c.owner} opened ${c.locker} to collect ${c.item.the}, but it was closed with the item still inside.`,
		note: () => 'The item was NOT collected.',
	},

	'otp.collect_expired': {
		group: 'problem',
		label: 'Code ran out',
		tone: 'warn',
		tell: (c) =>
			say`The code ${c.owner} got to collect ${c.item.the} ran out before it was used.`,
		note: () => 'The item was NOT collected. It is still in the locker.',
	},
};

// ─────────────────────────────────────────────────────────────
//  Lockers and kiosks
// ─────────────────────────────────────────────────────────────

/** ", with a black phone found by Nusrat inside" — only when the entry recorded it. */
function withItemInside(c) {
	return c.found ? say` with ${c.item.the} found by ${c.finder} inside` : [];
}

const COMMANDS = {
	force_open: {
		done: 'opened',
		toDo: 'open',
	},
	servo_test: {
		done: 'tested the bolt of',
		toDo: 'test the bolt of',
	},
	servo_angles: {
		done: 'saved new bolt angles for',
		toDo: 'save new bolt angles for',
	},
};

function commandWords(c) {
	return COMMANDS[c.command?.type] ?? { done: 'did the job for', toDo: 'do the job for' };
}

const HARDWARE = {
	'locker.force_open': {
		label: 'Open requested',
		tone: 'accent',
		tell: (c) => say`${c.actor} told the kiosk to open ${c.locker}${withItemInside(c)}.`,
		note: () => 'A request. A separate entry shows whether the kiosk really opened it.',
	},

	'custody.force_open_closed': {
		label: 'Locker closed',
		tone: 'info',
		tell: (c) =>
			c.details.itemPresent
				? say`${c.lockerStart} was closed again after an admin opened it. Something is inside.`
				: say`${c.lockerStart} was closed again after an admin opened it. It is empty.`,
		note: (c) =>
			c.found && !c.details.itemPresent
				? 'An item was stored here before. Please check who took it.'
				: null,
	},

	'locker.confirmed_emptied': {
		label: 'Locker emptied',
		tone: 'accent',
		tell: (c) =>
			c.found
				? say`${c.actor} took ${c.item.the} found by ${c.finder} out of ${c.locker}.`
				: say`${c.actor} confirmed that ${c.locker} is empty.`,
		note: (c) => (c.found ? 'The item is with the admin desk, not with its owner.' : null),
	},

	'locker.unresolved_cleared': {
		label: 'Locker checked',
		tone: 'accent',
		tell: (c) =>
			c.details.newStatus === 'occupied'
				? say`${c.actor} checked ${c.locker}. It still holds an item.`
				: say`${c.actor} checked ${c.locker}. It is free again.`,
	},

	'locker.unresolved_closed_with_item': {
		label: 'Locker closed',
		tone: 'info',
		tell: (c) => say`${c.lockerStart} was left open, and is now closed with an item inside.`,
	},

	'locker.maintenance_on': {
		label: 'Maintenance',
		tone: 'accent',
		tell: (c) => say`${c.actor} took ${c.locker} out of use for maintenance.`,
	},

	'locker.maintenance_off': {
		label: 'Back in use',
		tone: 'accent',
		tell: (c) => say`${c.actor} put ${c.locker} back in use.`,
	},

	'locker.servo_test': {
		label: 'Bolt test',
		tone: 'accent',
		tell: (c) =>
			c.details.on
				? say`${c.actor} asked the kiosk to unlock the bolt of ${c.locker} as a test.`
				: say`${c.actor} asked the kiosk to lock the bolt of ${c.locker} again after a test.`,
	},

	'locker.servo_angles': {
		label: 'Bolt setup',
		tone: 'accent',
		tell: (c) => say`${c.actor} changed the bolt angles of ${c.locker}.`,
		extra: (c) => [
			['Locked angle', `${c.details.lockedAngle}°`],
			['Unlocked angle', `${c.details.unlockedAngle}°`],
		],
	},

	'locker.door_left_open': {
		group: 'problem',
		label: 'Door left open',
		tone: 'bad',
		tell: (c) => say`The door of ${c.locker} was left open for more than a minute.`,
	},

	'command.executed': {
		label: 'Kiosk did it',
		tone: 'info',
		tell: (c) =>
			say`${c.actor} ${plain(commandWords(c).done)} ${c.locker}, as ${c.commandBy} asked.`,
	},

	'command.failed': {
		group: 'problem',
		label: 'Kiosk failed',
		tone: 'bad',
		tell: (c) =>
			say`${c.actor} could not ${plain(commandWords(c).toDo)} ${c.locker}. ${c.commandBy} had asked for it.`,
		extra: (c) => (c.details.message ? [['Kiosk said', c.details.message]] : []),
	},

	'command.expired': {
		group: 'problem',
		label: 'Kiosk did not answer',
		tone: 'bad',
		tell: (c) =>
			say`${c.commandBy} asked the kiosk to ${plain(commandWords(c).toDo)} ${c.locker}, but the kiosk did not answer in time.`,
		note: () => 'Nothing was done.',
	},

	'kiosk.wrong_code': {
		group: 'problem',
		label: 'Wrong code',
		tone: 'warn',
		tell: (c) =>
			c.details.reason === 'EXPIRED'
				? say`Someone typed a code that had run out at ${c.kiosk}.`
				: say`Someone typed a wrong code at ${c.kiosk}.`,
		note: () => 'No locker was opened. The kiosk cannot know who typed it.',
		extra: (c) =>
			c.details.attemptsLeft === undefined
				? []
				: [['Tries left', String(c.details.attemptsLeft)]],
	},

	'kiosk.locked_out': {
		group: 'problem',
		label: 'Keypad locked',
		tone: 'bad',
		tell: (c) =>
			say`The keypad of ${c.kiosk} was locked for 5 minutes after too many wrong codes.`,
	},

	'device.created': {
		label: 'Kiosk added',
		tone: 'accent',
		tell: (c) => say`${c.actor} added ${c.kiosk}.`,
		extra: (c) => (c.details.lockerCount ? [['Lockers', String(c.details.lockerCount)]] : []),
	},

	'device.secret_rotated': {
		label: 'Kiosk key changed',
		tone: 'accent',
		tell: (c) => say`${c.actor} gave ${c.kiosk} a new secret key.`,
	},

	'device.updated': {
		label: 'Kiosk changed',
		tone: 'accent',
		tell: (c) => {
			if (c.details.isActive === true) {
				return say`${c.actor} switched ${c.kiosk} on.`;
			}

			if (c.details.isActive === false) {
				return say`${c.actor} switched ${c.kiosk} off.`;
			}

			return say`${c.actor} changed the settings of ${c.kiosk}.`;
		},
		extra: (c) => (c.details.name ? [['Name', c.details.name]] : []),
	},
};

// ─────────────────────────────────────────────────────────────
//  People and settings
// ─────────────────────────────────────────────────────────────

const PEOPLE = {
	'user.registered': {
		label: 'New account',
		tone: 'brand',
		tell: (c) => say`${c.subject} created an account.`,
	},

	'user.password_changed': {
		label: 'Password changed',
		tell: (c) => say`${c.subject} changed their password.`,
	},

	'user.admin_seeded': {
		label: 'Admin created',
		tone: 'accent',
		tell: (c) => say`The admin account ${c.subject} was created during setup.`,
	},

	'user.role_changed': {
		label: 'Role changed',
		tone: 'accent',
		tell: (c) =>
			c.details.to === 'admin'
				? say`${c.actor} made ${c.subject} an admin.`
				: say`${c.actor} changed ${c.subject} from ${plain(c.details.from)} to ${plain(c.details.to)}.`,
	},

	'user.enabled': {
		label: 'Account enabled',
		tone: 'ok',
		tell: (c) => say`${c.actor} enabled the account of ${c.subject}.`,
	},

	'user.disabled': {
		label: 'Account disabled',
		tone: 'bad',
		tell: (c) => say`${c.actor} disabled the account of ${c.subject}.`,
	},

	'user.password_reset': {
		label: 'Password reset',
		tone: 'accent',
		tell: (c) => say`${c.actor} reset the password of ${c.subject}.`,
	},

	'auth.refresh_reuse_detected': {
		group: 'problem',
		label: 'Security alert',
		tone: 'bad',
		tell: (c) =>
			say`An old login of ${c.subject} was used again, so they were signed out everywhere. Someone may have copied it.`,
		extra: (c) => (c.details.ip ? [['IP address', c.details.ip]] : []),
	},

	'university_student.created': {
		label: 'Student added',
		tone: 'accent',
		tell: (c) => say`${c.actor} added ${c.student} to the university records.`,
	},

	'university_student.updated': {
		label: 'Student changed',
		tone: 'accent',
		tell: (c) => say`${c.actor} changed the university record of ${c.student}.`,
		extra: (c) => [['Changed', changedFields(c.details.changed)]],
	},

	'university_student.deleted': {
		label: 'Student removed',
		tone: 'bad',
		tell: (c) => say`${c.actor} removed ${c.student} from the university records.`,
	},
};

const FIELD_NAMES = {
	'nationalId (hashed)': 'national ID',
	fullName: 'name',
	department: 'department',
	campusZoneId: 'campus zone',
};

function changedFields(fields) {
	return (fields ?? []).map((field) => FIELD_NAMES[field] ?? field).join(', ') || '—';
}

const SETTINGS = {
	'zone.created': {
		label: 'Zone added',
		tone: 'accent',
		tell: (c) => say`${c.actor} added the campus zone ${c.zone}.`,
	},

	'zone.updated': {
		label: 'Zone changed',
		tone: 'accent',
		tell: (c) => say`${c.actor} changed the campus zone ${c.zone}.`,
	},

	'zone.deactivated': {
		label: 'Zone hidden',
		tone: 'warn',
		tell: (c) => say`${c.actor} hid the campus zone ${c.zone}.`,
		note: () => 'It is used by older reports, so it was hidden instead of deleted.',
	},

	'zone.deleted': {
		label: 'Zone deleted',
		tone: 'bad',
		tell: (c) => say`${c.actor} deleted the campus zone ${c.zone}.`,
	},

	'question_set.draft_created': {
		label: 'Questions drafted',
		tone: 'accent',
		tell: (c) => say`${c.actor} started new questions for ${c.category}.`,
		note: () => 'A draft: students still see the old questions.',
	},

	'question_set.ai_draft_created': {
		label: 'Questions drafted',
		tone: 'accent',
		tell: (c) => say`${c.actor} let the AI write new questions for ${c.category}.`,
		note: () => 'A draft: students still see the old questions.',
	},

	'question_set.draft_edited': {
		label: 'Questions edited',
		tone: 'accent',
		tell: (c) => say`${c.actor} edited the draft questions for ${c.category}.`,
	},

	'question_set.activated': {
		label: 'Questions live',
		tone: 'ok',
		tell: (c) => say`${c.actor} made new questions live for ${c.category}.`,
	},

	'question_set.draft_deleted': {
		label: 'Draft deleted',
		tone: 'accent',
		tell: (c) => say`${c.actor} deleted draft questions for ${c.category}.`,
	},
};

export const ACTIONS = {
	...REPORTS,
	...DEPOSIT,
	...MATCHING,
	...COLLECTION,
	...HARDWARE,
	...PEOPLE,
	...SETTINGS,
};

// ─────────────────────────────────────────────────────────────
//  Groups (the tabs of the audit page)
// ─────────────────────────────────────────────────────────────

/** The stages of an item, in order, then everything else. */
export const GROUPS = [
	'lost',
	'found',
	'stored',
	'matched',
	'claimed',
	'returned',
	'problem',
	'other',
];

/** Group → [action, kind?] pairs, e.g. lost → [['report.submitted', 'lost']]. */
export function actionsInGroup(group) {
	return Object.entries(ACTIONS)
		.filter(([, words]) => words.group === group)
		.map(([key]) => key.split(':'));
}
