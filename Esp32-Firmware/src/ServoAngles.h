/**
 * The two servo angles of one locker, kept in flash (ESP32 Preferences / NVS).
 *
 *     ServoAngles angles = ServoAngles::load(1);   // saved ones, or the defaults of config.h
 *     angles.locked = 15;
 *     angles.save(1);
 *
 * They survive a power cut and a firmware upload (not a full flash erase).
 */

#pragma once

#include <Arduino.h>

#include "config.h"

struct ServoAngles {
	uint8_t locked = SERVO_LOCKED_ANGLE;
	uint8_t unlocked = SERVO_UNLOCKED_ANGLE;

	static ServoAngles load(uint8_t slot);

	/** Returns false when the flash could not be written. */
	bool save(uint8_t slot) const;

	/** 0–180 each, and far enough apart to move the bolt. */
	static bool valid(int locked, int unlocked);
};
