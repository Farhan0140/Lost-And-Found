#include "Keys.h"

#include <Keypad.h>

#include "Display.h"
#include "config.h"

namespace keys {

	static const uint8_t ROWS = 4;
	static const uint8_t COLUMNS = 4;

	static char KEYS[ROWS][COLUMNS] = {
		{'1', '2', '3', 'A'},
		{'4', '5', '6', 'B'},
		{'7', '8', '9', 'C'},
		{'*', '0', '#', 'D'},
	};

	// The Keypad library wants non-const byte arrays.
	static byte rowPins[ROWS] = {
		KEYPAD_ROW_PINS[0],
		KEYPAD_ROW_PINS[1],
		KEYPAD_ROW_PINS[2],
		KEYPAD_ROW_PINS[3],
	};

	static byte columnPins[COLUMNS] = {
		KEYPAD_COLUMN_PINS[0],
		KEYPAD_COLUMN_PINS[1],
		KEYPAD_COLUMN_PINS[2],
		KEYPAD_COLUMN_PINS[3],
	};

	static Keypad keypad(makeKeymap(KEYS), rowPins, columnPins, ROWS, COLUMNS);

	void begin() {
		keypad.setDebounceTime(20);
	}

	char read() {
		return keypad.getKey();
	}

	bool turnPage(char key) {
		if (key == 'A') {
			display.showPage(0);
			return true;
		}

		if (key == 'B') {
			display.showPage(1);
			return true;
		}

		return false;
	}
}
