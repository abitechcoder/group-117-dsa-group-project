import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock } from '../src/lib/clock.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { createMaintenanceJob } from '../src/jobs/maintenance.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOLD_MS = 10 * 60 * 1000;

test('expires old unpaid holds once, leaves paid bookings unchanged, and rejects later payment', async () => {
  let time = new Date('2027-01-01T12:00:00.000Z');
  const clock = createClock(() => time);
  const repository = createMemoryRepository();
  const eventService = createEventService(repository);
  const waitlistService = createWaitlistService(repository, { clock });
  const bookingService = createBookingService(
    repository,
    createMockPaymentGateway(),
    { clock }
  );
  const maintenance = createMaintenanceJob({
    repository,
    bookingService,
    waitlistService,
    clock,
  });
  const event = await eventService.createEvent({
    title: 'Expiry Test Event',
    city: 'Lagos',
    startsAt: new Date(time.getTime() + 10 * DAY_MS).toISOString(),
  });
  const tier = await eventService.addTier(event.id, {
    name: 'General',
    capacity: 2,
    priceCents: 101,
  });
  const pending = await bookingService.bookTickets(
    { tierId: tier.id, quantity: 1 },
    'pending-buyer'
  );
  const paid = await bookingService.bookTickets(
    { tierId: tier.id, quantity: 1 },
    'paid-buyer'
  );
  await bookingService.payBooking(paid.reference, {}, 'paid-buyer');

  time = new Date(time.getTime() + HOLD_MS + 1);
  const result = await maintenance.run();
  assert.equal(result.expiredBookings.length, 1);
  assert.equal(result.expiredBookings[0].status, 'cancelled');
  assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 1);
  assert.equal((await repository.getBookingByReference(paid.reference)).status, 'paid');

  await assert.rejects(
    bookingService.payBooking(pending.reference, {}, 'pending-buyer'),
    (error) => error.code === 'BOOKING_EXPIRED'
  );
  assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 1);
});
