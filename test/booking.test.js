import test from 'node:test';
import assert from 'node:assert/strict';

import { DomainError } from '../src/domain/errors.js';
import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
} from '../src/domain/inventory.js';

function assertDomainError(code, fn) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof DomainError);
    assert.equal(error.code, code);
    return true;
  });
}

function createDraftEvent(store) {
  return createEvent(store, {
    title: 'Test Event',
    city: 'Lagos',
    venue: 'Test Hall',
    startsAt: '2026-12-05T17:00:00Z',
  });
}

test('Two tickets create a pending booking and leave one seat', () => {
  const store = createStore();
  const event = createDraftEvent(store);
  const tier = addTier(store, {
    eventId: event.id,
    name: 'General',
    priceCents: 500,
    capacity: 3,
  });
  const booking = bookTickets(store, { tierId: tier.id, attendeeName: 'Ada', quantity: 2 });

  assert.equal(booking.status, 'PENDING');
  assert.equal(booking.quantity, 2);
  assert.equal(booking.totalCents, 1000);
  assert.equal(tier.seatsRemaining, 1);
});

test('Sold out is rejected without changing anything', () => {
  const store = createStore();
  const event = createDraftEvent(store);
  const tier = addTier(store, {
    eventId: event.id,
    name: 'General',
    priceCents: 500,
    capacity: 1,
  });
  const before = tier.seatsRemaining;

  assertDomainError('SOLD_OUT', () =>
    bookTickets(store, { tierId: tier.id, attendeeName: 'Bayo', quantity: 2 })
  );
  assert.equal(tier.seatsRemaining, before);
  assert.equal(store.bookings.size, 0);
});

test('Quantity 0, negative, fractional or over 10 is VALIDATION', () => {
  const store = createStore();
  const event = createDraftEvent(store);
  const tier = addTier(store, {
    eventId: event.id,
    name: 'General',
    priceCents: 500,
    capacity: 20,
  });

  for (const quantity of [0, -1, 1.5, 11]) {
    assertDomainError('VALIDATION', () =>
      bookTickets(store, { tierId: tier.id, attendeeName: 'Ada', quantity })
    );
  }
});

test('Cancellation and repeated cancellation retain DomainError codes', () => {
  const store = createStore();
  const event = createDraftEvent(store);
  const tier = addTier(store, {
    eventId: event.id,
    name: 'General',
    priceCents: 500,
    capacity: 2,
  });
  const booking = bookTickets(store, { tierId: tier.id, attendeeName: 'Ada', quantity: 1 });
  cancelBooking(store, booking.id);

  assertDomainError('ALREADY_CANCELLED', () => cancelBooking(store, booking.id));
  assertDomainError('NOT_FOUND', () => cancelBooking(store, 'missing'));
});
