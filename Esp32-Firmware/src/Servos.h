/**
 * The bolt servos, each wired straight to an ESP32 pin (SERVO_PINS in config.h).
 *
 *     servos::begin();
 *     servos::move(1, 110);     // locker 1 → 110°
 *     servos::release(1);       // no signal: the servo rests where it is
 *
 * The pulses are made by the ESP32's LEDC (PWM) hardware, so nothing the firmware does can
 * disturb them.
 */

#pragma once

#include <Arduino.h>

namespace servos {
	/**
	 * Holds the signal pins LOW. Call it first thing at start-up: a pin nobody drives picks up
	 * noise, which a servo may take for a command. No servo moves.
	 */
	void begin();

	void move(uint8_t slot, uint8_t angle);

	void release(uint8_t slot);
}
