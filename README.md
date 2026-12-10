<div align="center">

# 🔎 SmartFind

**Lost it on campus? Find it here.**

A campus lost-and-found system with AI-assisted item descriptions, fair matching between finders and owners, and **OTP-protected smart lockers** — with a Node.js REST API, a React web app, and ESP32 locker kiosk firmware.

[![CI](https://github.com/Farhan0140/Lost-And-Found/actions/workflows/ci.yml/badge.svg)](https://github.com/Farhan0140/Lost-And-Found/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=flat&logo=nodedotjs&logoColor=white)](lost_and_found)
[![Express](https://img.shields.io/badge/Express-5-000000?style=flat&logo=express&logoColor=white)](lost_and_found)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react&logoColor=black)](lost_and_found_client)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon%20%2B%20pgvector-4169E1?style=flat&logo=postgresql&logoColor=white)](#%EF%B8%8F-database)
[![Gemini](https://img.shields.io/badge/AI-Google%20Gemini-8E75B2?style=flat&logo=googlegemini&logoColor=white)](#reporting-an-item)
[![ESP32](https://img.shields.io/badge/ESP32-PlatformIO-E7352C?style=flat&logo=espressif&logoColor=white)](Esp32-Firmware)

Final-year capstone project · **Team TwoByFour** · Department of CSE, UITS

</div>

---

## Contents

- [Live demo](#-live-demo)
- [Overview](#-overview)
- [How it works](#-how-it-works)
- [Features](#-features)
- [Architecture](#%EF%B8%8F-architecture)
- [Tech stack](#-tech-stack)
- [Monorepo structure](#-monorepo-structure)
- [API reference](#-api-reference)
- [Database](#%EF%B8%8F-database)
- [Getting started](#-getting-started)
- [Tests & CI](#-tests--ci)
- [Deployment](#-deployment)
- [Privacy & security](#-privacy--security)
- [Known limitations](#%EF%B8%8F-known-limitations)
- [License](#-license)

## 🔗 Live Demo

| | Link |
|---|---|
| 🌐 Website | [https://lost-and-found-bay.vercel.app](https://lost-and-found-bay.vercel.app) — the live locker view works without an account |
| 📑 API / Swagger Docs | [https://lost-and-found-72ls.onrender.com/api/docs](https://lost-and-found-72ls.onrender.com/api/docs) |
| 🩺 Health check | [https://lost-and-found-72ls.onrender.com/api/v1/health](https://lost-and-found-72ls.onrender.com/api/v1/health) |

> The API runs on Render's free plan: after a quiet period the first request can take ~30–60 s while it wakes up. While a kiosk is online it polls every second, which keeps the service awake.

## 📖 Overview

Lost items on a campus usually end up in a drawer at some office, and finding the owner depends on luck. SmartFind replaces that drawer:

1. A **finder** photographs the item. AI reads the photos and fills in a structured description, then asks a few follow-up questions.
2. The finder gets a **6-digit deposit code**, types it on the locker kiosk, and puts the item in the locker that opens.
3. An **owner** describes what they lost the same way. SmartFind scores every found item against it.
4. A confident match is released to the owner automatically; anything uncertain goes to an **admin review queue**.
5. The owner gets a **5-minute collection code**, opens the locker, and takes the item. Door and IR sensors confirm every deposit and every collection.

| Part | Folder | What it is |
|---|---|---|
| **API** | [`lost_and_found`](lost_and_found) | Node.js + Express 5 service: accounts, reports, AI jobs, matching, OTPs, lockers, admin, kiosk API, live updates. PostgreSQL + pgvector. |
| **Web app** | [`lost_and_found_client`](lost_and_found_client) | React 19 + Vite site for students (report wizard, matches, codes, notifications) and admins (review queue, lockers, devices, university DB, audit log), with a live 3D locker view. |
| **Kiosk firmware** | [`Esp32-Firmware`](Esp32-Firmware) | PlatformIO firmware for the locker kiosk: 3×4 keypad, 20×4 LCD, 2 servo-bolted lockers with door switches and IR sensors, Wi-Fi setup portal. |

## 🔄 How it works

```mermaid
sequenceDiagram
    autonumber
    actor Finder
    actor Owner
    participant Web as Web app
    participant API
    participant AI as Gemini
    participant Kiosk as Locker kiosk (ESP32)

    Finder->>Web: photos + answers
    Web->>API: draft → extract → follow-ups → submit
    API->>AI: read photos, write follow-up questions
    API-->>Web: deposit code (30 min)
    Finder->>Kiosk: types the code
    Kiosk->>API: POST /device/otp/verify
    API-->>Kiosk: open locker L2
    Kiosk->>API: door_closed_settled { itemPresent: true }
    Note over API: item STORED → matching starts

    Owner->>Web: describes the lost item
    API->>API: score against stored items
    API-->>Owner: notification "We may have found your item!"
    Owner->>Web: request collection code (5 min)
    Owner->>Kiosk: types the code → takes the item
    Kiosk->>API: door_closed_settled { itemPresent: false }
    Note over API: item COLLECTED → match closed
```

An item is **never** marked stored or collected on a code alone: the kiosk reports what its IR sensor sees once the door has been closed for 1 s, and the server decides from that.

## ✨ Features

### Reporting an item

- 🎓 **University-verified accounts** — register with your student ID and national ID, checked against the (dummy) university database
- 📸 **AI-assisted descriptions** — 2–5 photos → Gemini picks the category and pre-fills the answers; you check and correct them
- 🧾 **Frozen question sets** — 20 categories, each with a fixed set of questions, so a finder's and an owner's answers are always comparable
- ❓ **AI follow-up questions** — 3–4 extra questions written for this exact item (once per report), with answer options drawn from fixed value lists
- 💾 **Server-side drafts with autosave** — continue on another device; edits from two tabs are caught (`409 VERSION_CONFLICT`). Drafts expire after 7 days, with a warning on day 6
- 🛟 **Works through AI outages** — if Gemini is unavailable, the report waits ("Waiting for AI") and finishes by itself later; there is also a manual path

### Matching

- ⚖️ **Explainable scoring** — category answers, follow-ups, date plausibility, location (same zone > same department > elsewhere) and text embeddings (pgvector)
- 🛡️ **Release rule** — a high score alone is not enough: conflicting follow-up answers veto an automatic release and send the match to review
- 🧑‍⚖️ **Admin review queue** — approve or reject with a written reason; every decision is audited
- 📊 **Offline evaluation** — `npm run evaluate` reports precision / recall / F1 on 40 frozen test pairs (auto-release precision 1.000 on both the tuning and the held-out set)

### Smart lockers

- 🔢 **OTP-gated** — deposit codes last 30 min (5 per item), collection codes 5 min (5 per match); a match is held for 72 h
- 🚪 **Sensor-confirmed custody** — door switch + IR "item inside" sensor per locker; the result is reported only after the door has been closed for 1 s with a stable reading
- 🚨 **Corner cases handled** — door left open (beep after 45 s, flagged after 60 s), empty deposits, items left behind at collection, power cuts mid-session, wrong-code lockout (5 wrong codes → keypad locked for 5 min)
- 🛠️ **Admin controls** — force-open, confirm emptied, clear "door left open", maintenance mode, device secrets, live device events
- 📶 **Kiosk setup portal** — the ESP32 opens its own Wi-Fi (`SmartFind-Setup`) to enter Wi-Fi, server URL and device secret from a phone, with a live servo and sensor test

### Live updates

- ⚡ **Changes appear within about a second** — the server pushes "what changed" over Server-Sent Events (`GET /api/v1/live`) and every open page refetches only what it shows
- 🔒 Messages carry topic names only, never data; anonymous visitors only hear about the public locker grid
- 🔁 Reconnects on its own (with token refresh); polling stays as a slow safety net

### Web app

- 🧭 Report wizard, "my reports" (drafts / active / closed), match page, deposit & collection code screens, notification bell
- 🧊 **Live 3D locker cabinet** (react-three-fiber) on the public lockers page
- 👩‍💼 **Admin dashboard** — overview, review queue, reports & overflow, lockers & devices, university DB (CRUD), users (roles, disable, password reset), campus zones, question sets (draft, AI draft, activate), audit log
- 🌗 Light / dark theme, respects "reduce motion"

### Accounts & audit

- 🔐 JWT access tokens + **rotating, single-use refresh tokens** (reuse is detected and ends the session family)
- 🚦 Login rate limiting; role-based access (`student` / `admin`)
- ⛓️ **Append-only, hash-chained audit log** — every admin decision and custody event; `npm run verify-audit` re-checks the whole chain

## 🏗️ Architecture

```mermaid
flowchart LR
    subgraph Browser
        Web["Web app<br/>React 19 + Vite + Tailwind"]
    end

    subgraph Locker["Locker kiosk"]
        ESP32["ESP32<br/>keypad · LCD · buzzer"]
        HW["4 × locker<br/>servo bolt · door switch · IR sensor"]
    end

    API["SmartFind API<br/>Node.js · Express 5"]
    DB[("PostgreSQL + pgvector<br/>(Neon)")]
    Gemini["Google Gemini<br/>(rotating keys)"]

    Web -- "REST / JWT" --> API
    API -. "live: Server-Sent Events" .-> Web
    ESP32 -- "HTTPS · X-Device-Id / Secret<br/>verify · events · poll · heartbeat" --> API
    ESP32 --- HW
    API -- pg --> DB
    API -- "photos (not stored) · prompts" --> Gemini
```

- **Kiosk:** the hardware loop (keypad, LCD, sensors, servos) runs on core 1; all networking runs on core 0. They only talk through FreeRTOS queues, so a slow server never freezes the keypad or leaves a door unlocked.
- **Events** from the kiosk are numbered per boot and de-duplicated by the server, so re-sending after a timeout is safe.
- **Live updates:** a kiosk event, notification or audited change → `publishChange()` → open pages refetch. Inside a transaction the message waits for the commit.

## 🧰 Tech Stack

| | Backend (`lost_and_found`) | Web (`lost_and_found_client`) | Firmware (`Esp32-Firmware`) |
|---|---|---|---|
| Language | JavaScript (Node.js 22, ES modules) | JavaScript (React 19) | C++ (Arduino core 2.0.17) |
| Framework | Express 5 | Vite 8 + React Router | PlatformIO · `espressif32@6.12.0` |
| Data | PostgreSQL (Neon) via `pg`, plain SQL migrations, **pgvector** | TanStack Query | NVS (`Preferences`) for settings |
| Validation | zod 4 (also generates the API docs) | — | ArduinoJson 7 |
| Auth | `jsonwebtoken`, `argon2` | JWT + refresh token client-side | device ID + secret (HTTPS) |
| AI | Google Gemini REST (up to 10 keys, model fallback) | — | — |
| Styling | — | Tailwind CSS 4 | — |
| 3D / motion | — | three.js + react-three-fiber, Motion | — |
| Real-time | Server-Sent Events | `fetch` stream reader | 1 s polling for staff commands |
| Docs | Swagger UI / OpenAPI 3.1 | — | — |
| Hardware | — | — | ESP32 DevKit, PCA9685, SG90 servos, FC-51 IR, 20×4 I²C LCD, 3×4 keypad |

## 📂 Monorepo Structure

```
Lost_and_Found/
├── lost_and_found/                # Node.js REST API
│   ├── src/
│   │   ├── server.js              # startup: env → database → migrations → devices → HTTP → sweeper
│   │   ├── app.js                 # Express app, CORS, route mounting
│   │   ├── config/                # validated .env (env.js) + every timeout / limit (rules.js)
│   │   ├── db/                    # pool, migration runner, migrations/*.sql, seed + seed-data/
│   │   ├── docs/                  # Swagger / OpenAPI 3.1 (paths/*.paths.js)
│   │   ├── jobs/                  # sweeper (timeouts every 30 s), draft recovery
│   │   ├── middleware/            # auth, device auth, validation, request logger, errors
│   │   └── modules/
│   │       ├── ai/                # key pool, Gemini client, failover, prompts, PII filter
│   │       ├── auth/ university/  # accounts, refresh tokens, dummy university check
│   │       ├── reports/ matching/ # drafts → submit, canonicalize, scoring, release rule
│   │       ├── otp/ lockers/      # codes, locker assignment, custody (door + IR)
│   │       ├── devices/           # ESP32 API, in-memory device state, events
│   │       ├── live/              # Server-Sent Events hub
│   │       └── notifications/ audit/ admin/
│   ├── scripts/                   # evaluate, list-models, create-device, verify-audit, …
│   ├── tests/                     # node:test unit tests + integration/api.smoke.js
│   ├── DEPLOY.md                  # Render + Neon step-by-step
│   └── render.yaml                # Render blueprint
│
├── lost_and_found_client/         # React web app
│   └── src/
│       ├── pages/public/          # landing, login / register, live lockers
│       ├── pages/student/         # dashboard, report wizard (editor/), report, match, notifications
│       ├── pages/admin/           # overview, review, reports, lockers, people, question sets, audit
│       ├── components/            # layout, 3D locker cabinet, AI scanner, UI kit
│       └── lib/                   # api client, auth, queries, live updates, formatting
│
├── Esp32-Firmware/                # PlatformIO project for the kiosk
│   ├── include/config.h           # pins, servo angles, timings, sensor polarity
│   ├── include/root_ca.h          # trusted root certificates (generated)
│   ├── src/                       # Lockers, Kiosk, NetworkTask, ApiClient, SetupPortal, …
│   └── tools/make_root_ca.mjs     # regenerates root_ca.h
│
└── .github/workflows/ci.yml       # CI: backend, integration (Postgres), web build, firmware build
```

## 🔌 API Reference

Full interactive docs (request/response examples, "Try it out") are at **`/api/docs`**; the raw spec is at `/api/docs/openapi.json`. All routes live under **`/api/v1`**.

**Health & live**

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Server up **and** database reachable (Render's health check) |
| `GET` | `/live` | Server-Sent Events: "what changed" topics. Token optional (without one: public locker grid only) |

**Auth**

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/auth/register` | `{ studentId, nationalId, email, password }` — checked against the university database |
| `POST` | `/auth/login` | Access + refresh token |
| `POST` | `/auth/refresh` | Rotate the refresh token (single use) |
| `POST` | `/auth/logout` | End this session |
| `GET` | `/auth/me` | Current user |
| `POST` | `/auth/change-password` | Change password |

**Meta (public)** — `GET /meta/zones` · `/meta/categories` · `/meta/lockers` · `/meta/rules` · `/meta/question-sets/:categoryId` (login required)

**Reports (student)**

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/reports?tab=drafts\|active\|closed` | My reports |
| `POST` | `/reports` | Start a draft `{ kind: "found" \| "lost" }` |
| `GET` | `/reports/:id` | Full view (answers, follow-ups, code state, matches) |
| `PATCH` | `/reports/:id` | Autosave `{ version, … }` (409 `VERSION_CONFLICT` if edited elsewhere) |
| `POST` | `/reports/:id/extract` | AI reads 2–5 photos → category + prefilled answers |
| `POST` | `/reports/:id/followups/generate` | AI writes the follow-up questions (once) |
| `PUT` | `/reports/:id/followups/answers` | Answer them |
| `POST` | `/reports/:id/submit` | Submit (idempotent) |
| `POST` | `/reports/:id/deposit-otp` | Finder: reserve a locker + 30-min code (202 = queued for a free locker) |
| `GET` | `/reports/:id/otp` | Show my active code again |
| `POST` | `/reports/:id/cancel` · `DELETE /reports/:id` | Cancel · discard a draft |

**Matches (owner)** — `GET /matches/:id` (score band + flags only) · `POST /matches/:id/collect-otp` (5-min code) · `GET /matches/:id/otp`

**Notifications** — `GET /notifications` · `GET /notifications/unread-count` · `POST /notifications/:id/read` · `POST /notifications/read-all`

**Admin** (`/admin`, admin role) — `overview` · `ai/health` · `matches` (review queue: approve / reject) · `reports` · `overflow` · `lockers` (force-open, confirm emptied, clear unresolved, maintenance) · `devices` (create, rotate secret, events) · `university-students` (CRUD) · `users` · `zones` · `question-sets` (draft, AI draft, edit, activate) · `audit` (list, verify, head). Every decision requires a `{ reason }`.

**Device** (ESP32 only — headers `X-Device-Id` + `X-Device-Secret`)

| Method | Endpoint | When |
|---|---|---|
| `POST` | `/device/hello` | At boot and from the setup portal's "check connection" |
| `GET` | `/device/poll` | Every 1 s — staff commands + keypad lockout (answered from memory) |
| `POST` | `/device/heartbeat` | Every 30 s — uptime, Wi-Fi signal, sensor states |
| `POST` | `/device/otp/verify` | `{ code }` typed on the keypad |
| `POST` | `/device/events` | `{ bootId, events }` — door / IR / servo events, batched and re-sendable |
| `POST` | `/device/commands/:id/ack` | After executing a force-open |

Conventions:

- **Errors** always look like `{ "error": { "code": "VERSION_CONFLICT", "message": "…", "requestId": "a81c09f2" } }`. Switch on `code`, show `message`.
- Every response carries **`X-Request-Id`**, which matches the server's log line.
- Authentication: `Authorization: Bearer <access token>`.

## 🗄️ Database

PostgreSQL with the `vector` extension (pgvector). One SQL migration (`src/db/migrations/001_initial_schema.sql`), applied automatically on start.

```mermaid
erDiagram
    UNIVERSITY_STUDENTS ||--o| USERS : "verifies"
    USERS ||--o{ REPORTS : files
    USERS ||--o{ NOTIFICATIONS : receives
    CATEGORIES ||--o{ QUESTION_SETS : "has versions"
    CATEGORIES ||--o{ REPORTS : classifies
    CAMPUS_ZONES ||--o{ REPORTS : "where"
    REPORTS ||--o{ REPORT_FOLLOWUPS : "AI questions"
    REPORTS ||--o{ REPORT_EMBEDDINGS : "pgvector"
    REPORTS ||--o{ MATCHES : "found / lost side"
    DEVICES ||--o{ LOCKERS : drives
    LOCKERS ||--o{ OTPS : "opened by"
    LOCKERS ||--o{ LOCKER_SESSIONS : "open → closed"
    DEVICES ||--o{ DEVICE_EVENTS : reports
    DEVICES ||--o{ DEVICE_COMMANDS : receives

    UNIVERSITY_STUDENTS {
        text student_id PK
        text national_id_hash "HMAC-SHA256 only"
        text full_name
        text department
    }
    USERS {
        uuid id PK
        text student_id
        text role "student | admin"
        text password_hash "argon2"
    }
    REPORTS {
        uuid id PK
        text kind "found | lost"
        text status "draft … stored … collected"
        jsonb answers
        jsonb canonical
        int locker_id FK
    }
    MATCHES {
        uuid id PK
        uuid found_report_id FK
        uuid lost_report_id FK
        numeric score
        bool release_rule_met
        text status "auto_matched | review | approved | otp_issued | collected | …"
    }
    LOCKERS {
        int id PK
        text device_id FK
        int slot
        text label "L1 … L4"
        text status "available | reserved | occupied | needs_emptying | open_unresolved | under_construction | …"
        bool door_closed
        bool item_present
    }
    OTPS {
        uuid id PK
        text code_hash "HMAC"
        text action "deposit | collect"
        text status "active | used | revoked | expired"
        timestamptz expires_at
    }
    LOCKER_SESSIONS {
        uuid id PK
        int locker_id FK
        text action "deposit | collect | force_open"
        text status "open | completed | failed | cancelled"
    }
```

Also not drawn: `refresh_tokens` (rotating token families), `image_extractions` (cached AI photo results, keyed by image hash — never the photos), `overflow_reports` (items too big for a locker) and `audit_log` (append-only; `id`, `prev_hash` and `hash` are filled in by a database trigger).

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 22+
- PostgreSQL with **pgvector** (e.g. a free [Neon](https://neon.tech/) project — the extension is created by the migration)
- At least one [Gemini API key](https://aistudio.google.com/apikey)
- For the kiosk: [PlatformIO](https://platformio.org/) (VS Code extension or CLI) and the hardware listed in [`Esp32-Firmware/README.md`](Esp32-Firmware/README.md)

### 1. Backend

```bash
cd lost_and_found
npm install
cp .env.example .env        # fill it in — every variable is explained there
npm run setup               # tables + zones, categories, question sets, test students, admin, KIOSK-01
npm run dev                 # http://localhost:4000/api/v1/health · docs: http://localhost:4000/api/docs
```

`npm run setup` prints the **device secret for `KIOSK-01` once** — you need it for the kiosk. The server refuses to start with a readable list if `.env` is incomplete.

<details>
<summary>Main environment variables</summary>

| Variable | Description |
|---|---|
| `DATABASE_URL` | **Required.** Postgres URL (Neon: the pooled string, with `?sslmode=require`) |
| `JWT_SECRET` | **Required.** Token signing secret (48+ random bytes) |
| `NID_HMAC_KEY` | **Required.** Key for the national-ID HMACs — different from `JWT_SECRET`, **never change it after the first deploy** |
| `ALLOWED_ORIGINS` | Web app origin(s), comma-separated, no path, no trailing slash |
| `GEMINI_API_KEY1` … `GEMINI_API_KEY10` | Tried in order; empty slots are skipped |
| `GEMINI_MODEL_*` | Model (fallback list) per AI job |
| `ADMIN_STUDENT_ID`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The first admin account (created by the seed) |
| `DEVICE_SEED_SECRET` | Optional: choose `KIOSK-01`'s secret yourself |

</details>

<details>
<summary>Test accounts (dummy university database)</summary>

| Student ID | National ID | Name |
|---|---|---|
| `TEST0001` | `1234567890` | Test Finder |
| `TEST0002` | `1234567891` | Test Owner |

Register with these on the website, then log in. Admin: Student ID `ADMIN001` with your `ADMIN_PASSWORD`. More students: `lost_and_found/src/db/seed-data/universityStudents.js`.

</details>

### 2. Web app

```bash
cd lost_and_found_client
npm install
cp .env.example .env        # VITE_API_URL=http://localhost:4000/api/v1
npm run dev                 # http://localhost:5173
```

### 3. Locker kiosk (ESP32)

```bash
cd Esp32-Firmware
pio run -t upload           # build + flash over USB
pio device monitor          # serial log, 115200 baud
```

On first start the kiosk opens its setup Wi-Fi **`SmartFind-Setup`** (password `12345678`). Join it, open `http://192.168.4.1`, and enter your Wi-Fi, the server URL (`https://…/api/v1`), `KIOSK-01` and its device secret. Pin map, wiring, calibration and troubleshooting: [`Esp32-Firmware/README.md`](Esp32-Firmware/README.md).

> Testing against a backend on your laptop? Use the laptop's LAN IP (`http://192.168.x.x:4000/api/v1`, not `localhost`) and tick **Allow insecure connection**. Never on the real kiosk.

## 🧪 Tests & CI

```bash
cd lost_and_found && npm test                 # unit tests: matching, canonicalization, PII filter, Gemini failover, docs cover every route
cd lost_and_found && npm run evaluate         # matching precision / recall / F1 on frozen fixtures
cd lost_and_found && npm run test:integration # HTTP smoke test against a running server (throw-away database only)
cd lost_and_found && npm run verify-audit     # re-check the audit hash chain
cd lost_and_found_client && npm run build
cd Esp32-Firmware && pio run
```

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push to `main` and every pull request:

- **Backend** — Prettier check + unit tests;
- **Backend integration** — a real PostgreSQL 17 + pgvector service: migrate + seed (twice, to prove the seed is idempotent), start the server, run `tests/integration/api.smoke.js` (auth, registration, reports, device API, live updates), verify the audit chain;
- **Web** — Prettier check + production build;
- **Firmware** — PlatformIO build of the ESP32 firmware.

`tests/openapi.test.js` fails when a route exists in the code but not in the docs (or the other way round), so the Swagger page can't drift from the API.

## 📦 Deployment

| Part | Where | Guide |
|---|---|---|
| API | **Render** web service — Root Directory `lost_and_found`, Build `npm ci && npm run setup`, Start `npm start`, Health check `/api/v1/health` | [`lost_and_found/DEPLOY.md`](lost_and_found/DEPLOY.md) |
| Database | **Neon** (PostgreSQL + pgvector), same region as Render | [`DEPLOY.md` step 1](lost_and_found/DEPLOY.md#step-1--create-the-database-on-neon) |
| Web app | **Vercel** — Root Directory `lost_and_found_client`, env `VITE_API_URL` | [`DEPLOY.md` step 6](lost_and_found/DEPLOY.md#step-6--connect-the-web-client-and-the-kiosk) |
| Kiosk | Flashed over USB, configured in the setup portal | [`Esp32-Firmware/README.md`](Esp32-Firmware/README.md) |

Release order: **backend first** (new migrations apply on start), then the web app, then the kiosk if the firmware changed.

## 🔐 Privacy & security

- **National IDs** are stored only as HMAC-SHA256 — never in plain text.
- **Photos are never stored on the server.** They are sent to Google Gemini for reading and stay in the browser for the draft; only a hash is kept to cache the result.
- **OTP codes** are verified by HMAC; the re-viewable copy is AES-GCM encrypted. Codes, passwords and national IDs never appear in logs.
- **Match details are limited:** an owner sees a score band and flags, not the finder's full answers.
- **The kiosk** authenticates with a per-device secret over HTTPS and checks the server certificate against bundled root CAs.
- **Audit log** entries are hash-chained by a database trigger, and the head hash is exported daily, so a rewrite is detectable.

## ⚠️ Known limitations

- **Single API instance.** Kiosk state (online status, pending commands, keypad lockouts) and the live-update connections live in memory. Do not scale the service beyond one instance.
- **Free-tier cold starts.** Render sleeps after 15 min without requests; Neon pauses an idle database (the first query after a pause takes ~1 s).
- **Dummy university database.** Registration checks a seeded table that admins manage, not a real university system (it sits behind one interface, `university/verifyStudent()`, so it can be swapped).
- **Evaluation is in-sample.** The matching fixtures were written by the team; the cosine (embedding) term isn't measured yet.
- **IR sensing is simple.** One FC-51 sensor per locker: very thin or transparent items may not be detected, and the sensor needs adjusting for each locker.
- **"Allow insecure connection"** on the kiosk disables HTTPS checks; it exists only for testing against a laptop.

## 📄 License

All rights reserved. This is a university capstone project; the source is public for viewing and evaluation.

---

<div align="center">

Built by **Team TwoByFour** · Department of CSE, UITS · **[Farhan](https://github.com/Farhan0140)**

</div>
