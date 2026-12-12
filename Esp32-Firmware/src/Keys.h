/**
 * The 3×4 keypad of the kiosk.
 *
 *     1 2 3
 *     4 5 6
 *     7 8 9
 *     * 0 #
 *
 * The 20×4 LCD shows a whole screen at once, so there are no page keys (the 16×2 kiosk
 * needs A and B for that).
 */

#pragma once

#include <Arduino.h>

namespace keys {
	void begin();

	/** The key that was just pressed, or '\0'. Call often. */
	char read();
}
