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
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

### Prompt 2:
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.
