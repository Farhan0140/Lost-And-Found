/**
 * The lockers (LOCKER_COUNT of them): door switch, item switch and bolt servo, each with its own state machine.
 *
 *   LOCKED ──unlock()──▶ UNLOCKED ──door opens──▶ OPEN ──door closes──▶ CLOSING
 *     ▲                     │                       ▲                       │
 *     │          (20 s, door never opened)           └────door opens again───┤
 *     │                     ▼                                               │ closed 0.8 s
 *     └───── settled ── SETTLING ◀────────────── bolt slides back ◀─────────┘
 *
 *   SETTLING waits until the door has been closed for `settleMs` (1 s, counted from the
 *   moment it closed, so it overlaps the 0.8 s before the bolt moves) AND the item switch
 *   has not changed for `settleMs`. Then it reports `door_closed_settled { itemPresent }`.
 *   The SERVER decides from that whether a deposit worked or an item was collected —
 *   the firmware only reports what it sees.
 *
 *   A restart never moves a bolt. Its position is remembered in flash (BoltMemory.h), and the
 *   locker goes on from there: LOCKED, or UNLOCKED / OPEN. See begin().
 *
 *   While OPEN: after `doorWarningMs` (45 s) the kiosk beeps; after `doorUnresolvedMs`
 *   (60 s) `door_open_too_long` is reported and staff have to look at it.
 *
 * Every sensor change is also reported as a raw event (door_opened, item_detected, …).
 * Only the hardware loop (core 1) calls these methods.
 */

#pragma once

#include <Arduino.h>

#include "ServoAngles.h"
#include "config.h"

enum class LockerState : uint8_t {
	Locked,
	Unlocked,   // bolt open, waiting for the door to be opened
	Open,       // door open
	Closing,    // door closed, waiting a moment before the bolt slides back
	Settling,   // bolt locked, waiting for a stable item switch
};

const char *lockerStateName(LockerState state);

class Lockers {
public:
	/**
	 * Reads the switches and the remembered bolt positions, reports a `boot` event.
	 * Moves NO servo: only unlock() and the staff commands below start a movement.
	 */
	void begin();

	/** Call every loop: reads sensors, runs the state machines, switches servos off. */
	void update();

	/**
	 * Opens the bolt of `slot` (1-based).
	 * `sessionId` is the server's session (may be null for staff commands).
	 * Returns false (with `message`) when the locker cannot be opened right now.
	 */
	bool unlock(uint8_t slot, const char *sessionId, char *message, size_t messageSize);

	/** Setup portal: move a servo without touching the state machine. */
	void testServo(uint8_t slot, bool unlocked);

	// ── staff commands from the website ──────────────────────
	// Both return false (with `message`) while someone is using the locker.

	/** Moves the bolt to try it out (on = unlocked). Ends by itself after SERVO_TEST_MS. */
	bool servoTest(uint8_t slot, bool on, char *message, size_t messageSize);

	/** Saves new angles in flash, and moves the bolt to where they put it. */
	bool setServoAngles(uint8_t slot, int locked, int unlocked, char *message, size_t messageSize);

	/** True once after a servo stopped moving: the moment to repair a garbled LCD. */
	bool takeServoStopped();

	// ── what the kiosk shows ─────────────────────────────────

	LockerState state(uint8_t slot) const;
	bool doorClosed(uint8_t slot) const;
	bool itemPresent(uint8_t slot) const;
	bool servoLocked(uint8_t slot) const;

	/** True while a door has been open longer than the warning time. */
	bool anyDoorWarning() const;
	bool doorWarning(uint8_t slot) const;

	/** Writes e.g. "L1 L3" (server labels) of the lockers whose door is open. "" = none. */
	void openDoorLabels(char *out, size_t size) const;

private:
	struct Input {
		uint8_t pin = 0;
		int activeLevel = LOW;
		uint32_t debounceMs = 0;

		bool stable = false;        // debounced value (true = active)
		bool lastRaw = false;
		uint32_t rawChangedAt = 0;

		/** Returns true when the debounced value changed. */
		bool update(uint32_t now);
		bool readRaw() const;
	};

	struct Locker {
		uint8_t slot = 0;           // 1-based

		Input door;                 // active = door CLOSED
		Input item;                 // active = item PRESENT (switch pressed)

		LockerState state = LockerState::Locked;
		uint32_t stateSince = 0;

		bool servoLocked = true;
		bool savedLocked = true;    // what BoltMemory has in flash
		uint32_t servoMovedAt = 0;
		bool servoPowered = false;
		ServoAngles angles;

		bool testing = false;       // a servo test from the website is running
		uint32_t testStartedAt = 0;
		bool lockedBeforeTest = true;

		// The kiosk restarted while this bolt was unlocked. Nobody is using the locker, and it
		// is not locked by a timer: it waits for the server, or for its door to be used.
		bool unlockedAtStart = false;

		char sessionId[40] = "";

		uint32_t openedAt = 0;      // when the door opened (keeps counting across CLOSING bounces)
		bool warned = false;
		bool reportedTooLong = false;

		uint32_t closedAt = 0;      // when the door closed (the settle time counts from here)
		uint32_t itemStableSince = 0;
	};

	Locker lockers[LOCKER_COUNT];

	bool servoStopped = false;

	Locker *find(uint8_t slot);
	const Locker *find(uint8_t slot) const;

	void enter(Locker &locker, LockerState next);
	void startFrom(Locker &locker, uint32_t now);
	void moveServo(Locker &locker, bool locked);
	void rememberBolt(Locker &locker);
	void endServoTest(Locker &locker);
	void reportServo(const Locker &locker);
	bool inUse(const Locker &locker) const;
	void lockAndSettle(Locker &locker);
	void reportSettled(Locker &locker);
	void publishSnapshot(const Locker &locker);

	void updateLocker(Locker &locker, uint32_t now);
};

extern Lockers lockers;
