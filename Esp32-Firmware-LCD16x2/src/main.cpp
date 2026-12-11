/**
 * SmartFind locker kiosk — ESP32 firmware, 16×2 LCD version.
 *
 *   setup()   pins, LCD, lockers (no bolt moves), decide: setup portal or normal mode
 *   loop()    (core 1) keypad, LCD, buzzer, sensors, servos, setup button
 *   network   (core 0) Wi-Fi + server, see NetworkTask.cpp
 *
 * Start reading at Lockers.h (the locker state machine) and Kiosk.h (the keypad screens).
 */

#include <Arduino.h>

#include "Buzzer.h"
#include "Display.h"
#include "I2cBus.h"
#include "Keys.h"
#include "Kiosk.h"
#include "Lockers.h"
#include "Log.h"
#include "NetworkTask.h"
#include "Servos.h"
#include "Settings.h"
#include "SetupPortal.h"
#include "Shared.h"
#include "config.h"

// The setup portal checks the server with HTTPS from the loop task, and a TLS
// handshake needs more than the default 8 KB of stack.
SET_LOOP_TASK_STACK_SIZE(16 * 1024);

static Settings settings;

static uint32_t setupButtonDownSince = 0;

// ─────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────

static bool setupButtonPressed() {
	return digitalRead(SETUP_BUTTON_PIN) == LOW;
}

/** Holding the setup button for 3 s restarts the kiosk into the setup portal. */
static void checkSetupButton() {
	if (!setupButtonPressed()) {
		setupButtonDownSince = 0;
		return;
	}

	if (setupButtonDownSince == 0) {
		setupButtonDownSince = millis();
		return;
	}

	if (millis() - setupButtonDownSince >= SETUP_HOLD_MS) {
		LOG("BOOT", "setup button held — restarting into the setup portal");

		display.showNewScreen("** SETUP MODE **", "Restarting...", "", "");
		buzzer.play(Buzzer::Success);

		Settings::requestPortalOnNextBoot();

		delay(800);
		ESP.restart();
	}
}

// ─────────────────────────────────────────────────────────────
//  Arduino
// ─────────────────────────────────────────────────────────────

void setup() {
	Serial.begin(115200);

	// Before anything else: quiet signal pins, so no servo moves while the kiosk starts.
	servos::begin();

	delay(200);

	Serial.println();
	LOG("BOOT", "SmartFind kiosk firmware %s", FIRMWARE_VERSION);

	pinMode(SETUP_BUTTON_PIN, INPUT_PULLUP);

	buzzer.begin(BUZZER_PIN);

	shared::begin();

	i2cBus::begin();
	i2cBus::logDevices();

	keys::begin();

	display.begin();
	display.show("SmartFind", "Starting...", FIRMWARE_VERSION, "");

	// Every bolt stays where it was before the restart.
	lockers.begin();

	settings = Settings::load();

	// Setup portal: nothing configured, button held at power-on, or asked for by a long press.
	delay(50);
	const bool buttonHeld = setupButtonPressed();
	const bool requested = Settings::takePortalRequest();

	if (!settings.isComplete() || buttonHeld || requested) {
		LOG("BOOT", "opening the setup portal (%s)",
			!settings.isComplete() ? "not configured yet" : buttonHeld ? "setup button held" : "requested");

		shared::status.setLink(Link::NotConfigured);
		setupPortal::run(settings);   // never returns
	}

	buzzer.play(Buzzer::Startup);

	kiosk.begin();
	network::start(settings);

	LOG("BOOT", "running — hardware loop on core %d", xPortGetCoreID());
}

void loop() {
	lockers.update();
	kiosk.update();

	// Servos are what garbles the LCD: repair it as soon as one has stopped.
	if (lockers.takeServoStopped()) {
		display.refreshSoon();
	}

	display.update();
	buzzer.update();

	checkSetupButton();

	// ~200 loops a second is plenty for a keypad and door switches.
	delay(5);
}
