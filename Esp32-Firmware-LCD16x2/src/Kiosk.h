/**
 * The keypad + LCD + buzzer side of the kiosk.
 *
 *   IDLE ──digit──▶ TYPING ──#──▶ CHECKING ──server answer──▶ MESSAGE ──5 s──▶ IDLE
 *                     │  * deletes a digit, 30 s without a key clears the code
 *
 * Keys:  0–9 type the code,  * deletes the last digit,  # sends the 6-digit code,
 *        A shows lines 1–2 of the screen,  B shows lines 3–4.
 *
 * While a locker is open, IDLE shows the step the person is at instead (LockerSteps.h):
 * "Item detected! Close the door", and so on.
 *
 * Every new screen starts at lines 1–2, so a result or a typed digit is never hidden.
 *
 * Also executes staff commands from the server (force_open, servo_test, servo_angles) and
 * acknowledges them.
 * Runs in the hardware loop (core 1); network requests go through the shared queues.
 */

#pragma once

#include <Arduino.h>

#include "config.h"

class Kiosk {
public:
	void begin();
	void update();

private:
	enum class Screen : uint8_t {
		Idle,
		Typing,
		Checking,
		Message,
	};

	Screen screen = Screen::Idle;

	char code[7] = "";
	uint8_t codeLength = 0;
	uint32_t lastKeyAt = 0;

	uint32_t checkingSince = 0;

	// A message screen (result of a code, or a staff command)
	char message[SCREEN_LINES][LCD_COLUMNS + 1] = {};
	uint32_t messageUntil = 0;

	// What draw() showed last, to notice a new screen
	Screen drawnScreen = Screen::Idle;
	bool drawnLocked = false;

	uint32_t lastWarningBeepAt = 0;

	void handleKey(char key);
	void keepMessage();
	void submitCode();
	void handleVerifyResult();
	void handleCommands();
	void handleLockerSteps();

	void showMessage(uint32_t forMs, const char *line0, const char *line1, const char *line2, const char *line3);
	void draw();
	void statusLine(char *out, size_t size);
	void beepForOpenDoors();
};

extern Kiosk kiosk;
