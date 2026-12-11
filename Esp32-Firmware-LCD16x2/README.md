# SmartFind kiosk firmware (ESP32, 16×2 LCD)

Firmware for the SmartFind locker kiosk: a 4×4 keypad, a 16×2 LCD and two lockers (L1 and L2).
It is a separate copy of [`../Esp32-Firmware`](../Esp32-Firmware), which drives a 20×4 LCD and a 3×4 keypad. Neither needs the other.
A fix made in one folder has to be made in the other too.

Every screen has four lines. Keypad **A** shows lines 1–2, keypad **B** shows lines 3–4.

The website also draws L3 and L4, as "under construction": they have no hardware and the firmware ignores them.
Each locker has a door switch, an "item inside" switch and an SG90 servo that slides a bolt.
The kiosk talks to the backend's `/api/v1/device/*` routes (see `lost_and_found/src/modules/devices`).

```
pio run                  build
pio run -t upload        build + flash over USB
pio device monitor       serial log (115200 baud, with timestamps + crash decoder)
```

PlatformIO, Arduino core 2.0.17 (`espressif32@6.12.0`). All library versions are pinned in `platformio.ini`.

---

## Hardware

| Part | Notes |
| --- | --- |
| ESP32 DevKit V1 (30-pin) | |
| LCD 16×2 + I²C backpack | address found automatically (usually 0x27 or 0x3F) |
| 2 × SG90 servo | slide the bolt; wired straight to the ESP32, no servo driver board |
| 2 × door switch (reed or micro switch) | closed door → pin connected to GND |
| 2 × item switch (push button or lever micro switch) | on the locker floor; an item pressing it → pin connected to GND |
| 4×4 membrane keypad | A and B turn the LCD page; C and D are not used |
| active buzzer | |
| push button | setup button |
| **separate 5 V supply (≥ 2 A)** for the servos | never power servos from the ESP32's 5 V pin |

### Pin map

All of it lives in [`include/config.h`](include/config.h). Change it there if you wire differently.

| Signal | GPIO |
| --- | --- |
| I²C SDA / SCL (LCD) | 21 / 22 |
| Keypad rows 1–4 | 32, 33, 25, 26 |
| Keypad columns 1–4 | 27, 14, 13, 18 (column 4 is the A–D keys: **D18**) |
| Door switches L1, L2 | 4, 16 = **D4, RX2** (to GND, internal pull-up) |
| Item switches L1, L2 | 5, 15 = **D5, D15** (to GND, internal pull-up) |
| Buzzer | 19 |
| Setup button | 23 (to GND, internal pull-up) |
| Servo signals L1, L2 | 17, 2 = **TX2, D2** |

**Servos:**

| Servo wire | Goes to |
| --- | --- |
| orange / yellow (signal) | L1 → **TX2**, L2 → **D2** |
| red (+) | **+5 V of the separate supply**, not the ESP32 |
| brown / black (−) | GND of the separate supply, **and** that GND to an ESP32 GND pin |

Without the shared GND the servos twitch or do not move. A 470–1000 µF capacitor across the servo supply's + and − keeps the LCD from showing garbage when a servo starts.
The onboard blue LED is on D2 as well: it flickers when servo L2 moves.

**Recommended:** a 10 kΩ resistor from each signal wire (TX2, D2) to GND. While the ESP32 restarts, its pins are not driven for a moment, and the resistor keeps noise on the wire from reaching the servo.
Give the servos and the ESP32 separate supplies, so that restarting the ESP32 does not switch the servos off and on: many SG90s twitch by themselves when they get power, and no program can prevent that.

**Board labels:** on a 30-pin DevKit, GPIO 16 is printed **RX2**, 17 **TX2**, 36 **VP** and 39 **VN**. The rest are printed `D<number>`.
Still free: **VP, VN, D34, D35** (input-only, without a pull-up). Leave **D12** empty: the ESP32 may not start if something holds it HIGH. Don't use **RX0 / TX0**: they are the USB serial port, and anything on them breaks uploading and the serial log.

**Item switches:** one leg to the pin, the other to GND. Not pressed = HIGH = empty; pressed = LOW = item inside.

```
 L1                 L2

 D5 ────┐           D15 ───┐
        │ switch           │ switch
 GND ───┘           GND ───┘

 (the pull-ups are inside the ESP32: no resistors needed)
```

The item has to be heavy enough to press the switch. Use a soft lever micro switch, ideally under a loose floor plate that covers the whole locker, so a light item (a key, a card) works wherever it is put.

---

## First start: the setup portal

The kiosk opens its setup portal by itself when nothing is configured yet. It also opens when:

- the setup button is **held while powering on**, or
- the setup button is **held for 3 seconds** while the kiosk is running (it restarts into setup).

Then:

1. In the admin panel go to **Lockers → Devices**, create the device (e.g. `KIOSK-01`) with 2 lockers, and copy the **secret** (`sfd_…`). It is shown only once; "Rotate secret" makes a new one.
2. The LCD shows:
   ```
   ** SETUP MODE **        (keypad A)
   SmartFind-Setup

   Pass: 12345678          (keypad B)
   Open 192.168.4.1
   ```
   The password is always `12345678`. Change it with `SETUP_AP_PASSWORD` in `include/config.h` (at least 8 characters).
3. Join that Wi-Fi with a phone or laptop. The page usually opens by itself; otherwise open http://192.168.4.1.
4. Fill in the form:
   - **Wi-Fi network** (the "Scan" button lists what the kiosk can see; only 2.4 GHz works)
   - **Wi-Fi password**
   - **Server URL**, ending with `/api/v1`, e.g. `https://smartfind-api.onrender.com/api/v1`
   - **Device ID** and **device secret**
   
   Password and secret fields are never shown again. Leave them empty to keep the saved ones.
5. **Save & check connection.** The kiosk joins the Wi-Fi, sets its clock, and calls `POST /device/hello`. The page then shows the device name and its lockers, or what went wrong.
   - While it joins your router, the setup Wi-Fi may drop for a moment (the ESP32 has one radio and moves to the router's channel). Reconnect to `SmartFind-Setup` and reload the page: the last result is still shown. The LCD's first line also says `OK: now restart` or `Check FAILED`.
6. **Servo test:** the Lockers table has Open / Lock buttons for each bolt and shows the door and item switches live. Use them to check the angles (see *Calibration*).
7. **Restart kiosk.** It starts normally.

### "Allow insecure connection"

For testing with the backend on a laptop (`http://192.168.1.20:4000/api/v1`) tick **Allow insecure connection**. Plain `http://` is refused without it.
It also turns off the HTTPS certificate check. **Never use it on the real kiosk:** anyone on the network could then pretend to be the server and open lockers.

---

## Using the kiosk

```
   SmartFind            (keypad A)
Enter your code

6 digits, then #        (keypad B)
Online
```

- **A** shows lines 1–2, **B** shows lines 3–4. Every new screen, and every typed digit, goes back to lines 1–2.
- Pressing A or B during a message keeps it on the LCD for 5 more seconds.

- **0–9** type the code, **\*** deletes the last digit, **#** sends it.
- Typed digits are cleared after 30 s without a key.
- After a correct code the LCD guides the person step by step, and the website shows the same steps at the same time:

  | Step | Found item (deposit) | Lost item (collect) |
  | --- | --- | --- |
  | code accepted | `Locker L1 open` / `Put item inside,` | `Locker L1 open` / `Take your item,` |
  | door open | `Put item inside` / `Locker L1` | `Take your item` / `Locker L1` |
  | item put in / taken out | `Item detected!` / `Close the door` | `Item taken!` / `Close the door` |
  | door open for 45 s | `Close door fully` / `Open: L1` | the same |
  | door closed | `Door closed` / `Checking item...` | the same |
  | confirmed by the server | `Item stored!` / `Locker L1 locked` | `Item collected!` / `Thank you!` |
  | not confirmed | `No item found!` / `Get a new code` | `Item still there` / `Get a new code` |

  The confirmation is the **server's** decision, never only the switches. If the server does not answer within 15 s: `Door closed` / `No server answer`.
- A wrong code shows the tries left. Too many wrong codes lock the keypad, with a countdown (the server decides how long).
- The status (press **B**, bottom line) shows `Online`, open doors (`Open: A2`), or a problem (`! No Wi-Fi`, `! Server offline`, `! Not allowed`).
- A door left open beeps every 5 s after 45 s. After 60 s the server marks it `open_unresolved` for staff.

---

## How it works

```
 core 1 (Arduino loop)                         core 0 (network task)
 ─────────────────────                         ─────────────────────
 Kiosk   keypad, LCD screens ── code ────────▶ POST /device/otp/verify
                             ◀── answer ─────
 Lockers sensors, servos,    ── events ──────▶ POST /device/events     (batched, re-sent until acked)
         state machines      ◀── force_open ── GET  /device/poll       (every 1 s)
                             ── ack ─────────▶ POST /device/commands/:id/ack
                                               POST /device/heartbeat  (every 30 s)
```

The two halves only talk through FreeRTOS queues ([`src/Shared.h`](src/Shared.h)). A slow or dead server never freezes the keypad, and never leaves a door unlocked.

### One locker

```
 LOCKED ──unlock──▶ UNLOCKED ──door opens──▶ OPEN ──door closes──▶ CLOSING ──0.8 s──▶ bolt locks
   ▲                   │ 20 s, door never opened                                        │
   │                   └───────────────────────────────▶ bolt locks ───────────────────┤
   └──── door_closed_settled { itemPresent } ◀── SETTLING (closed 1 s, item unchanged) ◀┘
```

The firmware does **not** decide whether a deposit worked. It reports whether the item switch is pressed once the door has been closed for 1 s and the switch has not changed in that time.
The 1 s counts from the moment the door closed, so it overlaps the 0.8 s before the bolt moves: the website shows "Item stored" about 1–1.5 s after the door shuts.
The server decides: item present after a deposit → stored. Empty after a collection → collected. Anything else → the session fails and staff are told.

**Restart / power cut:** no bolt moves. The kiosk remembers in flash whether each bolt was locked or unlocked, and goes on from there:

| Before the restart | After the restart |
| --- | --- |
| locked | stays locked, whatever the door switch says |
| unlocked | stays unlocked, with no 20 s timer. Staff get a notice on the website. It locks when its door is opened and closed, or 20 s after a new code or **Force open**. A locker in maintenance or without an item can also be locked with **Servo setup → Off** |

Commands that were sent before the restart are refused instead of carried out late.
A `boot` event with all sensor readings lets the server close any session that was open.

**What moves a bolt:** a code the server accepted, a staff command from the website, and the buttons in the setup portal. An opening also includes locking again: when the door is closed, or after 20 s if it was never opened (60 s for a servo test). Nothing else does.

Events are numbered per boot (`bootId` + `seq`). The server ignores repeats, so re-sending after a timeout is safe.
Up to 48 events wait in RAM while the server is unreachable. If more pile up, the oldest are dropped.

### Files

| File | What |
| --- | --- |
| `include/config.h` | pins, servo angles, timings, sensor polarity |
| `include/root_ca.h` | trusted root certificates (generated) |
| `src/main.cpp` | start-up, setup button |
| `src/Lockers.*` | sensors, debouncing, servos, the per-locker state machine |
| `src/LockerSteps.*` | the step-by-step messages while a locker is open |
| `src/Kiosk.*` | LCD screens, typed codes, buzzer, staff commands |
| `src/I2cBus.*` | the LCD's bus; frees it when it is blocked |
| `src/Servos.*` | servo signals, straight from ESP32 pins |
| `src/ServoAngles.*` | servo angles of each locker, saved in flash / NVS |
| `src/BoltMemory.*` | whether each bolt is locked or unlocked, saved in flash / NVS |
| `src/Keys.*` | 4×4 keypad, A / B page keys |
| `src/NetworkTask.*` | Wi-Fi, NTP, all server requests |
| `src/ApiClient.*` | HTTPS + JSON + device headers |
| `src/SetupPortal.*` | access point, web page, servo test |
| `src/Settings.*` | saved settings (flash / NVS) |
| `src/Shared.*` | queues and shared status between the two cores |
| `src/Display.*`, `src/Buzzer.*` | LCD driver (two pages of two lines, redraws changed lines, repairs a garbled screen every 5 s), non-blocking beeps |

---

## Calibration

All in `include/config.h`, then `pio run -t upload`:

- **Bolt angles:** set them on the website under **Admin → Servo setup**, per locker. The ESP32 saves them in flash, so they survive power cuts and firmware uploads. `SERVO_LOCKED_ANGLE` (10°) and `SERVO_UNLOCKED_ANGLE` (110°) are only used until angles are saved there. The same page has a servo test (on / off); it ends by itself after 60 s. The bolt must clear the door fully when open and be fully engaged when locked, without the servo straining (buzzing) at either end.
- **Servo range:** `SERVO_MIN_US` / `SERVO_MAX_US` (500–2400 µs). Some SG90 clones want 1000–2000.
- **Servo buzzing / warm:** `SERVO_RELEASE_AFTER_MOVE = true` switches the signal off 600 ms after each move. The bolt stays put by friction. Set it to `false` if your bolt slides back by itself.
- **Door switch wired the other way** (open door = GND): `DOOR_CLOSED_LEVEL = HIGH`.
- **Item switch reads backwards** (normally-closed switch): `ITEM_PRESENT_LEVEL = HIGH`.
- **More or fewer lockers:** `LOCKER_COUNT` plus the pin arrays. The slots must match the working lockers of the device on the server (L3 and L4 of KIOSK-01 are `under_construction` there; migration `002` shows how to put one in service). An item switch on GPIO 34–39 needs an external 10 kΩ pull-up to 3.3 V.

The open-door warning (45 s), the unresolved limit (60 s), the settle time (1 s) and the poll / heartbeat intervals come from the server's `/device/hello` answer. The values in `config.h` are only used before that.

---

## HTTPS certificates

The kiosk checks the server's certificate against the root CAs in `include/root_ca.h`:
ISRG Root X1/X2 (Let's Encrypt), GTS Root R1–R4 (Google Trust Services) and DigiCert Global Root G2.
Those are the roots behind most hosting services (Render, for example, uses Let's Encrypt or Google Trust Services certificates).

Hosting somewhere that uses a different root? Add its name to `ROOTS` in `tools/make_root_ca.mjs` and run:

```
node tools/make_root_ca.mjs
```

That regenerates the header from Node's built-in Mozilla root store. Then rebuild.
You can see a site's root in the browser: padlock → certificate → the top of the chain.

The clock is set by NTP before the first HTTPS request, because certificate dates cannot be checked without it.
The network must allow NTP (UDP 123) to `pool.ntp.org`, `time.google.com` or `time.cloudflare.com`.

---

## Troubleshooting (serial monitor)

| Log | Meaning |
| --- | --- |
| `LCD  no LCD found` | SDA/SCL swapped, or no 5 V on the backpack |
| `LCD  the LCD at 0x27 stopped answering` | loose SDA/SCL/GND/5 V wire, or the servos pull the supply down; the kiosk reconnects by itself |
| LCD is lit but empty, or shows solid blocks | contrast: turn the blue potentiometer on the backpack |
| servos twitch or do not move | servo supply GND not connected to the ESP32 GND, or signal wire on the wrong pin (L1 = TX2, L2 = D2) |
| the kiosk restarts when a bolt moves | the servos take their power from the ESP32: give them their own 5 V supply (≥ 2 A) |
| `I2C  found 0x27: LCD` | the LCD was found at start-up |
| `I2C  bus was blocked` | a chip held SDA or SCL down; `STILL BLOCKED` = short circuit, or a missing GND wire |
| `NET  hello failed: not authorized (INVALID_DEVICE_CREDENTIALS…)` | wrong secret: rotate it in the admin panel, re-enter it in the portal |
| `NET  hello failed: not authorized (DEVICE_NOT_REGISTERED…)` | device ID not created on this server |
| `NET  hello failed: network error (connection refused)` | wrong URL / port, or the server is asleep (Render free tier: the first request can take ~50 s) |
| `NET  NTP did not answer` | the network blocks NTP: HTTPS cannot work until it does |
| `EVENT  #12 door_open_too_long (slot 2)` | a door was left open for over 60 s |

The firmware never prints typed codes, the Wi-Fi password or the device secret.
