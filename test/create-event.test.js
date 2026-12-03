import test from 'node:test';
import assert from 'node:assert/strict';

import { DomainError } from '../src/domain/errors.js';
import { createEvent, createStore, listEventSummaries } from '../src/domain/inventory.js';

function assertDomainError(code, fn) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof DomainError);
    assert.equal(error.code, code);
    return true;
  });
}

test('Create event saves a draft with a new id', () => {
  const store = createStore();
  const event = createEvent(store, {
    title: 'Lagos Tech Meetup',
    city: 'Lagos',
    venue: 'Test Hall',
    startsAt: '2026-12-05T17:00:00Z',
  });

  assert.equal(event.status, 'DRAFT');
  assert.equal(event.published, false);
  assert.equal(store.events.get(event.id), event);
  assert.notEqual(event.id, '');
  assert.deepEqual(listEventSummaries(store), []);
});

test('Missing title or city is VALIDATION and saves nothing', () => {
  for (const input of [
    { city: 'Lagos', startsAt: '2026-12-05T17:00:00Z' },
    { title: 'Event', startsAt: '2026-12-05T17:00:00Z' },
  ]) {
    const store = createStore();
    assertDomainError('VALIDATION', () => createEvent(store, input));
    assert.equal(store.events.size, 0);
  }
});

test('A date that is not real is VALIDATION and saves nothing', () => {
  const store = createStore();
  assertDomainError('VALIDATION', () =>
    createEvent(store, {
      title: 'Event',
      city: 'Lagos',
      startsAt: '2026-02-30T17:00:00Z',
    })
  );
  assert.equal(store.events.size, 0);
});

test('A missing date is VALIDATION and saves nothing', () => {
  const store = createStore();
  assertDomainError('VALIDATION', () =>
    createEvent(store, { title: 'Event', city: 'Lagos' })
  );
  assert.equal(store.events.size, 0);
});
