import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_STATES,
  BOOKING_TRANSITIONS,
  canTransition,
  assertTransition,
} from '../src/domain/bookingStateMachine.js';
import { DomainError } from '../src/domain/errors.js';

const ALL_STATES = [
  BOOKING_STATES.PENDING,
  BOOKING_STATES.PAID,
  BOOKING_STATES.CANCELLED,
  BOOKING_STATES.REFUNDED,
  BOOKING_STATES.CHECKED_IN,
];

const ALLOWED_PAIRS = new Set([
  'pending->paid',
  'pending->cancelled',
  'paid->checked_in',
  'paid->refunded',
  'paid->cancelled',
]);

describe('bookingStateMachine', () => {
  it('defines the expected states and transition map as data', () => {
    assert.deepEqual(Object.values(BOOKING_STATES).sort(), [
      'cancelled',
      'checked_in',
      'paid',
      'pending',
      'refunded',
    ]);
    assert.deepEqual(BOOKING_TRANSITIONS.cancelled, []);
    assert.deepEqual(BOOKING_TRANSITIONS.refunded, []);
    assert.deepEqual(BOOKING_TRANSITIONS.checked_in, []);
  });

  for (const from of ALL_STATES) {
    for (const to of ALL_STATES) {
      const key = `${from}->${to}`;
      const isAllowed = ALLOWED_PAIRS.has(key);

      it(`${isAllowed ? 'allows' : 'rejects'} transition ${from} -> ${to}`, () => {
        assert.equal(canTransition(from, to), isAllowed);

        if (isAllowed) {
          assert.equal(assertTransition(from, to), to);
        } else {
          assert.throws(
            () => assertTransition(from, to),
            (err) => err instanceof DomainError && err.code === 'INVALID_TRANSITION'
          );
        }
      });
    }
  }

  it('rejects unknown or non-string states with INVALID_TRANSITION', () => {
    for (const [from, to] of [
      ['unknown', 'paid'],
      ['pending', 'unknown'],
      [null, 'paid'],
      ['pending', undefined],
    ]) {
      assert.equal(canTransition(from, to), false);
      assert.throws(
        () => assertTransition(from, to),
        (err) => err instanceof DomainError && err.code === 'INVALID_TRANSITION'
      );
    }
  });
});
