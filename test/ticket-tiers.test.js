import test from 'node:test';
import assert from 'node:assert/strict';

import { DomainError } from '../src/domain/errors.js';
import { addTier, createEvent, createStore } from '../src/domain/inventory.js';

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

test('addTier saves a tier with 0 sold and full capacity', () => {
  const store = createStore();
  const event = createDraftEvent(store);
  const tier = addTier(store, {
    eventId: event.id,
    name: 'General',
    priceCents: 500000,
    capacity: 100,
  });

  assert.equal(tier.priceCents, 500000);
  assert.equal(tier.capacity, 100);
  assert.equal(tier.seatsRemaining, 100);
});

test('Fractional price or capacity below 1 is VALIDATION', () => {
  const store = createStore();
  const event = createDraftEvent(store);

  assertDomainError('VALIDATION', () =>
    addTier(store, { eventId: event.id, name: 'Bad', priceCents: 12.5, capacity: 10 })
  );
  assertDomainError('VALIDATION', () =>
    addTier(store, { eventId: event.id, name: 'Bad', priceCents: 100, capacity: 0 })
  );
});

test('Unknown event id is NOT_FOUND', () => {
  const store = createStore();
  assertDomainError('NOT_FOUND', () =>
    addTier(store, {
      eventId: 'missing',
      name: 'General',
      priceCents: 500000,
      capacity: 100,
    })
  );
});
