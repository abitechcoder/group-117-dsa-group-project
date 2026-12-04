import { DomainError } from './errors.js';

/**
 * Valid booking lifecycle states.
 */
export const BOOKING_STATES = Object.freeze({
  PENDING: 'pending',
  PAID: 'paid',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
  CHECKED_IN: 'checked_in',
});

/**
 * Allowed state transitions as data.
 * Terminal states (cancelled, refunded, checked_in) have no outgoing transitions.
 */
export const BOOKING_TRANSITIONS = Object.freeze({
  [BOOKING_STATES.PENDING]: Object.freeze([
    BOOKING_STATES.PAID,
    BOOKING_STATES.CANCELLED,
  ]),
  [BOOKING_STATES.PAID]: Object.freeze([
    BOOKING_STATES.CHECKED_IN,
    BOOKING_STATES.REFUNDED,
    BOOKING_STATES.CANCELLED,
  ]),
  [BOOKING_STATES.CANCELLED]: Object.freeze([]),
  [BOOKING_STATES.REFUNDED]: Object.freeze([]),
  [BOOKING_STATES.CHECKED_IN]: Object.freeze([]),
});

/**
 * Returns true when transitioning from `fromState` to `toState` is permitted.
 * @param {string} fromState
 * @param {string} toState
 * @returns {boolean}
 */
export function canTransition(fromState, toState) {
  if (typeof fromState !== 'string' || typeof toState !== 'string') {
    return false;
  }
  if (!Object.hasOwn(BOOKING_TRANSITIONS, fromState)) {
    return false;
  }
  return BOOKING_TRANSITIONS[fromState].includes(toState);
}

/**
 * Asserts that transitioning from `fromState` to `toState` is permitted.
 * Throws a DomainError with code INVALID_TRANSITION otherwise.
 * @param {string} fromState
 * @param {string} toState
 * @returns {string} The target state when valid.
 */
export function assertTransition(fromState, toState) {
  if (!canTransition(fromState, toState)) {
    throw new DomainError(
      'INVALID_TRANSITION',
      `Cannot transition booking from "${String(fromState)}" to "${String(toState)}".`,
      { fromState, toState }
    );
  }
  return toState;
}
