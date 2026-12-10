/**
 * The 4×4 keypad. Used by the kiosk screens and by the setup portal, so that A and B turn
 * the LCD page in both.
 *
 *     1 2 3 A      A = lines 1–2 of the screen
 *     4 5 6 B      B = lines 3–4 of the screen
 *     7 8 9 C      C, D = not used
 *     * 0 # D
 */

#pragma once

#include <Arduino.h>

namespace keys {
	void begin();

	/** The key that was just pressed, or '\0'. Call often. */
	char read();

	/** A and B show their half of the screen. Returns false for every other key. */
	bool turnPage(char key);
}
