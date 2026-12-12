#include "LockerSteps.h"

#include "Lockers.h"
#include "Log.h"

LockerSteps lockerSteps;

// How long a result stays on the LCD.
static const uint32_t RESULT_SHOW_MS = MESSAGE_SHOW_MS * 2;

// After the door closed, the server normally answers within a second.
static const uint32_t RESULT_TIMEOUT_MS = 15000;

static const char *stepName(LockerSteps::Step step) {
	switch (step) {
		case LockerSteps::Step::None:
			return "none";
		case LockerSteps::Step::Unlocked:
			return "unlocked";
		case LockerSteps::Step::DoorOpen:
			return "door open";
		case LockerSteps::Step::ItemMoved:
			return "item moved";
		case LockerSteps::Step::DoorWarning:
			return "door warning";
		case LockerSteps::Step::Checking:
			return "checking";
		case LockerSteps::Step::Done:
			return "done";
		case LockerSteps::Step::Failed:
			return "failed";
		case LockerSteps::Step::NoAnswer:
			return "no answer";
	}

	return "?";
}

// ─────────────────────────────────────────────────────────────
//  Start / stop
// ─────────────────────────────────────────────────────────────

void LockerSteps::start(uint8_t slot, const char *sessionId, const char *action, const char *label) {
	if (slot < 1 || slot > LOCKER_COUNT) {
		return;
	}

	Visit &visit = visits[slot - 1];

	visit = Visit();
	visit.deposit = strcmp(action, "collect") != 0;
	strlcpy(visit.sessionId, sessionId ? sessionId : "", sizeof(visit.sessionId));
	strlcpy(visit.label, label && label[0] ? label : "?", sizeof(visit.label));

	enter(visit, Step::Unlocked);
}

void LockerSteps::stop(uint8_t slot) {
	if (slot >= 1 && slot <= LOCKER_COUNT) {
		enter(visits[slot - 1], Step::None);
	}
}

// ─────────────────────────────────────────────────────────────
//  Loop
// ─────────────────────────────────────────────────────────────

void LockerSteps::update() {
	for (uint8_t slot = 1; slot <= LOCKER_COUNT; slot++) {
		updateVisit(visits[slot - 1], slot);
	}

	readResults();
}

void LockerSteps::updateVisit(Visit &visit, uint8_t slot) {
	if (visit.step == Step::None) {
		return;
	}

	if (isFinal(visit.step)) {
		if (millis() - visit.stepSince >= RESULT_SHOW_MS) {
			enter(visit, Step::None);
		}

		return;
	}

	// LOCKED again = the door is closed, the bolt is in, and the server was told.
	// What happens to the door after that is not part of this visit any more.
	if (!visit.closed && lockers.state(slot) == LockerState::Locked) {
		visit.closed = true;
		visit.closedSince = millis();
	}

	if (!visit.closed) {
		enter(visit, stepFromSensors(visit, slot));

		return;
	}

	enter(visit, Step::Checking);

	if (millis() - visit.closedSince >= RESULT_TIMEOUT_MS) {
		enter(visit, Step::NoAnswer);
	}
}

LockerSteps::Step LockerSteps::stepFromSensors(const Visit &visit, uint8_t slot) const {
	switch (lockers.state(slot)) {
		case LockerState::Unlocked:
			return Step::Unlocked;

		case LockerState::Open:
			if (lockers.doorWarning(slot)) {
				return Step::DoorWarning;
			}

			return lockers.itemPresent(slot) == visit.deposit ? Step::ItemMoved : Step::DoorOpen;

		default:
			return Step::Checking;
	}
}

/** The server's decision, see NetworkTask.cpp sendEvents(). */
void LockerSteps::readResults() {
	SessionResult result;

	while (xQueueReceive(shared::sessionResults, &result, 0) == pdTRUE) {
		for (Visit &visit : visits) {
			// The answer may come late, when the LCD already says NoAnswer.
			const bool waiting = visit.closed && visit.step != Step::None;

			if (waiting && strcmp(visit.sessionId, result.sessionId) == 0) {
				enter(visit, result.ok ? Step::Done : Step::Failed);
			}
		}
	}
}

void LockerSteps::enter(Visit &visit, Step next) {
	if (visit.step == next) {
		return;
	}

	LOG("STEPS", "locker %s: %s → %s", visit.label, stepName(visit.step), stepName(next));

	visit.step = next;
	visit.stepSince = millis();

	changed = true;
}

// ─────────────────────────────────────────────────────────────
//  What the LCD shows
// ─────────────────────────────────────────────────────────────

bool LockerSteps::isFinal(Step step) {
	return step == Step::Done || step == Step::Failed || step == Step::NoAnswer;
}

const LockerSteps::Visit *LockerSteps::shown() const {
	const uint32_t now = millis();
	const Visit *latest = nullptr;

	for (const Visit &visit : visits) {
		if (visit.step == Step::None) {
			continue;
		}

		if (!latest || now - visit.stepSince < now - latest->stepSince) {
			latest = &visit;
		}
	}

	return latest;
}

bool LockerSteps::takeChanged() {
	const bool value = changed;
	changed = false;

	return value;
}

LockerSteps::Step LockerSteps::step() const {
	const Visit *visit = shown();

	return visit ? visit->step : Step::None;
}

void LockerSteps::screen(char out[SCREEN_LINES][LCD_COLUMNS + 1]) const {
	for (uint8_t line = 0; line < SCREEN_LINES; line++) {
		out[line][0] = '\0';
	}

	const Visit *visit = shown();

	if (!visit) {
		return;
	}

	const auto set = [out](const char *line0, const char *line1, const char *line2, const char *line3) {
		strlcpy(out[0], line0, LCD_COLUMNS + 1);
		strlcpy(out[1], line1, LCD_COLUMNS + 1);
		strlcpy(out[2], line2, LCD_COLUMNS + 1);
		strlcpy(out[3], line3, LCD_COLUMNS + 1);
	};

	const bool deposit = visit->deposit;

	char locker[32];
	snprintf(locker, sizeof(locker), "Locker %s", visit->label);

	char line[32];

	switch (visit->step) {
		case Step::None:
			break;

		case Step::Unlocked:
			snprintf(line, sizeof(line), "Locker %s open", visit->label);
			set(line, deposit ? "Put item inside," : "Take your item,", "close the door.", "Thank you!");
			break;

		case Step::DoorOpen:
			set(deposit ? "Put item inside" : "Take your item", locker,
				deposit ? "No item seen yet" : "Item still there", "");
			break;

		case Step::ItemMoved:
			set(deposit ? "Item detected!" : "Item taken!", "Close the door", locker, "");
			break;

		case Step::DoorWarning:
			snprintf(line, sizeof(line), "Open: %s", visit->label);
			set("Close door fully", line, "", "");
			break;

		case Step::Checking:
			set("Door closed", "Checking item...", locker, "Please wait");
			break;

		case Step::Done:
			if (deposit) {
				snprintf(line, sizeof(line), "Locker %s locked", visit->label);
				set("Item stored!", line, "Thank you!", "");
			} else {
				set("Item collected!", "Thank you!", locker, "");
			}
			break;

		case Step::Failed:
			set(deposit ? "No item found!" : "Item still there", "Get a new code", "in the SmartFind", "app.");
			break;

		case Step::NoAnswer:
			set("Door closed", "No server answer", "See the website", "for the result.");
			break;
	}
}
