#include "Servos.h"

#include "Log.h"
#include "config.h"

namespace servos {

	// A servo expects one pulse every 20 ms.
	static const uint32_t FREQUENCY_HZ = 50;
	static const uint32_t PERIOD_US = 20000;

	// 16 bits: the 20 ms are divided into 65536 steps of 0.3 µs.
	static const uint8_t RESOLUTION_BITS = 16;

	/** Every servo has its own LEDC channel: 0, 1, … */
	static uint8_t channelOf(uint8_t slot) {
		return slot - 1;
	}

	void begin() {
		for (uint8_t slot = 1; slot <= LOCKER_COUNT; slot++) {
			const uint8_t pin = SERVO_PINS[slot - 1];

			// LOW, without a single pulse, until the first move: a servo that gets no pulses
			// stays where it is.
			digitalWrite(pin, LOW);
			pinMode(pin, OUTPUT);

			const bool ready = ledcSetup(channelOf(slot), FREQUENCY_HZ, RESOLUTION_BITS) > 0;

			ledcWrite(channelOf(slot), 0);
			ledcAttachPin(pin, channelOf(slot));

			LOG("SERVO", "slot %u: GPIO %u %s", slot, pin, ready ? "ready" : "could NOT be set up");
		}
	}

	void move(uint8_t slot, uint8_t angle) {
		const uint32_t pulseUs = SERVO_MIN_US + (static_cast<uint32_t>(SERVO_MAX_US - SERVO_MIN_US) * angle) / 180;

		ledcWrite(channelOf(slot), (pulseUs << RESOLUTION_BITS) / PERIOD_US);
	}

	void release(uint8_t slot) {
		ledcWrite(channelOf(slot), 0);
	}
}
