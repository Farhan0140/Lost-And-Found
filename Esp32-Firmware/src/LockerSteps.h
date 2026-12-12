/**
 * Guides the person at an open locker, step by step, on the LCD:
 *
 *   found item (deposit)            lost item (collect)
 *   ─────────────────────────────   ─────────────────────────────
 *   Locker L1 open                  Locker L1 open
 *   Put item inside                 Take your item
 *   Item detected! Close the door   Item taken! Close the door
 *   Door closed, checking…          Door closed, checking…
 *   Item stored!                    Item collected!
 *   (or: No item found!)            (or: Item still there)
 *
 * The steps before the result follow the switches directly, so the LCD reacts at once. The
 * result is what the SERVER decided: the LCD never confirms something the website does not.
 *
 * The website shows the same steps (lost_and_found_client/src/lib/lockerActivity.js, and
 * lost_and_found/src/modules/lockers/lockerActivity.js on the server), and the other firmware
 * folder has the same file. Change them all together.
 *
 *     lockerSteps.start(1, sessionId, "deposit", "L1");     // the bolt was just opened
 *     lockerSteps.update();                                 // every loop
 *     if (lockerSteps.active()) { lockerSteps.screen(lines); … }
 */

#pragma once

#include <Arduino.h>

#include "Shared.h"
#include "config.h"

class LockerSteps {
public:
	enum class Step : uint8_t {
		None,
		Unlocked,
		DoorOpen,
		ItemMoved,      // the item is inside (deposit) / was taken out (collect)
		DoorWarning,
		Checking,       // door closed; also while waiting for the server's decision
		Done,
		Failed,
		NoAnswer,       // the server did not tell the result in time
	};

	/** A code opened this locker. */
	void start(uint8_t slot, const char *sessionId, const char *action, const char *label);

	/** Forget this locker (staff opened it). */
	void stop(uint8_t slot);

	void update();

	/** Is there a step to show? */
	bool active() const { return shown() != nullptr; }

	/** True once after the step on the LCD changed. */
	bool takeChanged();

	/** The step on the LCD (for the sounds). */
	Step step() const;

	/** Writes the four lines of the screen. Only when active(). */
	void screen(char out[SCREEN_LINES][LCD_COLUMNS + 1]) const;

private:
	struct Visit {
		Step step = Step::None;
		uint32_t stepSince = 0;

		bool deposit = true;
		char sessionId[40] = "";
		char label[8] = "";

		// The locker is closed and has reported to the server; only the result is missing.
		bool closed = false;
		uint32_t closedSince = 0;
	};

	Visit visits[LOCKER_COUNT];

	bool changed = false;

	void enter(Visit &visit, Step next);
	void readResults();
	void updateVisit(Visit &visit, uint8_t slot);
	Step stepFromSensors(const Visit &visit, uint8_t slot) const;

	/** Two lockers at once: the one where something happened last. */
	const Visit *shown() const;

	static bool isFinal(Step step);
};

extern LockerSteps lockerSteps;
