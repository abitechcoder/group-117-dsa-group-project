# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 1

### Prompt 1: Build 1 prompt (docs/build-1.md)
- **What I asked:** Create ES module domain core for Event Ticketing capstone: `DomainError`, `ids.js` (`newId`, `newReference`), `waitlistQueue.js` (O(1) linked list Queue with private fields), `inventory.js` (`createStore`, `createEvent`, `addTier`, `bookTickets`, `cancelBooking`, `findBookingByReference`, `joinWaitlist`), `scripts/demo.js`, and `scripts/benchmark-lookup.js`.
- **What came back:** The full domain core modules, demo narrative script, and benchmark comparing `Map.get` with `Array.find`.
- **What was wrong (or "nothing"):** Initial `npm run demo` execution in PowerShell failed due to local script execution policy on `npm.ps1`; resolved by calling via `npm.cmd`. Added unit tests with `node:test` and `node:assert/strict` to guarantee test coverage for all domain error codes and edge cases.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Add merge sort, event publishing and summaries, pure search/filter/sort functions, Build 2 tests, acceptance criteria for S04, and the npm test script.
- **What came back:** A stable merge sort, new search module, published/draft event state and summaries, and focused `node:test` coverage.
- **What was wrong (or "nothing"):** The first test run exposed that `Date.parse` normalizes impossible ISO calendar dates; validation was tightened to reject them. The implementation also preserves the Build 1 demo while requiring the city and date fields added by Build 2. The original combined Build 2 test file was subsequently split into separate S02-S06 test files for clearer organization.

### Prompt 2:
- **What I asked:** Split the Build 2 tests into separate test files, remove the S02-S06 prefixes from the test names and filenames, and verify the suite.
- **What came back:** Separate test files for event creation, ticket tiers, publishing, search/sorting, and booking, with no story prefixes in test names or filenames.
- **What was wrong (or "nothing"):** Nothing; all 24 tests pass with `npm test`.

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.

## Build 4

### Prompt 1: Build 4 prompt (docs/build-4.md)
- **What I asked:** Build a working in-memory REST API (`src/repositories/memory.js`, `src/services/eventService.js`, `src/services/bookingService.js`, `src/lib/mockPaymentGateway.js`, REST routes, `docs/api-examples.md`, and `node:test` API tests) following the architecture layer rules.
- **What came back:** An async in-memory repository, injected event and booking services reusing `src/domain/`, a cardless mock payment gateway, REST routes with `x-user-id`, curl examples, and real-server API tests (65/65 tests passing).
- **What was wrong (or "nothing"):** `package.json` had a duplicate `"test"` script entry that had to be removed, `eventService` and `bookingService` duplicate small input-validation helpers instead of sharing them from `src/domain/`, and `POST /api/events/:id/tiers` and `/publish` require `x-user-id` without enforcing organizer ownership yet.

## Build 5

### Prompt 1: Move to SQLite and reproduce overselling (docs/build-5.md)
- **What I asked:** Create `src/db/schema.sql`, `src/db/connection.js` (`node:sqlite`), `src/repositories/sqlite.js`, `scripts/seed.js`, and `scripts/oversell-demo.js` to reproduce overselling without fixing it yet.
- **What came back:** SQLite schema with constraints (`CHECK (sold >= 0 AND sold <= capacity)`), parameterized repository, persistent server config, idempotent seed script, and `oversell-demo.js` showing 50/50 bookings succeeding for 1 seat.
- **What was wrong (or "nothing"):** Adding `dbPath` to `loadConfig()` broke the strict `deepEqual` assertion in `test/http.test.js` until that test was updated; also `sqlite.js` auto-creates placeholder `users` rows via `INSERT OR IGNORE` so foreign keys work with Build 4's arbitrary `x-user-id` headers before Build 7 adds user registration.

### Prompt 2: Fix overselling atomically (docs/build-5.md)
- **What I asked:** Fix overselling in SQLite using one atomic conditional `UPDATE`, add `test/oversell.test.js`, and re-run the oversell demo.
- **What came back:** Atomic `reserveSeats` and `releaseSeats` methods in `sqlite.js` and `memory.js`, updated `bookingService.js`, `test/oversell.test.js`, and `oversell-demo.js` showing 1 success and 49 `SOLD_OUT` (67/67 tests passing).
- **What was wrong (or "nothing"):** Prompt 1 aimed to keep services unchanged, but fixing the race condition atomically required adding `reserveSeats` and `releaseSeats` to both repositories and updating `bookingService.js` to call them instead of separate read-check-write calls.

## Build 6

### Prompt 1: Build 6 frontend on mock data
- **What I asked:** Build the Browse, Event, Checkout, and mock payment frontend in plain HTML, CSS, and browser ES modules, with all mock data and API access isolated in `mockData.js` and `api.js`.
- **What came back:** Responsive browse and event pages, accessible labeled controls, tier quantity limits, sold-out states, a 10-minute checkout hold countdown, centralized naira formatting, and retryable declined-card feedback.
- **What was wrong (or "nothing"):** Initial implementation work must be reviewed in a browser and through static-server smoke checks; no framework or build step was added.

## Build 7

### Prompt 1: Login, roles, and connected app
- **What I asked:** Add scrypt password hashes, expiring HS256 bearer tokens, server-side role and ownership guards, private booking APIs, and signup/login/attendee/organizer screens connected to the SQLite-backed API.
- **What came back:** Signup/login and `me` routes, private booking and organizer event routes, password hashing and token verification, and frontend pages using a shared fetch client.
- **What was wrong (or "nothing"):** Existing API tests depended on the Build 4 `x-user-id` header, and the database could already contain a pre-Build-7 `users` table. Tests now authenticate through signup, the database adds `password_hash` compatibly, and protected routes use the bearer-token identity. Browser testing also showed authenticated pages needed a sign-out control to test separate organizer and attendee accounts in one session, so it was added to the shared navigation.

## Build 8

### Prompt 1: Refunds, waitlist offers, expiry, and tests
- **What I asked:** Implement a controllable clock, cent-safe refund policy, paid cancellation, FIFO waitlist offers that hold seats, unpaid-booking expiry, attendee UI flows, and focused boundary tests.
- **What came back:** Repository-backed refund, waitlist, and expiry flows; API routes; countdown and confirmation UI; and deterministic tests for the specified edges.
- **What was wrong (or "nothing"):** Initial testing exposed that random UUIDs broke FIFO ordering when a fake clock gave entries the same timestamp, and that an expired attendee was re-queued ahead of the next person. Ordering now preserves insertion order and expired entries are marked passed. Browser testing found SQLite offer acceptance violated a foreign key because the booking was inserted after linking it; the transaction now inserts the booking before linking. The debugging notes are in [debugging-exercise.md](debugging-exercise.md).

### Prompt 2: Persistent sample data
- **What I asked:** Keep 50 sample events in persistent storage so they remain available after restarting the local app.
- **What came back:** An idempotent seed script creates 50 future-dated sample events with ticket tiers, and Build 8 documents using a dedicated SQLite file.
- **What was wrong (or "nothing"):** The first browser-test set existed only in an in-memory database and disappeared when the server stopped. The new sample file is file-backed and ignored by Git; rerun `npm run seed` against the same `DB_PATH` to recreate it on another machine.

### Prompt 3: Improve sample event names and availability
- **What I asked:** Give each sample event a distinct name and make some events sold out on the browse page.
- **What came back:** The seed script now assigns 50 unique event names, migrates existing sample names, and marks eight sample events sold out while preserving the one-seat waitlist event.
- **What was wrong (or "nothing"):** The previous generator reused a short list of topic names and left every tier available; the browse page already had the correct sold-out card state.

## Build 9

### Prompt 1: QR check-in, CI, security, demo-ready (docs/build-9.md)
- **What I asked:** Implement HMAC-SHA256 signed ticket tokens (`src/lib/ticketToken.js`), QR codes on `tickets.html` using `public/js/qr.js`, staff-only atomic check-in (`src/services/checkinService.js`, `POST /api/checkin`, `public/checkin.html`), security headers and IP rate limiting (`src/http/securityHeaders.js`, `src/lib/rateLimit.js`), GitHub Actions CI (`.github/workflows/ci.yml`), `docs/security-checklist.md`, `.env.example`, and Build 9 tests.
- **What came back:** Signed ticket tokens with constant-time verification and no personal data, SVG QR codes on paid tickets, atomic SQLite check-in rejecting forged/duplicate/cancelled/wrong-event/non-staff scans, CSP/security headers, rate limiting, CI workflow, security checklist, and 9 new Build 9 tests (92/92 tests passing).
- **What was wrong (or "nothing"):** Running `npm start` without `JWT_SECRET` set in the environment fails on startup as required by production secret handling, and PowerShell blocks `npm.ps1` execution policy so `npm.cmd` was used locally. Verified the full organizer → attendee → QR → staff check-in → duplicate rejection flow in the browser.
