import { BOOKING_STATES } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { createClock } from '../lib/clock.js';
import { verifyTicketToken } from '../lib/ticketToken.js';

function assertObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('VALIDATION', `${label} must be an object.`);
  }
}

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new DomainError('VALIDATION', `${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

/**
 * Creates the staff check-in service using atomic repository check-in.
 * @param {ReturnType<import('../repositories/memory.js').createMemoryRepository>} repository
 * @param {{ clock?: ReturnType<import('../lib/clock.js').createClock>, ticketSecret?: string }} [options]
 */
export function createCheckinService(
  repository,
  { clock = createClock(), ticketSecret } = {}
) {
  if (!repository) {
    throw new TypeError('checkinService requires a repository.');
  }

  return {
    async checkIn(input, staffUserId) {
      const staffId = requireNonEmptyString(staffUserId, 'staffUserId');
      assertObject(input, 'Check-in input');

      const rawToken = input.token ?? input.code;
      if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
        throw new DomainError('INVALID', 'Ticket code is invalid.');
      }

      const eventId =
        input.eventId !== undefined && input.eventId !== null && String(input.eventId).trim() !== ''
          ? requireNonEmptyString(input.eventId, 'eventId')
          : null;

      const secret = ticketSecret ?? process.env.TICKET_SECRET;
      const claims = verifyTicketToken(rawToken, secret);
      const nowIso = clock.now().toISOString();

      const result = await repository.checkInBooking(claims.ref, nowIso, staffId, eventId);

      if (result.checkedIn) {
        return {
          admitted: true,
          reference: result.booking.reference,
          eventId: result.booking.eventId,
          quantity: result.booking.quantity,
          checkedInAt: result.booking.checkedInAt,
          booking: result.booking,
        };
      }

      const existing = result.booking;
      if (!existing) {
        throw new DomainError('NOT_FOUND', `Booking "${claims.ref}" was not found.`);
      }

      if (eventId && existing.eventId !== eventId) {
        throw new DomainError('WRONG_EVENT', 'This ticket is for a different event.');
      }

      if (existing.status === BOOKING_STATES.CHECKED_IN) {
        throw new DomainError(
          'ALREADY_CHECKED_IN',
          `Ticket already checked in at ${existing.checkedInAt}.`,
          { checkedInAt: existing.checkedInAt }
        );
      }

      if (
        existing.status === BOOKING_STATES.CANCELLED ||
        existing.status === BOOKING_STATES.REFUNDED
      ) {
        throw new DomainError(
          'INVALID_STATE',
          `Booking "${existing.reference}" is ${existing.status} and cannot be checked in.`
        );
      }

      throw new DomainError(
        'INVALID_STATE',
        `Booking "${existing.reference}" has status "${existing.status}" and cannot be checked in.`
      );
    },
  };
}
