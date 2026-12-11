/**
 * 16×2 character LCD (HD44780) with an I²C backpack (PCF8574).
 *
 *     display.begin();                         // finds the LCD on the I²C bus
 *     display.show("Line 1", "Line 2", "", "Line 4");
 *     display.showPage(1);                     // now lines 3–4 are visible
 *     display.update();                        // every loop: repairs the screen when needed
 *
 * A screen has four lines, but the LCD shows two: page 0 is lines 1–2 (keypad A) and
 * page 1 is lines 3–4 (keypad B).
 *
 * Only the lines that changed are re-written, so calling show() every loop does not
 * flicker. Text is cut / padded to 16 characters, and anything the LCD has no character
 * for is replaced.
 *
 * Why not a library: the LCD receives every byte as two 4-bit halves. One electrical
 * glitch (a servo starting, a loose wire) loses a half, and from then on the LCD pairs
 * the wrong halves and shows garbage until it is powered off. The usual libraries never
 * notice and ignore I²C errors. This driver re-synchronises the LCD and redraws it every
 * few seconds, and starts it again after it was unplugged or lost power.
 */

#pragma once

#include <Arduino.h>

#include "config.h"

class Display {
public:
	/** Looks for the LCD. If it is not there yet, update() keeps trying. */
	bool begin();

	bool available() const { return connected; }

	/**
	 * Sets the four lines of the screen (nullptr or "" = empty line). The LCD shows the two
	 * of the current page; the page stays as it is.
	 */
	void show(const char *line0, const char *line1, const char *line2, const char *line3);

	/** The same, but starts at lines 1–2: for a screen people have not seen yet. */
	void showNewScreen(const char *line0, const char *line1, const char *line2, const char *line3);

	/** Page 0 = lines 1–2, page 1 = lines 3–4. Drawn by the next show() or update(). */
	void showPage(uint8_t page);

	/** Call often: refreshes the screen, and reconnects an LCD that stopped answering. */
	void update();

	/** Repairs the screen with the next update(), not only every LCD_REFRESH_MS. */
	void refreshSoon();

	/** Writes a centred copy of `text` into `out` (LCD_COLUMNS + 1 bytes). */
	static void center(char *out, const char *text);

private:
	uint8_t address = 0;
	bool connected = false;

	// The four lines of the screen, and which two of them are visible.
	char lines[SCREEN_LINES][LCD_COLUMNS + 1] = {};
	uint8_t currentPage = 0;

	// Which rows of the LCD still have to be sent.
	bool dirty[LCD_ROWS] = {};

	uint32_t lastRefreshAt = 0;
	uint32_t lastAttemptAt = 0;

	bool find();
	bool connect();
	bool synchronise();
	void drawDirtyLines();
	void markAllDirty();
	void connectionLost();

	bool sendNibble(uint8_t nibble);
	bool sendBytes(bool isText, const uint8_t *bytes, size_t count);
	bool sendCommand(uint8_t command);
	bool sendLine(uint8_t row);

	static void fit(char *out, const char *text);
};

extern Display display;
