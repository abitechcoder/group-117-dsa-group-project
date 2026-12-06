import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db/connection.js';
import { createApp } from '../src/http/app.js';
import { createClock } from '../src/lib/clock.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { signToken } from '../src/lib/token.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';
import { createSeatService } from '../src/services/seatService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { createMaintenanceJob } from '../src/jobs/maintenance.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOLD_MS = 10 * 60 * 1000;

async function createFixture({ capacity = 1 } = {}) {
  let time = new Date('2027-01-01T12:00:00.000Z');
  const clock = createClock(() => time);
  const repository = createMemoryRepository();
  const eventService = createEventService(repository);
  const waitlistService = createWaitlistService(repository, { clock });
  const seatService = createSeatService(repository, waitlistService);
  const bookingService = createBookingService(
    repository,
    createMockPaymentGateway(),
    { clock, seatService }
  );
  const maintenance = createMaintenanceJob({
    repository,
    bookingService,
    waitlistService,
    clock,
  });
  const event = await eventService.createEvent({
    title: 'Waitlist Test Event',
    city: 'Lagos',
    startsAt: new Date(time.getTime() + 10 * DAY_MS).toISOString(),
  });
  const tier = await eventService.addTier(event.id, {
    name: 'General',
    capacity,
    priceCents: 101,
  });

  return {
    repository,
    clock,
    event,
    waitlistService,
    bookingService,
    maintenance,
    tier,
    advance(milliseconds) {
      time = new Date(time.getTime() + milliseconds);
    },
  };
}

test('offers freed seats FIFO, holds them, and passes expired offers to the next attendee', async () => {
  const fixture = await createFixture();
  const { tier, bookingService, waitlistService, repository } = fixture;
  const booking = await bookingService.bookTickets(
    { tierId: tier.id, quantity: 1 },
    'original-buyer'
  );

  for (const userId of ['waiter-a', 'waiter-b', 'waiter-c']) {
    await waitlistService.joinWaitlist({ tierId: tier.id }, userId);
  }
  await assert.rejects(
    waitlistService.joinWaitlist({ tierId: tier.id }, 'waiter-a'),
    (error) => error.code === 'ALREADY_ON_WAITLIST'
  );

  await bookingService.cancelBooking(booking.reference, 'original-buyer');
  const [offerA] = await waitlistService.listOffers('waiter-a');
  assert.ok(offerA);
  assert.deepEqual(await waitlistService.listOffers('waiter-b'), []);
  assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 0);
  await assert.rejects(
    bookingService.bookTickets({ tierId: tier.id, quantity: 1 }, 'late-buyer'),
    (error) => error.code === 'SOLD_OUT'
  );

  fixture.advance(HOLD_MS + 1);
  const expired = await fixture.maintenance.run();
  assert.equal(expired.expiredOffers.length, 1);
  await assert.rejects(
    waitlistService.acceptOffer(offerA.id, 'waiter-a'),
    (error) => error.code === 'OFFER_EXPIRED'
  );

  const [offerB] = await waitlistService.listOffers('waiter-b');
  assert.ok(offerB);
  assert.deepEqual(await waitlistService.listOffers('waiter-c'), []);
  assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 0);
});

test('rejects joining when seats remain', async () => {
  const { tier, waitlistService } = await createFixture({ capacity: 2 });
  await assert.rejects(
    waitlistService.joinWaitlist({ tierId: tier.id }, 'attendee-a'),
    (error) => error.code === 'NOT_SOLD_OUT'
  );
});

test('allows only one concurrent active entry per attendee and tier', async () => {
  const { tier, bookingService, waitlistService } = await createFixture();
  await bookingService.bookTickets({ tierId: tier.id, quantity: 1 }, 'sold-out-buyer');
  const results = await Promise.allSettled([
    waitlistService.joinWaitlist({ tierId: tier.id }, 'same-attendee'),
    waitlistService.joinWaitlist({ tierId: tier.id }, 'same-attendee'),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(
    results.filter((result) => result.status === 'rejected')[0].reason.code,
    'ALREADY_ON_WAITLIST'
  );
});

test('waitlist endpoints support joining, seeing an offer, and accepting it', async () => {
  const fixture = await createFixture();
  const { event, tier, bookingService, repository, clock } = fixture;
  const booking = await bookingService.bookTickets(
    { tierId: tier.id, quantity: 1 },
    'api-buyer'
  );
  const server = createApp({
    repository,
    tokenSecret: 'waitlist-api-test-secret-with-at-least-thirty-two-characters',
    clock,
  });
  const secret = 'waitlist-api-test-secret-with-at-least-thirty-two-characters';
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tokenFor = (id) => signToken({
    id,
    email: `${id}@example.test`,
    role: 'attendee',
  }, secret);
  const request = async (path, id, method = 'GET', body) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${tokenFor(id)}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };

  try {
    const join = await request('/api/waitlist', 'api-waiter', 'POST', { tierId: tier.id });
    assert.equal(join.status, 201);
    const preview = await request(
      `/api/bookings/${booking.reference}/refund-preview`,
      'api-buyer'
    );
    assert.equal(preview.status, 200);
    assert.equal(preview.data.refundCents, 0);
    const cancel = await request(
      `/api/bookings/${booking.reference}/cancel`,
      'api-buyer',
      'POST'
    );
    assert.equal(cancel.status, 200);
    const offers = await request('/api/waitlist/offers', 'api-waiter');
    assert.equal(offers.data.offers.length, 1);
    const accept = await request(
      `/api/waitlist/offers/${offers.data.offers[0].id}/accept`,
      'api-waiter',
      'POST'
    );
    assert.equal(accept.status, 200);
    assert.equal(accept.data.status, 'pending');
    assert.equal(accept.data.eventId, event.id);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
});

test('SQLite holds freed seats for an offer and passes expired seats on', async () => {
  let time = new Date('2027-01-01T12:00:00.000Z');
  const clock = createClock(() => time);
  const db = openDatabase(':memory:');
  try {
    const repository = createSqliteRepository(db);
    const eventService = createEventService(repository);
    const waitlistService = createWaitlistService(repository, { clock });
    const seatService = createSeatService(repository, waitlistService);
    const bookingService = createBookingService(
      repository,
      createMockPaymentGateway(),
      { clock, seatService }
    );
    const maintenance = createMaintenanceJob({
      repository,
      bookingService,
      waitlistService,
      clock,
    });
    const event = await eventService.createEvent({
      title: 'SQLite Waitlist Test',
      city: 'Lagos',
      startsAt: new Date(time.getTime() + 10 * DAY_MS).toISOString(),
    });
    const tier = await eventService.addTier(event.id, {
      name: 'General',
      capacity: 1,
      priceCents: 101,
    });
    const booking = await bookingService.bookTickets(
      { tierId: tier.id, quantity: 1 },
      'sqlite-buyer'
    );
    await waitlistService.joinWaitlist({ tierId: tier.id }, 'sqlite-waiter-a');
    await waitlistService.joinWaitlist({ tierId: tier.id }, 'sqlite-waiter-b');
    await bookingService.cancelBooking(booking.reference, 'sqlite-buyer');

    const [offerA] = await waitlistService.listOffers('sqlite-waiter-a');
    assert.ok(offerA);
    assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 0);
    time = new Date(time.getTime() + HOLD_MS + 1);
    await maintenance.run();

    const [offerB] = await waitlistService.listOffers('sqlite-waiter-b');
    assert.ok(offerB);
    assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 0);
    await assert.rejects(
      waitlistService.acceptOffer(offerA.id, 'sqlite-waiter-a'),
      (error) => error.code === 'OFFER_EXPIRED'
    );

    const acceptedBooking = await waitlistService.acceptOffer(offerB.id, 'sqlite-waiter-b');
    assert.equal(acceptedBooking.status, 'pending');
    assert.equal(acceptedBooking.quantity, 1);
    assert.equal((await repository.getTierById(tier.id)).seatsRemaining, 0);
    assert.deepEqual(await waitlistService.listOffers('sqlite-waiter-b'), []);
  } finally {
    db.close();
  }
});
