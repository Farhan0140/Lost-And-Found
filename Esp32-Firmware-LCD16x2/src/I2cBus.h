/**
 * The I²C bus of the LCD (two wires: SDA + SCL).
 *
 *     i2cBus::begin();
 *
 *     Wire.beginTransmission(address);
 *     Wire.write(value);
 *
 *     if (!i2cBus::finish()) { … not received … }
 *
 * Always end a transmission with finish() instead of Wire.endTransmission(). One electrical
 * glitch (a servo starting) can leave the LCD waiting in the middle of a byte, holding SDA
 * down. That blocks the bus until the power is switched off. finish() notices, and frees it.
 *
 * Only the hardware loop (core 1) uses the bus.
 */

#pragma once

#include <Arduino.h>

namespace i2cBus {
	void begin();

	/** Sends what was written since Wire.beginTransmission(). Returns false if it was not received. */
	bool finish();

	/** Is there a chip with this address? */
	bool present(uint8_t address);

	/** False while the bus itself is blocked (so there is no point in trying other addresses). */
	bool working();

	/** Logs every chip found: the first thing to look at when the LCD is dead. */
	void logDevices();
}
