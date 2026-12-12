#include "Lockers.h"

#include "BoltMemory.h"
#include "Log.h"
#include "Servos.h"
#include "Shared.h"

Lockers lockers;

const char *lockerStateName(LockerState state) {
	switch (state) {
		case LockerState::Locked:
			return "LOCKED";
		case LockerState::Unlocked:
			return "UNLOCKED";
		case LockerState::Open:
			return "OPEN";
		case LockerState::Closing:
			return "CLOSING";
		case LockerState::Settling:
			return "SETTLING";
	}

	return "?";
}

// ─────────────────────────────────────────────────────────────
//  Debounced input
// ─────────────────────────────────────────────────────────────

bool Lockers::Input::readRaw() const {
	return digitalRead(pin) == activeLevel;
}

bool Lockers::Input::update(uint32_t now) {
	const bool raw = readRaw();

	if (raw != lastRaw) {
		lastRaw = raw;
		rawChangedAt = now;
	}

	if (raw != stable && now - rawChangedAt >= debounceMs) {
		stable = raw;

		return true;
	}

	return false;
}

// ─────────────────────────────────────────────────────────────
//  Setup
// ─────────────────────────────────────────────────────────────

/** GPIO 34–39 are input-only and have no pull-up resistor inside the ESP32. */
static bool hasInternalPullup(uint8_t pin) {
	return pin < 34;
}

void Lockers::begin() {
	const uint32_t now = millis();

	for (uint8_t index = 0; index < LOCKER_COUNT; index++) {
		Locker &locker = lockers[index];

		locker.slot = index + 1;
		locker.angles = ServoAngles::load(locker.slot);

		LOG("LOCKER", "slot %u: servo locked at %u°, unlocked at %u°", locker.slot,
			locker.angles.locked, locker.angles.unlocked);

		// Both are switches to GND, held HIGH by a pull-up until they are pressed.
		pinMode(DOOR_PINS[index], INPUT_PULLUP);

		if (hasInternalPullup(ITEM_PINS[index])) {
			pinMode(ITEM_PINS[index], INPUT_PULLUP);
		} else {
			pinMode(ITEM_PINS[index], INPUT);

			LOG("LOCKER", "slot %u: item switch on GPIO %u needs a 10k resistor to 3.3 V (no internal pull-up)",
				locker.slot, ITEM_PINS[index]);
		}

		locker.door.pin = DOOR_PINS[index];
		locker.door.activeLevel = DOOR_CLOSED_LEVEL;
		locker.door.debounceMs = DOOR_DEBOUNCE_MS;

		locker.item.pin = ITEM_PINS[index];
		locker.item.activeLevel = ITEM_PRESENT_LEVEL;
		locker.item.debounceMs = ITEM_DEBOUNCE_MS;
	}

	// Let the pull-ups settle, then take the starting readings without debouncing.
	delay(20);

	for (Locker &locker : lockers) {
		locker.door.stable = locker.door.lastRaw = locker.door.readRaw();
		locker.item.stable = locker.item.lastRaw = locker.item.readRaw();
		locker.door.rawChangedAt = locker.item.rawChangedAt = now;
		locker.itemStableSince = now;

		startFrom(locker, now);
		publishSnapshot(locker);

		LOG("LOCKER", "slot %u: door %s, %s, bolt was left %s → %s (servo not moved)", locker.slot,
			locker.door.stable ? "closed" : "OPEN",
			locker.item.stable ? "item present" : "empty",
			locker.servoLocked ? "locked" : "UNLOCKED",
			lockerStateName(locker.state));
	}

	// Tell the server what we see after a (re)boot — it reconciles any session left open.
	char data[256];
	size_t used = snprintf(data, sizeof(data), "{\"firmware\":\"%s\",\"lockers\":[", FIRMWARE_VERSION);

	for (uint8_t index = 0; index < LOCKER_COUNT; index++) {
		const Locker &locker = lockers[index];

		used += snprintf(data + used, sizeof(data) - used,
			"%s{\"slot\":%u,\"doorClosed\":%s,\"itemPresent\":%s}",
			index > 0 ? "," : "",
			locker.slot,
			locker.door.stable ? "true" : "false",
			locker.item.stable ? "true" : "false");
	}

	snprintf(data + used, sizeof(data) - used, "]}");

	shared::events.push("boot", 0, nullptr, data);

	// Staff have to know about a locker that is standing unlocked.
	for (const Locker &locker : lockers) {
		if (!locker.servoLocked) {
			shared::events.push("unlocked_at_start", locker.slot);
		}
	}
}

/**
 * After a restart the locker goes on from where its bolt was left. The servo is not touched,
 * whatever the door switch says: an open, broken or unconnected switch must not open a locker.
 */
void Lockers::startFrom(Locker &locker, uint32_t now) {
	locker.servoLocked = locker.savedLocked = boltMemory::isLocked(locker.slot);

	if (locker.servoLocked) {
		enter(locker, LockerState::Locked);
	} else if (locker.door.stable) {
		enter(locker, LockerState::Unlocked);
		locker.unlockedAtStart = true;
	} else {
		locker.openedAt = now;
		enter(locker, LockerState::Open);
	}
}

// ─────────────────────────────────────────────────────────────
//  Loop
// ─────────────────────────────────────────────────────────────

void Lockers::update() {
	const uint32_t now = millis();

	for (Locker &locker : lockers) {
		updateLocker(locker, now);

		if (locker.testing && now - locker.testStartedAt >= SERVO_TEST_MS) {
			endServoTest(locker);
		}

		// Switch the servo signal off once it has had time to move (SG90s buzz otherwise).
		// millis(), not `now`: the servo may have been started a few lines above, AFTER `now`.
		if (locker.servoPowered && millis() - locker.servoMovedAt >= SERVO_MOVE_MS) {
			if (SERVO_RELEASE_AFTER_MOVE) {
				servos::release(locker.slot);
			}

			locker.servoPowered = false;
			servoStopped = true;

			rememberBolt(locker);
		}
	}
}

void Lockers::updateLocker(Locker &locker, uint32_t now) {
	const Timings timings = shared::status.timings();

	// ── raw sensor events ────────────────────────────────────

	if (locker.door.update(now)) {
		shared::events.push(locker.door.stable ? "door_closed" : "door_opened", locker.slot, locker.sessionId);
		publishSnapshot(locker);
	}

	if (locker.item.update(now)) {
		shared::events.push(locker.item.stable ? "item_detected" : "item_removed", locker.slot, locker.sessionId);
		locker.itemStableSince = now;
		publishSnapshot(locker);
	}

	const bool doorClosed = locker.door.stable;
	const uint32_t inState = now - locker.stateSince;

	// ── state machine ────────────────────────────────────────

	switch (locker.state) {
		case LockerState::Locked:
			// Door opened although the bolt is locked (forced, or bolt not engaged).
			// Treat it like any open door so it is warned about and re-locked.
			if (!doorClosed) {
				LOG("LOCKER", "slot %u: door opened while LOCKED", locker.slot);

				locker.openedAt = now;
				enter(locker, LockerState::Open);
			}
			break;

		case LockerState::Unlocked:
			if (!doorClosed) {
				locker.openedAt = now;
				enter(locker, LockerState::Open);
			} else if (!locker.unlockedAtStart && inState >= UNLOCK_WINDOW_MS) {
				LOG("LOCKER", "slot %u: door was not opened within %lu s — locking again",
					locker.slot, static_cast<unsigned long>(UNLOCK_WINDOW_MS / 1000));

				lockAndSettle(locker);
			}
			break;

		case LockerState::Open: {
			const uint32_t openFor = now - locker.openedAt;

			if (!locker.warned && openFor >= timings.doorWarningMs) {
				locker.warned = true;

				// The website shows the same warning.
				shared::events.push("door_warning", locker.slot, locker.sessionId);

				LOG("LOCKER", "slot %u: door open for %lu s — warning", locker.slot,
					static_cast<unsigned long>(openFor / 1000));
			}

			if (!locker.reportedTooLong && openFor >= timings.doorUnresolvedMs) {
				locker.reportedTooLong = true;

				char data[32];
				snprintf(data, sizeof(data), "{\"seconds\":%lu}", static_cast<unsigned long>(openFor / 1000));

				shared::events.push("door_open_too_long", locker.slot, locker.sessionId, data);
			}

			if (doorClosed) {
				locker.closedAt = now;
				enter(locker, LockerState::Closing);
			}
			break;
		}

		case LockerState::Closing:
			if (!doorClosed) {
				// Bounced open again: back to OPEN, the open timer keeps running.
				enter(locker, LockerState::Open);
			} else if (inState >= CLOSE_BEFORE_LOCK_MS) {
				lockAndSettle(locker);
			}
			break;

		case LockerState::Settling:
			if (!doorClosed) {
				// Should not happen with the bolt locked — treat as an open door.
				locker.openedAt = now;
				enter(locker, LockerState::Open);
			} else if (now - locker.closedAt >= timings.settleMs && now - locker.itemStableSince >= timings.settleMs) {
				// Door shut for settleMs and the item switch has not changed meanwhile → report it.
				// Counting from the close (not from the bolt) saves ~0.8 s per deposit.
				reportSettled(locker);
			}
			break;
	}
}

// ─────────────────────────────────────────────────────────────
//  Actions
// ─────────────────────────────────────────────────────────────

bool Lockers::unlock(uint8_t slot, const char *sessionId, char *message, size_t messageSize) {
	Locker *locker = find(slot);

	if (!locker) {
		snprintf(message, messageSize, "slot %u does not exist on this kiosk", slot);

		return false;
	}

	switch (locker->state) {
		case LockerState::Settling:
			// Door is closed and locked; finish the old cycle first so the server sees it.
			reportSettled(*locker);
			break;

		case LockerState::Locked:
			break;

		case LockerState::Unlocked:
		case LockerState::Open:
		case LockerState::Closing:
			// Door open with the bolt locked (a bad door switch, for example), or unlocked since
			// a restart: not opened by anybody, so this is a normal opening.
			if (locker->servoLocked || locker->unlockedAtStart) {
				break;
			}

			// Already open — nothing to do, but the new session takes over.
			strlcpy(locker->sessionId, sessionId ? sessionId : "", sizeof(locker->sessionId));
			snprintf(message, messageSize, "already open");

			return true;
	}

	strlcpy(locker->sessionId, sessionId ? sessionId : "", sizeof(locker->sessionId));

	moveServo(*locker, false);
	enter(*locker, LockerState::Unlocked);
	locker->unlockedAtStart = false;

	shared::events.push("unlocked", slot, locker->sessionId);
	publishSnapshot(*locker);

	snprintf(message, messageSize, "unlocked");

	return true;
}

void Lockers::testServo(uint8_t slot, bool unlocked) {
	Locker *locker = find(slot);

	if (!locker) {
		return;
	}

	LOG("LOCKER", "slot %u: servo test → %s", slot, unlocked ? "unlocked" : "locked");

	moveServo(*locker, !unlocked);
	publishSnapshot(*locker);
}

bool Lockers::servoTest(uint8_t slot, bool on, char *message, size_t messageSize) {
	Locker *locker = find(slot);

	if (!locker) {
		snprintf(message, messageSize, "slot %u does not exist on this kiosk", slot);

		return false;
	}

	if (inUse(*locker)) {
		snprintf(message, messageSize, "someone is using this locker right now");

		return false;
	}

	LOG("LOCKER", "slot %u: servo test from the website → %s", slot, on ? "unlocked" : "locked");

	// Switching On twice: "before" is still what it was before the first time.
	bool lockedBefore = locker->testing ? locker->lockedBeforeTest : locker->servoLocked;

	moveServo(*locker, !on);

	// Staff locked a bolt that was unlocked since a restart → an ordinary locked locker again.
	if (!on && locker->unlockedAtStart) {
		enter(*locker, LockerState::Locked);
		lockedBefore = true;
	}

	locker->lockedBeforeTest = lockedBefore;
	locker->testing = true;
	locker->testStartedAt = millis();

	reportServo(*locker);
	snprintf(message, messageSize, on ? "bolt unlocked" : "bolt locked");

	return true;
}

/** Locks the bolt again if the test unlocked it. Never the other way: time must not open a locker. */
void Lockers::endServoTest(Locker &locker) {
	locker.testing = false;

	if (locker.servoLocked || !locker.lockedBeforeTest) {
		return;
	}

	LOG("LOCKER", "slot %u: servo test over → locked", locker.slot);

	moveServo(locker, true);
	reportServo(locker);
}

bool Lockers::setServoAngles(uint8_t slot, int locked, int unlocked, char *message, size_t messageSize) {
	Locker *locker = find(slot);

	if (!locker) {
		snprintf(message, messageSize, "slot %u does not exist on this kiosk", slot);

		return false;
	}

	if (!ServoAngles::valid(locked, unlocked)) {
		snprintf(message, messageSize, "angles must be 0-180 and at least %u apart", SERVO_MIN_TRAVEL);

		return false;
	}

	if (inUse(*locker)) {
		snprintf(message, messageSize, "someone is using this locker right now");

		return false;
	}

	ServoAngles next;
	next.locked = locked;
	next.unlocked = unlocked;

	if (!next.save(slot)) {
		LOG("LOCKER", "slot %u: could NOT save the servo angles", slot);
		snprintf(message, messageSize, "could not write to flash");

		return false;
	}

	locker->angles = next;

	LOG("LOCKER", "slot %u: servo angles saved: locked %d°, unlocked %d°", slot, locked, unlocked);

	// Same position, new angle: the result is visible straight away. A running test goes on.
	const bool testing = locker->testing;

	moveServo(*locker, locker->servoLocked);
	locker->testing = testing;

	char data[56];
	snprintf(data, sizeof(data), "{\"lockedAngle\":%d,\"unlockedAngle\":%d}", locked, unlocked);

	shared::events.push("servo_angles", slot, nullptr, data);
	publishSnapshot(*locker);

	snprintf(message, messageSize, "angles saved");

	return true;
}

/** A student or a force-open has the bolt: staff must not move it under their hands. */
bool Lockers::inUse(const Locker &locker) const {
	return locker.sessionId[0] != '\0' ||
		(locker.state == LockerState::Unlocked && !locker.unlockedAtStart) ||
		locker.state == LockerState::Closing ||
		locker.state == LockerState::Settling;
}

/** Shows the new bolt position on the website straight away (not at the next heartbeat). */
void Lockers::reportServo(const Locker &locker) {
	shared::events.push(locker.servoLocked ? "locked" : "unlocked", locker.slot);
	publishSnapshot(locker);
}

void Lockers::lockAndSettle(Locker &locker) {
	// Already locked when the door was opened by force, or looked open after a restart.
	if (!locker.servoLocked) {
		moveServo(locker, true);
	}

	shared::events.push("locked", locker.slot, locker.sessionId);

	// Coming from UNLOCKED (door never opened): there was no close, so start the settle time now.
	// Coming from CLOSING: closedAt is already set, the settle time is partly over.
	if (locker.state != LockerState::Closing) {
		locker.closedAt = millis();
	}

	enter(locker, LockerState::Settling);
	publishSnapshot(locker);
}

void Lockers::reportSettled(Locker &locker) {
	char data[32];
	snprintf(data, sizeof(data), "{\"itemPresent\":%s}", locker.item.stable ? "true" : "false");

	shared::events.push("door_closed_settled", locker.slot, locker.sessionId, data);

	locker.sessionId[0] = '\0';
	enter(locker, LockerState::Locked);
}

void Lockers::enter(Locker &locker, LockerState next) {
	if (locker.state != next) {
		LOG("LOCKER", "slot %u: %s → %s", locker.slot, lockerStateName(locker.state), lockerStateName(next));
	}

	// Leaving the open phase for good: reset the open-door warnings.
	if (next == LockerState::Locked || next == LockerState::Unlocked) {
		locker.warned = false;
		locker.reportedTooLong = false;
	}

	if (next != LockerState::Unlocked) {
		locker.unlockedAtStart = false;
	}

	locker.state = next;
	locker.stateSince = millis();
}

/** The ONLY place that moves a bolt. Never called at start-up. */
void Lockers::moveServo(Locker &locker, bool locked) {
	// "Unlocked" is remembered before the bolt leaves, "locked" once it has arrived (update()).
	// So if the power fails halfway, the kiosk never calls a half-open locker locked.
	if (!locked) {
		locker.servoLocked = false;
		rememberBolt(locker);
	}

	servos::move(locker.slot, locked ? locker.angles.locked : locker.angles.unlocked);

	locker.servoLocked = locked;
	locker.servoPowered = true;
	locker.servoMovedAt = millis();

	// Any real movement (a code, the door closing) replaces a test.
	locker.testing = false;
}

/** Saves the bolt position for the next start (only when it changed: flash wears out). */
void Lockers::rememberBolt(Locker &locker) {
	if (locker.savedLocked == locker.servoLocked) {
		return;
	}

	if (!boltMemory::save(locker.slot, locker.servoLocked)) {
		LOG("LOCKER", "slot %u: could NOT save the bolt position", locker.slot);

		return;
	}

	locker.savedLocked = locker.servoLocked;
}

void Lockers::publishSnapshot(const Locker &locker) {
	LockerSnapshot snapshot;

	snapshot.doorClosed = locker.door.stable;
	snapshot.itemPresent = locker.item.stable;
	snapshot.servoLocked = locker.servoLocked;
	snapshot.lockedAngle = locker.angles.locked;
	snapshot.unlockedAngle = locker.angles.unlocked;

	shared::status.setSnapshot(locker.slot, snapshot);
}

// ─────────────────────────────────────────────────────────────
//  Queries
// ─────────────────────────────────────────────────────────────

Lockers::Locker *Lockers::find(uint8_t slot) {
	if (slot < 1 || slot > LOCKER_COUNT) {
		return nullptr;
	}

	return &lockers[slot - 1];
}

const Lockers::Locker *Lockers::find(uint8_t slot) const {
	if (slot < 1 || slot > LOCKER_COUNT) {
		return nullptr;
	}

	return &lockers[slot - 1];
}

LockerState Lockers::state(uint8_t slot) const {
	const Locker *locker = find(slot);

	return locker ? locker->state : LockerState::Locked;
}

bool Lockers::doorClosed(uint8_t slot) const {
	const Locker *locker = find(slot);

	return locker ? locker->door.stable : true;
}

bool Lockers::itemPresent(uint8_t slot) const {
	const Locker *locker = find(slot);

	return locker ? locker->item.stable : false;
}

bool Lockers::servoLocked(uint8_t slot) const {
	const Locker *locker = find(slot);

	return locker ? locker->servoLocked : true;
}

bool Lockers::takeServoStopped() {
	const bool stopped = servoStopped;
	servoStopped = false;

	return stopped;
}

bool Lockers::anyDoorWarning() const {
	for (const Locker &locker : lockers) {
		if (locker.warned && (locker.state == LockerState::Open || locker.state == LockerState::Closing)) {
			return true;
		}
	}

	return false;
}

bool Lockers::doorWarning(uint8_t slot) const {
	const Locker *locker = find(slot);

	return locker && locker->warned && locker->state == LockerState::Open;
}

void Lockers::openDoorLabels(char *out, size_t size) const {
	out[0] = '\0';

	size_t used = 0;

	for (const Locker &locker : lockers) {
		if (locker.door.stable) {
			continue;
		}

		char label[8];
		shared::status.label(locker.slot, label, sizeof(label));

		used += snprintf(out + used, size > used ? size - used : 0, "%s%s", used > 0 ? " " : "", label);

		if (used >= size) {
			break;
		}
	}
}
