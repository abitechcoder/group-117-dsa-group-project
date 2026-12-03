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
