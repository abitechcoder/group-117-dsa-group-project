import { BOOKING_STATES, assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { calculateRefund } from '../domain/refundPolicy.js';
import { createClock } from '../lib/clock.js';
import { newId, newReference } from '../domain/ids.js';
import { signTicketToken } from '../lib/ticketToken.js';

const MIN_BOOKING_QUANTITY = 1;
const MAX_BOOKING_QUANTITY = 10;
const BOOKING_HOLD_MS = 10 * 60 * 1000;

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
export function createBookingService(repository, paymentGateway, {
  clock = createClock(),
  seatService,
  ticketSecret,
} = {}) {
  if (!repository) {
    throw new TypeError('bookingService requires a repository.');
  }
  if (!paymentGateway) {
    throw new TypeError('bookingService requires a paymentGateway.');
  }

  function withTicketToken(booking) {
    if (
      !booking ||
      booking.status !== BOOKING_STATES.PAID ||
      typeof ticketSecret !== 'string' ||
      ticketSecret.length < 32
    ) {
      return booking;
    }
    const nowSeconds = Math.floor(clock.now().getTime() / 1000);
    return {
      ...booking,
      ticketToken: signTicketToken(booking.reference, ticketSecret, { now: nowSeconds }),
    };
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

      const tierForPrice = await repository.getTierById(tierId);
      if (!tierForPrice) {
        throw new DomainError('NOT_FOUND', `Tier "${tierId}" was not found.`);
      }
      const totalCents = tierForPrice.priceCents * quantity;
      if (!Number.isSafeInteger(totalCents)) {
        throw new DomainError('VALIDATION', 'Booking total must be a whole safe integer in cents.');
      }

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
        refundCents: 0,
        status: BOOKING_STATES.PENDING,
        createdAt: clock.now().toISOString(),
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

      if (
        booking.status === BOOKING_STATES.CANCELLED &&
        booking.cancellationReason === 'hold_expired'
      ) {
        throw new DomainError('BOOKING_EXPIRED', 'This unpaid booking has expired.');
      }
      if (
        booking.status === BOOKING_STATES.PENDING &&
        clock.now().getTime() - Date.parse(booking.createdAt) > BOOKING_HOLD_MS
      ) {
        throw new DomainError('BOOKING_EXPIRED', 'This unpaid booking has expired.');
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

      const updated = await repository.updateBooking({
        ...booking,
        status: BOOKING_STATES.PAID,
        paidAt: clock.now().toISOString(),
        paymentId: chargeResult.transactionId,
      });
      return withTicketToken(updated);
    },

    async previewCancellation(reference, userId) {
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
        const event = await repository.getEventById(booking.eventId);
        if (!event) throw new DomainError('NOT_FOUND', `Event "${booking.eventId}" was not found.`);
        return {
          reference: booking.reference,
          status: booking.status,
          refundCents: calculateRefund({
            amountCents: booking.totalCents,
            startsAt: event.startsAt,
            now: clock.now(),
          }),
        };
      }
      if (booking.status === BOOKING_STATES.PENDING) {
        return { reference: booking.reference, status: booking.status, refundCents: 0 };
      }
      throw new DomainError('INVALID_TRANSITION', `Cannot cancel a ${booking.status} booking.`);
    },

    async cancelBooking(reference, userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      const normalizedRef = requireNonEmptyString(reference, 'reference').toUpperCase();
      const booking = await repository.getBookingByReference(normalizedRef);
      if (!booking || booking.userId !== callerId) {
        throw new DomainError('NOT_FOUND', `Booking "${normalizedRef}" was not found.`);
      }

      let nextStatus;
      let refundCents = 0;
      if (booking.status === BOOKING_STATES.PAID) {
        assertTransition(booking.status, BOOKING_STATES.REFUNDED);
        const event = await repository.getEventById(booking.eventId);
        if (!event) throw new DomainError('NOT_FOUND', `Event "${booking.eventId}" was not found.`);
        refundCents = calculateRefund({
          amountCents: booking.totalCents,
          startsAt: event.startsAt,
          now: clock.now(),
        });
        const refund = await paymentGateway.refund({
          amountCents: refundCents,
          reference: booking.reference,
          paymentId: booking.paymentId,
        });
        if (!refund.ok) {
          throw new DomainError('PAYMENT_REFUND_FAILED', 'The refund could not be processed.');
        }
        nextStatus = BOOKING_STATES.REFUNDED;
      } else if (booking.status === BOOKING_STATES.PENDING) {
        assertTransition(booking.status, BOOKING_STATES.CANCELLED);
        nextStatus = BOOKING_STATES.CANCELLED;
      } else {
        assertTransition(booking.status, BOOKING_STATES.CANCELLED);
      }

      const cancelled = await repository.transitionBookingAndReleaseSeats({
        ...booking,
        status: nextStatus,
        refundCents,
        cancelledAt: clock.now().toISOString(),
        cancellationReason: null,
      }, booking.status);
      if (!cancelled) {
        throw new DomainError('INVALID_TRANSITION', 'This booking has already changed state.');
      }
      if (seatService) await seatService.offerFreedSeats(booking.tierId);
      return cancelled;
    },

    async expireBooking(bookingId, cutoff) {
      const booking = await repository.getBookingById(bookingId);
      if (
        !booking ||
        booking.status !== BOOKING_STATES.PENDING ||
        booking.createdAt >= cutoff
      ) {
        return null;
      }
      assertTransition(booking.status, BOOKING_STATES.CANCELLED);
      const expired = await repository.transitionBookingAndReleaseSeats({
        ...booking,
        status: BOOKING_STATES.CANCELLED,
        refundCents: 0,
        cancelledAt: clock.now().toISOString(),
        cancellationReason: 'hold_expired',
      }, BOOKING_STATES.PENDING);
      if (expired && seatService) await seatService.offerFreedSeats(booking.tierId);
      return expired;
    },

    async getBooking(reference, userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      const normalizedRef = requireNonEmptyString(reference, 'reference').toUpperCase();
      const booking = await repository.getBookingByReference(normalizedRef);
      if (!booking || booking.userId !== callerId) {
        throw new DomainError('NOT_FOUND', `Booking "${normalizedRef}" was not found.`);
      }
      return withTicketToken(booking);
    },

    async listBookings(userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      const bookings = await repository.listBookingsByUserId(callerId);
      return Promise.all(bookings.map(async (booking) => {
        const event = await repository.getEventById(booking.eventId);
        return withTicketToken({ ...booking, eventTitle: event?.title ?? 'Event' });
      }));
    },
  };
}
