/**
 * Remembers in flash (ESP32 Preferences / NVS) whether each bolt is locked or unlocked.
 *
 *     boltMemory::save(1, false);               // the bolt of locker 1 is about to open
 *     bool locked = boltMemory::isLocked(1);    // after a restart: false
 *
 * A servo cannot tell where it stands, and no servo is moved at start-up to find out. So this
 * is how the kiosk knows its bolts again after a restart, a power cut or a firmware upload.
 */

#pragma once

#include <Arduino.h>

namespace boltMemory {
	/** The saved position. Nothing saved yet (new board) → locked. */
	bool isLocked(uint8_t slot);

	/** Returns false when the flash could not be written. */
	bool save(uint8_t slot, bool locked);
}
