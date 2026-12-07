# Event Ticketing and Booking

**Organizers publish events. Attendees buy tickets. Staff check people in with QR codes.**

A full-stack event ticketing and booking platform built with zero external dependencies on Node.js, SQLite, and vanilla HTML/CSS/JavaScript. Payments are simulated using a mock payment gateway—no real money moves.

## Key Features

- **Overselling Protection:** Atomic SQLite updates ensure that if 50 buyers try to purchase the last remaining ticket at the same time, exactly 1 succeeds.
- **Time-Based Refunds:** Cancelling a paid booking calculates refunds based on how close the event start time is and releases seats atomically.
- **FIFO Waitlists:** When a tier sells out, attendees can join a waitlist; freed seats are offered in first-in-first-out order with an expiration window.
- **Role-Based Access:**
  - **Organizer:** Create, edit, and publish events and ticket tiers, and view bookings for their own events.
  - **Attendee:** Browse, search, and sort events; book and pay for tickets; cancel for a refund; join waitlists; view QR tickets.
  - **Staff:** Scan and verify signed QR ticket tokens at check-in.

## Tech Stack

- **Frontend:** HTML, CSS, JavaScript (ES modules) served from `public/`
- **Backend:** Node.js `>= 22.13.0` (`node:http` REST API)
- **Database:** Built-in SQLite (`node:sqlite`)
- **Tests:** Node's built-in test runner (`node:test`)
- **Dependencies:** None (no `npm install` required)

## Prerequisites

- **Node.js `v22.13.0` or higher** (required for `node:sqlite`, ES modules, and `--env-file`):
  ```bash
  node --version
  ```
  If your version is lower, install the current LTS from [nodejs.org](https://nodejs.org) and open a new terminal.

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/abitechcoder/group-117-dsa-group-project.git
cd group-117-dsa-group-project
```

No `npm install` is needed—the project uses zero third-party packages.

### 2. Configure environment variables

Copy `.env.example` to `.env` and replace the placeholder secrets with your own random values (at least 32 characters each, and `TICKET_SECRET` must differ from `JWT_SECRET`):

**macOS / Linux (Bash):**
```bash
cp .env.example .env
```

**Windows (PowerShell):**
```powershell
Copy-Item .env.example .env
```

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `3000` | Port the HTTP server listens on |
| `DB_PATH` | No | `data/ticketing.db` | Path to the SQLite database file (created automatically) |
| `JWT_SECRET` | Yes | — | Secret for signing login JWTs (minimum 32 characters) |
| `TICKET_SECRET` | Yes | — | Secret for signing QR ticket tokens (minimum 32 characters, distinct from `JWT_SECRET`) |

> [!WARNING]
> Never commit `.env` or real secrets to version control.

### 3. (Optional) Seed sample events

Populate the SQLite database with 50 sample published events (including sold-out events for testing waitlists):

```bash
npm run seed
```

### 4. Start the server

Run Node with `--env-file=.env` so it loads your `.env` file automatically:

```bash
node --env-file=.env src/server.js
```

Alternatively, export the environment variables in your shell and run `npm start`:

**macOS / Linux (Bash):**
```bash
export JWT_SECRET="replace-with-at-least-32-random-characters-for-login"
export TICKET_SECRET="replace-with-a-different-32-plus-char-secret-for-tickets"
npm start
```

**Windows (PowerShell):**
```powershell
$env:JWT_SECRET = "replace-with-at-least-32-random-characters-for-login"
$env:TICKET_SECRET = "replace-with-a-different-32-plus-char-secret-for-tickets"
npm start
```

### 5. Open the application

Visit `http://localhost:3000` in your browser (or check `http://localhost:3000/health`, which returns `{"status":"ok"}`).

Available pages:
- `/` — Browse, search, filter, and sort published events
- `/event.html` — View event details, select ticket tiers, check out, or join a waitlist
- `/signup.html` & `/login.html` — Register an account (`attendee`, `organizer`, or `staff`) and sign in
- `/tickets.html` — Manage your bookings, complete mock payments, cancel for a refund, and view QR tickets
- `/organizer.html` — Create, edit, and publish events and ticket tiers
- `/checkin.html` — Staff QR ticket check-in

## Available Scripts

| Command | Description |
|---|---|
| `npm start` | Starts the HTTP server and background maintenance job (`node src/server.js`) |
| `npm test` | Runs the automated test suite (`node --test`) |
| `npm run seed` | Seeds 50 sample events into the SQLite database (`node scripts/seed.js`) |
| `npm run oversell` | Simulates 50 concurrent buyers competing for 1 seat in SQLite (`node scripts/oversell-demo.js`) |
| `npm run demo` | Runs the in-memory domain core demo in the terminal (`node scripts/demo.js`) |
| `npm run benchmark` | Compares `Array.find` vs `Map.get` lookup performance (`node scripts/benchmark-lookup.js`) |

## Project Structure

```
src/
  config.js          Environment configuration loader
  server.js          HTTP server entry point and maintenance scheduler
  db/                SQLite connection and schema.sql
  domain/            Pure business rules (bookings, events, refunds, sorting, waitlist)
  http/              Router, guards, security headers, and API routes
  jobs/              Background job for expiring unpaid holds and waitlist offers
  lib/               Clock, password hashing, JWT/ticket tokens, rate limiter, mock payments
  repositories/      In-memory and SQLite persistence layers
  routes/            Authentication routes
  services/          Application services (auth, booking, check-in, event, seat, waitlist)
public/              Frontend HTML, CSS, and ES module JavaScript
scripts/             Seed, demo, oversell simulation, and benchmark scripts
test/                Automated tests using node:test
docs/                Architecture, API examples, build milestones, and security checklist
```

## Documentation

- [docs/architecture.md](docs/architecture.md): Layered architecture and entity-relationship diagram
- [docs/api-examples.md](docs/api-examples.md): Example API requests and responses
- [docs/security-checklist.md](docs/security-checklist.md): Security controls and verification notes
- [docs/milestones.md](docs/milestones.md): Course milestones and glossary
- [docs/user-stories.md](docs/user-stories.md): Product backlog and definition of done
- [docs/build-1.md](docs/build-1.md) to [docs/build-9.md](docs/build-9.md): Per-build deliverables and acceptance criteria

## Troubleshooting

| Issue | Solution |
|---|---|
| `command not found: node` | Install Node.js `v22.13.0` or higher from [nodejs.org](https://nodejs.org). |
| `SyntaxError` or `node:sqlite` / `--env-file` error | Your Node.js version is too old. Upgrade to `v22.13.0` or higher. |
| `JWT_SECRET` or `TICKET_SECRET` error on login/booking/check-in | Ensure both secrets are set (via `--env-file=.env` or shell variables) and are at least 32 characters long. |
| PowerShell blocks `npm` (`npm.ps1 cannot be loaded`) | Run `npm.cmd <script>` (e.g. `npm.cmd test`) or invoke `node` directly (e.g. `node --test`, `node --env-file=.env src/server.js`). |
| `Cannot find module` | Make sure your terminal is in the repository root directory where `package.json` is located. |
