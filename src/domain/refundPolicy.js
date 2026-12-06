import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function toTime(value, fieldName) {
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(time)) {
    throw new DomainError('VALIDATION', `${fieldName} must be a valid date.`);
  }
  return time;
}

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'amountCents must be a non-negative whole number.');
  }

  const startTime = toTime(startsAt, 'startsAt');
  const nowTime = toTime(now, 'now');
  const remainingMs = startTime - nowTime;
  if (remainingMs <= 0) {
    throw new DomainError('EVENT_STARTED', 'The event has already started.');
  }

  if (remainingMs >= 7 * DAY_MS) return amountCents;
  if (remainingMs >= 2 * DAY_MS) return Math.floor(amountCents * 0.5);
  return 0;
}
