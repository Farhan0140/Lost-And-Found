#include "I2cBus.h"

#include <Wire.h>

#include "Log.h"
#include "config.h"

namespace i2cBus {

	// What Wire.endTransmission() returns when a chip simply did not answer.
	static const uint8_t ERROR_NO_ANSWER = 2;

	// Freeing a blocked bus takes a moment; with a real short circuit it never helps.
	static const uint32_t RECOVER_EVERY_MS = 500;

	static bool busWorking = true;
	static uint32_t lastRecoverAt = 0;

	/** When nobody is talking, both wires are HIGH. */
	static bool linesFree() {
		return digitalRead(I2C_SDA_PIN) == HIGH && digitalRead(I2C_SCL_PIN) == HIGH;
	}

	/**
	 * A chip that holds SDA down is waiting for the rest of a byte: up to nine clock pulses
	 * let it finish, and a STOP ends the conversation.
	 */
	static void freeLines() {
		pinMode(I2C_SDA_PIN, INPUT_PULLUP);
		digitalWrite(I2C_SCL_PIN, HIGH);
		pinMode(I2C_SCL_PIN, OUTPUT_OPEN_DRAIN | PULLUP);
		delayMicroseconds(10);

		for (uint8_t pulse = 0; pulse < 9 && digitalRead(I2C_SDA_PIN) == LOW; pulse++) {
			digitalWrite(I2C_SCL_PIN, LOW);
			delayMicroseconds(10);
			digitalWrite(I2C_SCL_PIN, HIGH);
			delayMicroseconds(10);
		}

		// STOP: SDA rises while SCL is HIGH.
		digitalWrite(I2C_SCL_PIN, LOW);
		delayMicroseconds(10);
		digitalWrite(I2C_SDA_PIN, LOW);
		pinMode(I2C_SDA_PIN, OUTPUT_OPEN_DRAIN | PULLUP);
		delayMicroseconds(10);
		digitalWrite(I2C_SCL_PIN, HIGH);
		delayMicroseconds(10);
		digitalWrite(I2C_SDA_PIN, HIGH);
		delayMicroseconds(10);
	}

	static void start() {
		// Also when the ESP32 was restarted in the middle of a message: the chips were not.
		freeLines();

		Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN, 100000);
	}

	static void recover() {
		const uint32_t now = millis();

		if (lastRecoverAt != 0 && now - lastRecoverAt < RECOVER_EVERY_MS) {
			return;
		}

		lastRecoverAt = now;

		const bool sdaLow = digitalRead(I2C_SDA_PIN) == LOW;
		const bool sclLow = digitalRead(I2C_SCL_PIN) == LOW;

		Wire.end();
		start();

		LOG("I2C", "bus was blocked (SDA %s, SCL %s) — %s",
			sdaLow ? "LOW" : "ok",
			sclLow ? "LOW" : "ok",
			linesFree() ? "freed" : "STILL BLOCKED: check for a short circuit or a missing GND wire");
	}

	void begin() {
		start();
	}

	bool finish() {
		const uint8_t error = Wire.endTransmission();

		if (error == 0) {
			busWorking = true;
			return true;
		}

		// "No answer" is normal for a missing chip. Anything else (a timeout: a wire is held
		// LOW) means the bus is blocked.
		busWorking = error == ERROR_NO_ANSWER;

		if (!busWorking) {
			recover();
		}

		return false;
	}

	bool present(uint8_t address) {
		Wire.beginTransmission(address);

		return finish();
	}

	bool working() {
		return busWorking;
	}

	static bool canBeLcd(uint8_t address) {
		return (address >= 0x20 && address <= 0x27) || (address >= 0x38 && address <= 0x3F);
	}

	void logDevices() {
		uint8_t found = 0;

		for (uint8_t address = 0x08; address <= 0x77; address++) {
			if (present(address)) {
				LOG("I2C", "found 0x%02X%s", address, canBeLcd(address) ? ": LCD" : "");
				found++;
			} else if (!busWorking) {
				LOG("I2C", "the bus is blocked — cannot look for chips");
				return;
			}
		}

		if (found == 0) {
			LOG("I2C", "no chip answers: check SDA (D%u), SCL (D%u), GND and power", I2C_SDA_PIN, I2C_SCL_PIN);
		}
	}
}
