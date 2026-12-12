/**
 * The messages for the person standing at an open locker.
 *
 * The kiosk's LCD shows the same step at the same time (`lcd` = its first two lines). The texts
 * of the LCD are in src/LockerSteps.cpp of both firmware folders (Esp32-Firmware for the 20×4
 * LCD, Esp32-Firmware-LCD16x2 for the 16×2 LCD): change them all together.
 *
 *     lockerMessage(report.lockerActivity)
 *     → { tone: 'warn', title: 'Item detected. Close the door', text: '…', lcd: ['Item detected!', 'Close the door'] }
 */

const DEPOSIT = {
	unlocked: (locker) => ({
		tone: 'info',
		title: `Locker ${locker} is open`,
		text: 'Put the item inside, then close the door.',
		lcd: [`Locker ${locker} open`, 'Put item inside,'],
	}),

	door_open: (locker) => ({
		tone: 'info',
		title: 'Put the item inside',
		text: `The door of locker ${locker} is open. No item detected yet.`,
		lcd: ['Put item inside', `Locker ${locker}`],
	}),

	item_moved: (locker) => ({
		tone: 'warn',
		title: 'Item detected. Close the door',
		text: `The item is in locker ${locker}. Close the door to finish.`,
		lcd: ['Item detected!', 'Close the door'],
	}),

	done: (locker) => ({
		tone: 'ok',
		title: 'Item stored',
		text: `Locker ${locker} is closed and locked. Thank you!`,
		lcd: ['Item stored!', `Locker ${locker} locked`],
	}),

	failed: (locker) => ({
		tone: 'bad',
		title: 'No item found',
		text: `Locker ${locker} was closed, but no item was detected inside. Please try again.`,
		lcd: ['No item found!', 'Get a new code'],
	}),
};

const COLLECT = {
	unlocked: (locker) => ({
		tone: 'info',
		title: `Locker ${locker} is open`,
		text: 'Take your item, then close the door.',
		lcd: [`Locker ${locker} open`, 'Take your item,'],
	}),

	door_open: (locker) => ({
		tone: 'info',
		title: 'Take your item',
		text: `The door of locker ${locker} is open. Your item is still inside.`,
		lcd: ['Take your item', `Locker ${locker}`],
	}),

	item_moved: (locker) => ({
		tone: 'warn',
		title: 'Item taken. Close the door',
		text: `Locker ${locker} is empty. Close the door to finish.`,
		lcd: ['Item taken!', 'Close the door'],
	}),

	done: (locker) => ({
		tone: 'ok',
		title: 'Item collected',
		text: `Locker ${locker} is closed. Glad we could help!`,
		lcd: ['Item collected!', 'Thank you!'],
	}),

	failed: (locker) => ({
		tone: 'bad',
		title: 'The item is still in the locker',
		text: `Locker ${locker} was closed with the item inside. Please try again.`,
		lcd: ['Item still there', 'Get a new code'],
	}),
};

const BOTH = {
	door_warning: (locker) => ({
		tone: 'bad',
		title: 'The door is still open',
		text: `Please close the door of locker ${locker} fully.`,
		lcd: ['Close door fully', `Open: ${locker}`],
	}),

	checking: () => ({
		tone: 'info',
		title: 'Door closed',
		text: 'Checking the locker. This takes a second.',
		lcd: ['Door closed', 'Checking item...'],
	}),
};

/** The message for report.lockerActivity / match.lockerActivity, or null when there is none. */
export function lockerMessage(activity) {
	if (!activity) {
		return null;
	}

	const texts = activity.action === 'collect' ? COLLECT : DEPOSIT;
	const message = texts[activity.stage] ?? BOTH[activity.stage];

	return message ? message(activity.lockerLabel) : null;
}

/** The checklist under the message: [{ label, done }]. */
export function lockerSteps(activity) {
	const collect = activity.action === 'collect';
	const doorClosedAgain = ['checking', 'done'].includes(activity.stage);

	return [
		{ label: 'Locker open', done: true },
		{ label: collect ? 'Item taken' : 'Item inside', done: activity.itemMoved },
		{ label: 'Door closed', done: doorClosedAgain },
		{ label: collect ? 'Collected' : 'Stored', done: activity.stage === 'done' },
	];
}

/** True while the person is at the open locker: the code area is hidden meanwhile. */
export function isAtLocker(activity) {
	return Boolean(activity?.live && activity.kioskOnline);
}
