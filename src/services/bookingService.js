import { BOOKING_STATES, assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';

const MIN_BOOKING_QUANTITY = 1;
const MAX_BOOKING_QUANTITY = 10;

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

function requireSafeInt(value, fieldName, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new DomainError(
      'VALIDATION',
      `${fieldName} must be an integer between ${min} and ${max}.`
    );
  }
  return value;
}

async function generateUniqueReference(repository) {
  let reference = newReference();
  while (await repository.getBookingByReference(reference)) {
    reference = newReference();
  }
  return reference;
}

/**
 * Creates the booking service with injected repository and payment gateway.
 * @param {ReturnType<import('../repositories/memory.js').createMemoryRepository>} repository
 * @param {ReturnType<import('../lib/mockPaymentGateway.js').createMockPaymentGateway>} paymentGateway
 */
export function createBookingService(repository, paymentGateway) {
  if (!repository) {
    throw new TypeError('bookingService requires a repository.');
  }
  if (!paymentGateway) {
    throw new TypeError('bookingService requires a paymentGateway.');
  }

  return {
    async bookTickets(input, userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      assertObject(input, 'Booking input');

      const tierId = requireNonEmptyString(input.tierId, 'tierId');
      const attendeeName =
        input.attendeeName === undefined
          ? callerId
          : requireNonEmptyString(input.attendeeName, 'attendeeName');
      const quantity = requireSafeInt(input.quantity, 'quantity', {
        min: MIN_BOOKING_QUANTITY,
        max: MAX_BOOKING_QUANTITY,
      });

      const reservation = await repository.reserveSeats(tierId, quantity);
      if (!reservation) {
        throw new DomainError('NOT_FOUND', `Tier "${tierId}" was not found.`);
      }

      const { reserved, tier } = reservation;
      if (!reserved) {
        throw new DomainError(
          'SOLD_OUT',
          `Not enough seats in tier "${tier.name}": requested ${quantity}, remaining ${tier.seatsRemaining}.`
        );
      }

      const reference = await generateUniqueReference(repository);
      const totalCents = tier.priceCents * quantity;

      const booking = {
        id: newId(),
        reference,
        userId: callerId,
        eventId: tier.eventId,
        tierId: tier.id,
        attendeeName,
        quantity,
        unitPriceCents: tier.priceCents,
        totalCents,
        status: BOOKING_STATES.PENDING,
        createdAt: new Date().toISOString(),
        paidAt: null,
        cancelledAt: null,
      };

      return repository.createBooking(booking);
    },

    async payBooking(reference, paymentInput = {}, userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      const normalizedRef = requireNonEmptyString(reference, 'reference').toUpperCase();

      const booking = await repository.getBookingByReference(normalizedRef);
      if (!booking) {
        throw new DomainError('NOT_FOUND', `Booking "${normalizedRef}" was not found.`);
      }

      if (booking.userId !== callerId) {
        throw new DomainError('NOT_FOUND', `Booking "${normalizedRef}" was not found.`);
      }

      assertTransition(booking.status, BOOKING_STATES.PAID);

      const safeInput =
        paymentInput && typeof paymentInput === 'object' && !Array.isArray(paymentInput)
          ? paymentInput
          : {};

      const chargeResult = await paymentGateway.charge({
        amountCents: booking.totalCents,
        reference: booking.reference,
        outcome: safeInput.outcome,
        decline: safeInput.decline,
      });

      if (!chargeResult.ok) {
        throw new DomainError(
          'PAYMENT_DECLINED',
          chargeResult.message || 'Payment was declined.'
        );
      }

      return repository.updateBooking({
        ...booking,
        status: BOOKING_STATES.PAID,
        paidAt: new Date().toISOString(),
        paymentId: chargeResult.transactionId,
      });
    },

    async cancelBooking(reference, userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      const normalizedRef = requireNonEmptyString(reference, 'reference').toUpperCase();

      const booking = await repository.getBookingByReference(normalizedRef);
      if (!booking) {
        throw new DomainError('NOT_FOUND', `Booking "${normalizedRef}" was not found.`);
      }

      if (booking.userId !== callerId) {
        throw new DomainError('NOT_FOUND', `Booking "${normalizedRef}" was not found.`);
      }

      if (booking.status === BOOKING_STATES.PAID) {
        throw new DomainError(
          'INVALID_TRANSITION',
          'Paid bookings cannot be cancelled yet.'
        );
      }

      assertTransition(booking.status, BOOKING_STATES.CANCELLED);

      const releasedTier = await repository.releaseSeats(booking.tierId, booking.quantity);
      if (!releasedTier) {
        throw new DomainError('NOT_FOUND', `Tier "${booking.tierId}" was not found.`);
      }

      return repository.updateBooking({
        ...booking,
        status: BOOKING_STATES.CANCELLED,
        cancelledAt: new Date().toISOString(),
      });
    },

    async getBooking(reference, userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      const normalizedRef = requireNonEmptyString(reference, 'reference').toUpperCase();
      const booking = await repository.getBookingByReference(normalizedRef);
      if (!booking || booking.userId !== callerId) {
        throw new DomainError('NOT_FOUND', `Booking "${normalizedRef}" was not found.`);
      }
      return booking;
    },

    async listBookings(userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      const bookings = await repository.listBookingsByUserId(callerId);
      return Promise.all(bookings.map(async (booking) => {
        const event = await repository.getEventById(booking.eventId);
        return { ...booking, eventTitle: event?.title ?? 'Event' };
      }));
    },
  };
}
