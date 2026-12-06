import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { DomainError } from '../src/domain/errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

test('refund policy covers every boundary and floors half-cent refunds', () => {
  const now = new Date('2027-01-01T12:00:00.000Z');
  const refundAt = (offsetMs) =>
    calculateRefund({ amountCents: 101, startsAt: new Date(now.getTime() + offsetMs), now });

  assert.equal(refundAt(7 * DAY_MS), 101);
  assert.equal(refundAt(6 * DAY_MS + 23 * 60 * 60 * 1000), 50);
  assert.equal(refundAt(2 * DAY_MS), 50);
  assert.equal(refundAt(2 * DAY_MS - 60 * 60 * 1000), 0);
  assert.equal(refundAt(1 * DAY_MS), 0);
});

test('refund policy rejects started events and invalid cent amounts', () => {
  const now = new Date('2027-01-01T12:00:00.000Z');
  assert.throws(
    () => calculateRefund({ amountCents: 101, startsAt: now, now }),
    (error) => error instanceof DomainError && error.code === 'EVENT_STARTED'
  );
  assert.throws(
    () => calculateRefund({ amountCents: 10.5, startsAt: new Date(now.getTime() + DAY_MS), now }),
    (error) => error instanceof DomainError && error.code === 'VALIDATION'
  );
});
