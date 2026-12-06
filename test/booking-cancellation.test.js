import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db/connection.js';
import { createClock } from '../src/lib/clock.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';

const DAY_MS = 24 * 60 * 60 * 1000;

async function createFixture() {
  const now = new Date('2027-01-01T12:00:00.000Z');
  const clock = createClock(() => now);
  const repository = createMemoryRepository();
  const eventService = createEventService(repository);
  const bookingService = createBookingService(
    repository,
    createMockPaymentGateway(),
    { clock }
  );
  const event = await eventService.createEvent({
    title: 'Cancellation Test',
    city: 'Lagos',
    startsAt: new Date(now.getTime() + 10 * DAY_MS).toISOString(),
  });
  const tier = await eventService.addTier(event.id, {
    name: 'General',
    capacity: 1,
    priceCents: 101,
  });
  return { repository, bookingService, tier };
}

test('cancelling a paid booking refunds once and releases its seats once', async () => {
  const { repository, bookingService, tier } = await createFixture();
  const booking = await bookingService.bookTickets(
    { tierId: tier.id, quantity: 1 },
    'attendee-a'
  );
  await bookingService.payBooking(booking.reference, {}, 'attendee-a');

  const cancelled = await bookingService.cancelBooking(booking.reference, 'attendee-a');
  assert.equal(cancelled.status, 'refunded');
  assert.equal(cancelled.refundCents, 101);
  assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 1);

  await assert.rejects(
    bookingService.cancelBooking(booking.reference, 'attendee-a'),
    (error) => error.code === 'INVALID_TRANSITION'
  );
  assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 1);
});

test('SQLite cancellation compare-and-set persists the refund and prevents double release', async () => {
  const now = new Date('2027-01-01T12:00:00.000Z');
  const clock = createClock(() => now);
  const db = openDatabase(':memory:');
  try {
    const repository = createSqliteRepository(db);
    const eventService = createEventService(repository);
    const bookingService = createBookingService(
      repository,
      createMockPaymentGateway(),
      { clock }
    );
    const event = await eventService.createEvent({
      title: 'SQLite Cancellation Test',
      city: 'Lagos',
      startsAt: new Date(now.getTime() + 10 * DAY_MS).toISOString(),
    });
    const tier = await eventService.addTier(event.id, {
      name: 'General',
      capacity: 1,
      priceCents: 501,
    });
    const booking = await bookingService.bookTickets(
      { tierId: tier.id, quantity: 1 },
      'sqlite-attendee'
    );
    await bookingService.payBooking(booking.reference, {}, 'sqlite-attendee');

    const cancelled = await bookingService.cancelBooking(booking.reference, 'sqlite-attendee');
    assert.equal(cancelled.status, 'refunded');
    assert.equal(cancelled.refundCents, 501);
    await assert.rejects(
      bookingService.cancelBooking(booking.reference, 'sqlite-attendee'),
      (error) => error.code === 'INVALID_TRANSITION'
    );
    assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 1);
  } finally {
    db.close();
  }
});
