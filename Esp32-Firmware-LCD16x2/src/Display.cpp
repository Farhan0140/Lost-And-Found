#include "Display.h"

#include <Wire.h>

#include "I2cBus.h"
#include "Log.h"

Display display;

// ─────────────────────────────────────────────────────────────
//  Hardware details
// ─────────────────────────────────────────────────────────────

// How the backpack's PCF8574 chip is wired to the LCD. Its upper four bits are D4–D7.
static const uint8_t BIT_TEXT = 0x01;        // RS: 1 = text, 0 = command
static const uint8_t BIT_ENABLE = 0x04;      // E: the LCD reads D4–D7 when this falls
static const uint8_t BIT_BACKLIGHT = 0x08;

// HD44780 commands
static const uint8_t CMD_CLEAR = 0x01;
static const uint8_t CMD_HOME = 0x02;            // also undoes a shifted screen
static const uint8_t CMD_WRITE_LEFT_TO_RIGHT = 0x06;
static const uint8_t CMD_SCREEN_ON = 0x0C;       // no cursor, no blinking
static const uint8_t CMD_4_BIT_2_LINES = 0x28;
static const uint8_t CMD_SET_POSITION = 0x80;

static const uint8_t ROW_START[LCD_ROWS] = {0x00, 0x40};

// ─────────────────────────────────────────────────────────────
//  Finding and starting the LCD
// ─────────────────────────────────────────────────────────────

/** The two usual addresses first, then every other one a PCF8574 / PCF8574A can have. */
bool Display::find() {
	static const uint8_t USUAL[] = {0x27, 0x3F};

	for (const uint8_t candidate : USUAL) {
		if (i2cBus::present(candidate)) {
			address = candidate;
			return true;
		}
	}

	for (uint8_t candidate = 0x20; candidate <= 0x3F; candidate++) {
		const bool possible = candidate <= 0x27 || candidate >= 0x38;

		// Every try on a blocked bus costs 50 ms, and the keypad would feel it.
		if (!i2cBus::working()) {
			return false;
		}

		if (possible && i2cBus::present(candidate)) {
			address = candidate;
			return true;
		}
	}

	return false;
}

bool Display::begin() {
	lastAttemptAt = millis();

	if (connect()) {
		return true;
	}

	LOG("LCD", "no LCD found — check SDA/SCL wiring and 5 V (will keep trying)");

	return false;
}

bool Display::connect() {
	if (!find()) {
		return false;
	}

	if (!synchronise() || !sendCommand(CMD_CLEAR)) {
		return false;
	}

	delay(2);   // clearing is slow

	connected = true;
	lastRefreshAt = millis();
	markAllDirty();

	LOG("LCD", "found at 0x%02X", address);

	return true;
}

/**
 * Brings the LCD into a known state, whatever state it is in: just powered on, running
 * normally, or out of step by half a byte. The text on the screen is not touched.
 */
bool Display::synchronise() {
	// Three times "8-bit mode" works from every state (this is the data sheet's own recipe).
	if (!sendNibble(0x3)) {
		return false;
	}

	delayMicroseconds(4500);

	if (!sendNibble(0x3)) {
		return false;
	}

	delayMicroseconds(2000);

	if (!sendNibble(0x3)) {
		return false;
	}

	delayMicroseconds(150);

	// … then switch to 4-bit mode, the way the backpack is wired.
	if (!sendNibble(0x2)) {
		return false;
	}

	delayMicroseconds(150);

	if (!sendCommand(CMD_4_BIT_2_LINES) ||
		!sendCommand(CMD_SCREEN_ON) ||
		!sendCommand(CMD_WRITE_LEFT_TO_RIGHT) ||
		!sendCommand(CMD_HOME)) {
		return false;
	}

	delay(2);   // going home is slow

	return true;
}

// ─────────────────────────────────────────────────────────────
//  Showing text
// ─────────────────────────────────────────────────────────────

void Display::show(const char *line0, const char *line1, const char *line2, const char *line3) {
	const char *wanted[SCREEN_LINES] = {line0, line1, line2, line3};

	for (uint8_t line = 0; line < SCREEN_LINES; line++) {
		char fitted[LCD_COLUMNS + 1];
		fit(fitted, wanted[line] ? wanted[line] : "");

		if (strcmp(fitted, lines[line]) == 0) {
			continue;
		}

		strlcpy(lines[line], fitted, sizeof(lines[line]));

		// A line on the other page is only remembered.
		if (line / LCD_ROWS == currentPage) {
			dirty[line % LCD_ROWS] = true;
		}
	}

	drawDirtyLines();
}

void Display::showNewScreen(const char *line0, const char *line1, const char *line2, const char *line3) {
	showPage(0);
	show(line0, line1, line2, line3);
}

void Display::showPage(uint8_t page) {
	if (page >= SCREEN_PAGES || page == currentPage) {
		return;
	}

	currentPage = page;
	markAllDirty();
}

void Display::update() {
	const uint32_t now = millis();

	if (!connected) {
		if (now - lastAttemptAt >= LCD_RETRY_MS) {
			lastAttemptAt = now;

			if (connect()) {
				drawDirtyLines();
			}
		}

		return;
	}

	// Repair whatever a glitch may have done. On a healthy screen nothing visible happens.
	if (now - lastRefreshAt >= LCD_REFRESH_MS) {
		lastRefreshAt = now;

		if (!synchronise()) {
			connectionLost();
			return;
		}

		markAllDirty();
	}

	// Also draws a page that was just turned to.
	drawDirtyLines();
}

void Display::refreshSoon() {
	lastRefreshAt = millis() - LCD_REFRESH_MS;
}

void Display::drawDirtyLines() {
	if (!connected) {
		return;
	}

	for (uint8_t row = 0; row < LCD_ROWS; row++) {
		if (!dirty[row]) {
			continue;
		}

		if (!sendLine(row)) {
			connectionLost();
			return;
		}

		dirty[row] = false;
	}
}

void Display::markAllDirty() {
	for (bool &row : dirty) {
		row = true;
	}
}

void Display::connectionLost() {
	LOG("LCD", "the LCD at 0x%02X stopped answering — will keep trying", address);

	connected = false;
	lastAttemptAt = millis();
}

/** Copies `text` into `out` as exactly LCD_COLUMNS characters the LCD can show. */
void Display::fit(char *out, const char *text) {
	uint8_t length = 0;

	for (const char *cursor = text; *cursor && length < LCD_COLUMNS; cursor++) {
		const unsigned char character = static_cast<unsigned char>(*cursor);

		if ((character & 0xC0) == 0x80) {
			// The rest of a UTF-8 character that was already replaced by one '?'.
			continue;
		}

		if (character >= 0x80) {
			out[length++] = '?';
		} else if (character < 0x20 || character == 0x7F) {
			out[length++] = ' ';
		} else if (character == '\\') {
			out[length++] = '/';   // the LCD shows ¥ for a backslash
		} else if (character == '~') {
			out[length++] = '-';   // … and an arrow for a tilde
		} else {
			out[length++] = static_cast<char>(character);
		}
	}

	while (length < LCD_COLUMNS) {
		out[length++] = ' ';
	}

	out[LCD_COLUMNS] = '\0';
}

void Display::center(char *out, const char *text) {
	const size_t length = strnlen(text, LCD_COLUMNS);
	const size_t padding = (LCD_COLUMNS - length) / 2;

	memset(out, ' ', padding);
	memcpy(out + padding, text, length);
	out[padding + length] = '\0';
}

// ─────────────────────────────────────────────────────────────
//  Sending bytes to the LCD (every function returns false on an I²C error)
// ─────────────────────────────────────────────────────────────

bool Display::sendLine(uint8_t row) {
	const char *text = lines[currentPage * LCD_ROWS + row];

	return sendCommand(CMD_SET_POSITION | ROW_START[row]) &&
		sendBytes(true, reinterpret_cast<const uint8_t *>(text), LCD_COLUMNS);
}

bool Display::sendCommand(uint8_t command) {
	return sendBytes(false, &command, 1);
}

/**
 * One I²C message for the whole text: a line takes about 6 ms. (At 100 kHz one I²C byte
 * takes 90 µs, which is also the pause the LCD needs between characters.)
 *
 * A line is 1 + 4 × 16 = 65 bytes; Wire's buffer holds 128.
 */
bool Display::sendBytes(bool isText, const uint8_t *bytes, size_t count) {
	const uint8_t control = BIT_BACKLIGHT | (isText ? BIT_TEXT : 0);

	Wire.beginTransmission(address);
	Wire.write(control);

	for (size_t index = 0; index < count; index++) {
		const uint8_t high = bytes[index] & 0xF0;
		const uint8_t low = bytes[index] << 4;

		Wire.write(static_cast<uint8_t>(high | control | BIT_ENABLE));
		Wire.write(static_cast<uint8_t>(high | control));
		Wire.write(static_cast<uint8_t>(low | control | BIT_ENABLE));
		Wire.write(static_cast<uint8_t>(low | control));
	}

	return i2cBus::finish();
}

/** Half a byte: only for synchronise(). */
bool Display::sendNibble(uint8_t nibble) {
	const uint8_t value = static_cast<uint8_t>(nibble << 4) | BIT_BACKLIGHT;

	Wire.beginTransmission(address);
	Wire.write(value);
	Wire.write(static_cast<uint8_t>(value | BIT_ENABLE));
	Wire.write(value);

	return i2cBus::finish();
}
