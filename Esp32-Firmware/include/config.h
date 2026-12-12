/**
 * Everything you might need to change for YOUR hardware is in this file:
 * pins, servo angles, timings, sensor polarity.
 *
 * Pin map (approved in REVIEW_ANSWERS.md):
 *
 *   I²C SDA / SCL (LCD) ............. 21 / 22
 *   Keypad rows ..................... 32, 33, 25, 26
 *   Keypad columns .................. 27, 14, 13        (3×4 keypad, no A–D column)
 *   Door switches L1, L2 ............ 4, 16             (switch to GND, internal pull-up)
 *   Item switches L1, L2 ............ 5, 15             (switch to GND, internal pull-up)
 *
 * Board labels on a 30-pin DevKit:  GPIO 16 = RX2,  17 = TX2,  36 = VP,  39 = VN,  others = D<number>.
 * Still free: D18, VP, VN, D34, D35 (VP, VN, D34, D35 are inputs only). Avoid RX0 / TX0 (GPIO 3 / 1): they are the USB serial port (upload + log).
 *   Buzzer (active) ................. 19
 *   Setup button .................... 23                (to GND, internal pull-up)
 *   Servo signals L1, L2 ............ 17, 2             (TX2, D2)
 */

#pragma once

#include <Arduino.h>

#ifndef FIRMWARE_VERSION
#define FIRMWARE_VERSION "dev"
#endif

// ─────────────────────────────────────────────────────────────
//  Lockers
// ─────────────────────────────────────────────────────────────

// Only lockers 1 and 2 are built. The website draws lockers 3 and 4 as "under construction".
constexpr uint8_t LOCKER_COUNT = 2;

// Slot numbers (1-based) must match the lockers created for this device on the server.
constexpr uint8_t DOOR_PINS[LOCKER_COUNT] = {4, 16};   // D4, RX2

// Item switch on the locker floor: the item's weight presses it.
// Both use the ESP32's internal pull-up. GPIO 34–39 have none: a switch moved there needs a
// 10 kΩ resistor to 3.3 V, or it reads random values.
constexpr uint8_t ITEM_PINS[LOCKER_COUNT] = {5, 15};   // D5, D15

// Servo signal (orange wire). Must be pins that can be outputs. Not D12: the ESP32 may not
// start if something holds it HIGH. D2 is also the onboard LED: it flickers when L2 moves.
constexpr uint8_t SERVO_PINS[LOCKER_COUNT] = {17, 2};   // TX2, D2

// Door switch: pressed (connected to GND → LOW) when the door is CLOSED.
constexpr int DOOR_CLOSED_LEVEL = LOW;

// Item switch: pressed (connected to GND → LOW) when an item lies on it.
constexpr int ITEM_PRESENT_LEVEL = LOW;

// ─────────────────────────────────────────────────────────────
//  Servos (SG90, wired straight to the ESP32)
// ─────────────────────────────────────────────────────────────

constexpr uint16_t SERVO_MIN_US = 500;   // pulse for 0°
constexpr uint16_t SERVO_MAX_US = 2400;  // pulse for 180°

// Angles of the sliding bolt, until other ones are saved from the website
// (Admin → Servo setup). Saved angles live in flash, see ServoAngles.h.
constexpr uint8_t SERVO_LOCKED_ANGLE = 10;
constexpr uint8_t SERVO_UNLOCKED_ANGLE = 110;

// The two angles must be at least this far apart, or the bolt would hardly move.
constexpr uint8_t SERVO_MIN_TRAVEL = 10;

// A servo test started on the website ends by itself after this long: a bolt that the test
// unlocked is locked again, so a forgotten test never leaves a locker unlocked.
constexpr uint32_t SERVO_TEST_MS = 60000;

// How long the servo needs to reach its position before its signal is switched off.
// Switching off stops SG90 buzzing / heating; the bolt stays where it is.
constexpr uint32_t SERVO_MOVE_MS = 600;
constexpr bool SERVO_RELEASE_AFTER_MOVE = true;

// ─────────────────────────────────────────────────────────────
//  Other pins
// ─────────────────────────────────────────────────────────────

constexpr uint8_t I2C_SDA_PIN = 21;
constexpr uint8_t I2C_SCL_PIN = 22;

constexpr uint8_t KEYPAD_ROW_PINS[4] = {32, 33, 25, 26};
constexpr uint8_t KEYPAD_COLUMN_PINS[3] = {27, 14, 13};

constexpr uint8_t BUZZER_PIN = 19;
constexpr uint8_t SETUP_BUTTON_PIN = 23;

// LCD 20×4 with I²C backpack: the address is found automatically (usually 0x27 or 0x3F).
constexpr uint8_t LCD_COLUMNS = 20;
constexpr uint8_t LCD_ROWS = 4;

// Every screen has four lines, all on the LCD at once. The texts are the same as in the
// 16×2 firmware (at most 16 characters), so the website's LCD lines match both kiosks.
constexpr uint8_t SCREEN_LINES = LCD_ROWS;

// The LCD is re-synchronised and redrawn this often, so a screen garbled by electrical noise
// (servos!) repairs itself. Not visible while everything is fine.
constexpr uint32_t LCD_REFRESH_MS = 5000;

// How often to look for an LCD that does not answer.
constexpr uint32_t LCD_RETRY_MS = 2000;

// ─────────────────────────────────────────────────────────────
//  Timings
// ─────────────────────────────────────────────────────────────

// Unlocked but the door was never opened → lock again after this long.
constexpr uint32_t UNLOCK_WINDOW_MS = 20000;

// Door must stay closed this long before the bolt slides back (avoids locking on a bounce).
constexpr uint32_t CLOSE_BEFORE_LOCK_MS = 800;

// Debounce. The item switch gets longer: an item can wobble while it is put down.
constexpr uint32_t DOOR_DEBOUNCE_MS = 60;
constexpr uint32_t ITEM_DEBOUNCE_MS = 300;

// Defaults; the server's /device/hello answer replaces them.
constexpr uint32_t DEFAULT_POLL_INTERVAL_MS = 1000;
constexpr uint32_t DEFAULT_HEARTBEAT_INTERVAL_MS = 30000;
constexpr uint32_t DEFAULT_DOOR_WARNING_MS = 45000;
constexpr uint32_t DEFAULT_DOOR_UNRESOLVED_MS = 60000;
constexpr uint32_t DEFAULT_SETTLE_MS = 1000;

// Keypad: typed digits are cleared after this much inactivity.
constexpr uint32_t KEYPAD_IDLE_CLEAR_MS = 30000;

// How long a result ("Wrong code", "Locker L2 is open") stays on the LCD.
constexpr uint32_t MESSAGE_SHOW_MS = 5000;

// Hold the setup button this long (while running) to open the setup portal.
// Holding it while powering on opens the portal straight away.
constexpr uint32_t SETUP_HOLD_MS = 3000;

// Network
constexpr uint32_t HTTP_TIMEOUT_MS = 8000;
constexpr uint32_t WIFI_RETRY_MS = 10000;
constexpr uint32_t OFFLINE_AFTER_FAILURES = 3;   // failed polls in a row → "Server offline"

// Events waiting to be sent (kept in RAM; a reboot sends a fresh "boot" snapshot instead).
constexpr uint8_t EVENT_QUEUE_SIZE = 48;
constexpr uint8_t EVENTS_PER_REQUEST = 12;

// Setup portal
constexpr const char *SETUP_AP_NAME = "SmartFind-Setup";

// Password of the setup Wi-Fi (WPA2 needs at least 8 characters).
constexpr const char *SETUP_AP_PASSWORD = "12345678";
