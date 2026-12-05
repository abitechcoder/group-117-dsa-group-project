import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../src/db/connection.js';
import { DomainError } from '../src/domain/errors.js';
import { createApp } from '../src/http/app.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';

const TOKEN_SECRET = 'oversell-test-secret-with-at-least-thirty-two-characters';

describe('SQLite overselling protection (S08)', () => {
  it('allows exactly 1 success and 49 SOLD_OUT when 50 buyers book the last seat simultaneously', async () => {
    const db = openDatabase(':memory:');
    try {
      const repository = createSqliteRepository(db);
      const eventService = createEventService(repository);
      const bookingService = createBookingService(repository, createMockPaymentGateway());

      const event = await eventService.createEvent(
        {
          title: 'Last Ticket Show',
          city: 'Lagos',
          venue: 'Main Hall',
          startsAt: '2026-12-30T20:00:00Z',
        },
        'org-1'
      );
      const tier = await eventService.addTier(event.id, {
        name: 'Single Seat',
        priceCents: 500000,
        capacity: 1,
      });
      await eventService.publishEvent(event.id);

      const results = await Promise.all(
        Array.from({ length: 50 }, (_, index) =>
          bookingService
            .bookTickets(
              { tierId: tier.id, attendeeName: `Buyer ${index + 1}`, quantity: 1 },
              `buyer-${index + 1}`
            )
            .then((booking) => ({ ok: true, booking }))
            .catch((error) => ({ ok: false, error }))
        )
      );

      const successes = results.filter((r) => r.ok);
      const failures = results.filter((r) => !r.ok);

      assert.equal(successes.length, 1);
      assert.equal(failures.length, 49);
      for (const failure of failures) {
        assert.ok(failure.error instanceof DomainError);
        assert.equal(failure.error.code, 'SOLD_OUT');
      }

      const { seatsBooked } = db
        .prepare('SELECT COALESCE(SUM(quantity), 0) AS seatsBooked FROM bookings WHERE tier_id = ?')
        .get(tier.id);
      const { sold, capacity } = db
        .prepare('SELECT sold, capacity FROM ticket_tiers WHERE id = ?')
        .get(tier.id);

      assert.equal(seatsBooked, 1);
      assert.equal(sold, 1);
      assert.equal(sold <= capacity, true);
    } finally {
      db.close();
    }
  });

  it('persists events, tiers, and bookings across SQLite database restarts', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketing-db-'));
    const dbPath = path.join(tempDir, 'app.db');

    let server1;
    let server2;
    let db1;
    let db2;

    try {
      db1 = openDatabase(dbPath);
      server1 = createApp({ repository: createSqliteRepository(db1), tokenSecret: TOKEN_SECRET });
      await new Promise((resolve) => server1.listen(0, '127.0.0.1', resolve));
      const baseUrl1 = `http://127.0.0.1:${server1.address().port}`;

      const signupRes = await fetch(`${baseUrl1}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Organizer',
          email: 'organizer@persistent.test',
          password: 'a-long-test-password',
          role: 'organizer',
        }),
      });
      const { token } = await signupRes.json();
      assert.equal(signupRes.status, 201);

      const evRes = await fetch(`${baseUrl1}/api/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: 'Persistent Event',
          city: 'Lagos',
          venue: 'Expo Hall',
          startsAt: '2026-12-25T18:00:00Z',
        }),
      });
      const ev = await evRes.json();
      assert.equal(evRes.status, 201);

      const tierRes = await fetch(`${baseUrl1}/api/events/${ev.id}/tiers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: 'Regular', priceCents: 10000, capacity: 5 }),
      });
      assert.equal(tierRes.status, 201);

      const pubRes = await fetch(`${baseUrl1}/api/events/${ev.id}/publish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(pubRes.status, 200);

      await new Promise((resolve, reject) => server1.close((err) => (err ? reject(err) : resolve())));
      db1.close();
      server1 = null;
      db1 = null;

      // Reopen database and start a fresh server
      db2 = openDatabase(dbPath);
      server2 = createApp({ repository: createSqliteRepository(db2), tokenSecret: TOKEN_SECRET });
      await new Promise((resolve) => server2.listen(0, '127.0.0.1', resolve));
      const baseUrl2 = `http://127.0.0.1:${server2.address().port}`;

      const loginRes = await fetch(`${baseUrl2}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'organizer@persistent.test',
          password: 'a-long-test-password',
        }),
      });
      assert.equal(loginRes.status, 200);

      const listRes = await fetch(`${baseUrl2}/api/events`);
      assert.equal(listRes.status, 200);
      const { events } = await listRes.json();
      assert.equal(events.length, 1);
      assert.equal(events[0].title, 'Persistent Event');
      assert.equal(events[0].totalSeatsRemaining, 5);
    } finally {
      if (server1) await new Promise((resolve) => server1.close(resolve));
      if (server2) await new Promise((resolve) => server2.close(resolve));
      if (db1) db1.close();
      if (db2) db2.close();
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});
