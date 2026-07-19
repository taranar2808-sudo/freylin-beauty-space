# Freylin Beauty Space — salon website with online booking

A full-stack website for a real beauty salon in Bremervörde, Germany: a multilingual public site with a four-step booking wizard, an Express + SQLite backend that syncs every booking into the masters' Google Calendars, and an admin panel for managing the catalog, schedule and portfolio.

The project replaced the salon's previous no-code stack (n8n workflows + Airtable) with a single self-hosted application — same behavior contract for the frontend, but with proper validation, race-condition protection and a test suite.

![Home page](docs/screenshots/desktop-home.png)

| Booking wizard — date & time | Admin panel — services CRUD |
| --- | --- |
| ![Booking slots](docs/screenshots/booking-slots.png) | ![Admin dashboard](docs/screenshots/admin-dashboard.png) |

<details>
<summary>More screenshots (masters section, mobile)</summary>

![Masters](docs/screenshots/desktop-masters.png)

<img src="docs/screenshots/mobile-home.png" width="390" alt="Mobile home page">

</details>

## Features

**Public site** (vanilla JS, no framework)
- Four locales — DE / EN / UA / RU — switchable at runtime, ~120 translated strings
- Four-step booking wizard: direction → service (+ optional add-ons) → date & time → contact details
- Live price list and portfolio gallery, both driven by the backend
- Fully responsive, no build step — plain HTML/CSS/JS

**Booking engine**
- Slot generation on a 15-minute grid from each master's per-weekday working hours
- Same-day bookings hide slots within a 30-minute preparation buffer
- Double-booking protection from three independent sources:
  1. confirmed bookings in the local database,
  2. manual events in the master's Google Calendar (freebusy),
  3. a synchronous soft-lock that wins the race when two clients submit the same slot simultaneously
- **Fail-open by design**: if Google Calendar is unreachable, availability falls back to local data instead of taking the booking flow down
- Phone numbers normalized to E.164; returning clients are recognized and their visit history tracked

**Google Calendar integration**
- Service Account auth (no OAuth consent-screen token expiry)
- Every confirmed booking becomes an event in the right master's calendar; if event creation fails, the slot lock is rolled back and the client is asked to retry

**Admin panel**
- Session auth with bcrypt-hashed password, failed-login audit log
- CRUD for services, weekly schedule and portfolio; read-only clients and bookings views
- Portfolio photo upload: multer → sharp → resized WebP served with long-lived cache headers

**Hardening**
- helmet, CORS origin allowlist, per-IP rate limits (stricter on booking creation), 10 kb JSON body limit, input validation on every field

## Architecture

```
index.html + script.js  ──fetch──▶  Express API (src/app.js)
        (static, any host)               │
                                         ├─ /services            catalog (public)
                                         ├─ /available-slots     slot generation
                                         ├─ /create-booking      validate → freebusy → lock → calendar event
                                         ├─ /portfolio           gallery (public)
                                         └─ /admin               session-auth API + static panel
                                         │
                                 better-sqlite3 (WAL)        googleapis (Service Account)
                                 data/freylin.db             masters' Google Calendars
```

A booking request passes three conflict checks in order — external calendar events, then the local soft-lock (a synchronous SQLite transaction, so two concurrent requests can't both win), and only then the slow Google Calendar event creation. Anything that fails after the lock releases it, so no slot is ever lost to a half-finished booking.

Every route and the app itself are **factories with injectable dependencies** — tests swap the Google Calendar wrapper for a mock and run against a throwaway SQLite file, no network required.

## Tech stack

- **Backend:** Node.js (ES modules), Express 5, better-sqlite3, Luxon, googleapis, multer + sharp, helmet, express-session, bcryptjs
- **Frontend:** hand-written HTML/CSS/JS — no framework, no build step
- **Tests:** `node:test` (built-in runner), 94 tests across 9 suites

## Getting started

```bash
npm install
cp .env.example .env      # then fill in the values (see comments inside)
npm run db:init           # create the SQLite schema
npm run db:seed           # load the service catalog and schedule
npm run dev               # API on http://localhost:3000

# serve the static frontend from the project root, e.g.:
python -m http.server 8080
```

Google Calendar is optional for local development: without a Service Account key, availability endpoints fail open (local data only) — only the final booking confirmation requires a real calendar. The admin panel lives at `http://localhost:3000/admin` (password hash and session secret are set in `.env`, generation commands are in `.env.example`).

## Tests

```bash
npm test
```

94 tests cover the slot generator (pure functions), the same-day buffer, booking creation end-to-end against a real temporary SQLite database (validation, conflicts, race conditions, calendar-failure rollback), the admin API (auth, CRUD, upload limits) and security behavior (rate limits, CORS, body limits).

## License

[MIT](LICENSE)
