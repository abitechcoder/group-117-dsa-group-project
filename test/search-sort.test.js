import test from 'node:test';
import assert from 'node:assert/strict';

import { DomainError } from '../src/domain/errors.js';
import { filterEvents, searchEvents, sortEvents } from '../src/domain/eventSearch.js';
import { mergeSort } from '../src/domain/sorting.js';

function assertDomainError(code, fn) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof DomainError);
    assert.equal(error.code, code);
    return true;
  });
}

test('q matches title or venue ignoring case', () => {
  const summaries = [
    { id: '1', title: 'Lagos Tech Meetup', venue: 'Convention Hall', city: 'Lagos' },
    { id: '2', title: 'Abuja Jazz Night', venue: 'Blue Hall', city: 'Abuja' },
  ];
  assert.deepEqual(filterEvents(summaries, { q: 'jAZz' }).map((event) => event.id), ['2']);
});

test('City filtering is exact and ignores case', () => {
  const summaries = [
    { id: '1', title: 'A', city: 'Lagos' },
    { id: '2', title: 'B', city: 'Abuja' },
  ];
  assert.deepEqual(filterEvents(summaries, { city: 'lagos' }).map((event) => event.id), ['1']);
});

test('Max price keeps cheapest eligible tiers and sorts by price', () => {
  const summaries = [
    { id: '1', title: 'C', tiers: [{ priceCents: 900 }] },
    { id: '2', title: 'A', tiers: [{ priceCents: 500 }] },
    { id: '3', title: 'B', tiers: [{ priceCents: 700 }] },
    { id: '4', title: 'No tiers', tiers: [] },
  ];
  const result = searchEvents(summaries, { maxPriceCents: 700 }, 'price');
  assert.deepEqual(result.map((event) => event.id), ['2', '3']);
});

test('Date sort is earliest first and title-breaks same-day ties', () => {
  const summaries = [
    { id: '3', title: 'Bravo', startsAt: '2026-12-05T17:00:00Z' },
    { id: '1', title: 'Alpha', startsAt: '2026-12-05T09:00:00Z' },
    { id: '2', title: 'Later', startsAt: '2026-12-06T09:00:00Z' },
  ];
  assert.deepEqual(sortEvents(summaries, 'date').map((event) => event.title), [
    'Alpha',
    'Bravo',
    'Later',
  ]);
});

test('Date-only to includes events later on that day', () => {
  const summaries = [
    { id: '1', title: 'Event', startsAt: '2026-12-05T17:00:00Z' },
  ];
  assert.equal(filterEvents(summaries, { to: '2026-12-05' }).length, 1);
});

test('Bad date, fractional price, and unknown sort are VALIDATION', () => {
  assertDomainError('VALIDATION', () => filterEvents([], { from: '2026-02-30' }));
  assertDomainError('VALIDATION', () => filterEvents([], { maxPriceCents: 100.5 }));
  assertDomainError('VALIDATION', () => sortEvents([], 'name'));
});

test('Sorting, filtering and searching do not mutate the original list', () => {
  const summaries = [
    { id: '2', title: 'B', startsAt: '2026-12-06T10:00:00Z', tiers: [{ priceCents: 200 }] },
    { id: '1', title: 'A', startsAt: '2026-12-05T10:00:00Z', tiers: [{ priceCents: 100 }] },
  ];
  const snapshot = structuredClone(summaries);

  filterEvents(summaries, { city: 'lagos' });
  sortEvents(summaries, 'price');
  searchEvents(summaries, {}, 'date');

  assert.deepEqual(summaries, snapshot);
});

test('Merge sort is stable and returns a new array', () => {
  const original = [
    { id: 'a', rank: 1 },
    { id: 'b', rank: 1 },
  ];
  const sorted = mergeSort(original, (left, right) => left.rank - right.rank);

  assert.notEqual(sorted, original);
  assert.deepEqual(sorted.map((item) => item.id), ['a', 'b']);
  assert.deepEqual(original.map((item) => item.id), ['a', 'b']);
});

test('Empty search and sort results are valid', () => {
  assert.deepEqual(filterEvents([], {}), []);
  assert.deepEqual(sortEvents([], 'availability'), []);
  assert.deepEqual(searchEvents([], {}, 'price'), []);
});

test('Availability sort puts most seats left first', () => {
  const summaries = [
    { id: '1', title: 'A', tiers: [{ seatsRemaining: 2 }] },
    { id: '2', title: 'B', tiers: [{ seatsRemaining: 8 }] },
  ];
  assert.deepEqual(sortEvents(summaries, 'availability').map((event) => event.id), ['2', '1']);
});
