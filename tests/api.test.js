import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initDb } from '../src/db/database.js';
import { SqliteBookingRepository } from '../src/repositories/sqliteBookingRepo.js';
import { createAppServer } from '../src/server.js';

function startTestServer(dbPath) {
  const db = initDb(dbPath);
  const bookingRepo = new SqliteBookingRepository(db);
  const server = createAppServer({ bookingRepo });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((res) => {
            server.close(() => {
              db.close();
              res();
            });
          })
      });
    });
  });
}

test('SQLite persistence and atomic overselling prevention over HTTP', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'capstone-build5-'));
  const dbFile = join(tempDir, 'ticketing.sqlite');

  try {
    // 1. Start Server #1 and seed 1 event + 1 tier with 1 seat
    let srv = await startTestServer(dbFile);

    const evtRes = await fetch(`${srv.baseUrl}/api/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'evt-1', title: 'Lagos Tech Fest', status: 'PUBLISHED' })
    });
    assert.equal(evtRes.status, 201);

    const tierRes = await fetch(`${srv.baseUrl}/api/tiers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'tier-1',
        eventId: 'evt-1',
        name: 'VIP',
        priceKobo: 500000,
        capacity: 1
      })
    });
    assert.equal(tierRes.status, 201);

    // 2. Shut down Server #1 completely to verify disk persistence
    await srv.close();

    // 3. Start Server #2 against the same SQLite database file
    srv = await startTestServer(dbFile);

    const listRes = await fetch(`${srv.baseUrl}/api/events`);
    assert.equal(listRes.status, 200);
    const { events } = await listRes.json();
    assert.equal(events.length, 1);
    assert.equal(events[0].title, 'Lagos Tech Fest');

    // 4. Fire 50 concurrent HTTP requests for the 1 remaining seat
    const requests = Array.from({ length: 50 }, (_, i) =>
      fetch(`${srv.baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tierId: 'tier-1',
          attendeeName: `Attendee ${i}`,
          quantity: 1
        })
      })
    );

    const responses = await Promise.all(requests);
    const created = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    assert.equal(created.length, 1, 'Exactly 1 request must get 201 Created');
    assert.equal(conflicts.length, 49, 'Remaining 49 requests must get 409 Conflict');

    // 5. Verify lookup by booking reference works for the winner
    const { booking } = await created[0].json();
    const lookupRes = await fetch(`${srv.baseUrl}/api/bookings/${booking.reference}`);
    assert.equal(lookupRes.status, 200);
    const found = await lookupRes.json();
    assert.equal(found.booking.reference, booking.reference);
    assert.equal(found.booking.total_kobo, 500000);

    await srv.close();
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});
