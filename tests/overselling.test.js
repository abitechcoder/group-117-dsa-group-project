import test from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../src/db/database.js';
import { SqliteBookingRepository } from '../src/repositories/sqliteBookingRepo.js';

test('Prevents overselling when 50 requests compete for 1 last seat', async () => {
  const db = initDb(':memory:');
  const repo = new SqliteBookingRepository(db);

  db.exec(`
    INSERT INTO events (id, title, status) VALUES ('evt-1', 'Lagos Tech Fest', 'PUBLISHED');
    INSERT INTO ticket_tiers (id, event_id, name, price_kobo, capacity, seats_left)
    VALUES ('tier-1', 'evt-1', 'VIP', 500000, 10, 1);
  `);

  const attempts = Array.from({ length: 50 }, (_, i) =>
    Promise.resolve().then(() =>
      repo.bookTickets({ tierId: 'tier-1', attendeeName: `User ${i}`, quantity: 1 })
    )
  );

  const results = await Promise.allSettled(attempts);
  const succeeded = results.filter((r) => r.status === 'fulfilled');
  const failed = results.filter((r) => r.status === 'rejected');

  assert.equal(succeeded.length, 1);
  assert.equal(failed.length, 49);
});
