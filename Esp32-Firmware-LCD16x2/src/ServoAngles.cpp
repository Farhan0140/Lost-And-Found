#include "ServoAngles.h"

#include <Preferences.h>

#include "Log.h"

static const char *NAMESPACE = "servo";

/** "slot1", "slot2", … */
static void keyFor(uint8_t slot, char *out, size_t size) {
	snprintf(out, size, "slot%u", slot);
}

bool ServoAngles::valid(int locked, int unlocked) {
	if (locked < 0 || locked > 180 || unlocked < 0 || unlocked > 180) {
		return false;
	}

	return abs(locked - unlocked) >= SERVO_MIN_TRAVEL;
}

ServoAngles ServoAngles::load(uint8_t slot) {
	Preferences preferences;
	ServoAngles angles;

	char key[8];
	keyFor(slot, key, sizeof(key));

	// Read-write: on a brand-new board this creates the namespace.
	preferences.begin(NAMESPACE, false);

	const bool saved = preferences.isKey(key);
	const uint16_t packed = saved ? preferences.getUShort(key, 0) : 0;

	preferences.end();

	if (!saved) {
		return angles;
	}

	const uint8_t locked = packed >> 8;
	const uint8_t unlocked = packed & 0xFF;

	if (!valid(locked, unlocked)) {
		LOG("CONFIG", "slot %u: saved servo angles are not usable — using the defaults", slot);

		return angles;
	}

	angles.locked = locked;
	angles.unlocked = unlocked;

	return angles;
}

bool ServoAngles::save(uint8_t slot) const {
	Preferences preferences;

	char key[8];
	keyFor(slot, key, sizeof(key));

	// Both angles in one value: a power cut can never save only one of them.
	const uint16_t packed = (static_cast<uint16_t>(locked) << 8) | unlocked;

	if (!preferences.begin(NAMESPACE, false)) {
		return false;
	}

	const bool written = preferences.putUShort(key, packed) == sizeof(packed);

	preferences.end();

	return written;
}
