import test from 'node:test';
import assert from 'node:assert/strict';

import { DomainError } from '../src/domain/errors.js';
import {
  addTier,
  createEvent,
  createStore,
  listEventSummaries,
  publishEvent,
  unpublishEvent,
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

test('Publish requires a tier and publishes a draft', () => {
  const store = createStore();
  const event = createDraftEvent(store);
  addTier(store, { eventId: event.id, name: 'General', priceCents: 100, capacity: 10 });

  const published = publishEvent(store, event.id);
  assert.equal(published.status, 'PUBLISHED');
  assert.equal(listEventSummaries(store).length, 1);
});

test('Publishing a tierless event is INVALID_STATE', () => {
  const store = createStore();
  const event = createDraftEvent(store);
  assertDomainError('INVALID_STATE', () => publishEvent(store, event.id));
  assert.equal(event.published, false);
});

test('Unpublishing hides an event from the public list', () => {
  const store = createStore();
  const event = createDraftEvent(store);
  addTier(store, { eventId: event.id, name: 'General', priceCents: 100, capacity: 10 });
  publishEvent(store, event.id);

  unpublishEvent(store, event.id);
  assert.equal(event.status, 'DRAFT');
  assert.equal(listEventSummaries(store).length, 0);
  assert.equal(listEventSummaries(store, { publishedOnly: false }).length, 1);
});
