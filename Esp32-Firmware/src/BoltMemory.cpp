#include "BoltMemory.h"

#include <Preferences.h>

namespace boltMemory {

	static const char *NAMESPACE = "servo";

	/** "bolt1", "bolt2", … (the angles are "slot1", "slot2", …: see ServoAngles.cpp) */
	static void keyFor(uint8_t slot, char *out, size_t size) {
		snprintf(out, size, "bolt%u", slot);
	}

	bool isLocked(uint8_t slot) {
		Preferences preferences;

		char key[8];
		keyFor(slot, key, sizeof(key));

		// Read-write: on a brand-new board this creates the namespace.
		preferences.begin(NAMESPACE, false);

		const bool locked = preferences.isKey(key) ? preferences.getUShort(key, 1) != 0 : true;

		preferences.end();

		return locked;
	}

	bool save(uint8_t slot, bool locked) {
		Preferences preferences;

		char key[8];
		keyFor(slot, key, sizeof(key));

		if (!preferences.begin(NAMESPACE, false)) {
			return false;
		}

		const uint16_t value = locked ? 1 : 0;
		const bool written = preferences.putUShort(key, value) == sizeof(value);

		preferences.end();

		return written;
	}
}
