import { createClock } from '../lib/clock.js';

export const BOOKING_HOLD_MS = 10 * 60 * 1000;

export function createMaintenanceJob({
  repository,
  bookingService,
  waitlistService,
  clock = createClock(),
  bookingHoldMs = BOOKING_HOLD_MS,
}) {
  if (!repository || !bookingService || !waitlistService) {
    throw new TypeError('maintenance job requires repository, bookingService, and waitlistService.');
  }
  if (!Number.isSafeInteger(bookingHoldMs) || bookingHoldMs < 1) {
    throw new TypeError('bookingHoldMs must be a positive whole number.');
  }

  return {
    async run() {
      const now = clock.now();
      const cutoff = new Date(now.getTime() - bookingHoldMs).toISOString();
      const pendingBookings = await repository.listPendingBookingsBefore(cutoff);
      const expiredBookings = [];
      for (const booking of pendingBookings) {
        const expired = await bookingService.expireBooking(booking.id, cutoff);
        if (expired) expiredBookings.push(expired);
      }
      const expiredOffers = await waitlistService.expireOffers(now);
      const recoveredOffers = await waitlistService.processAvailableSeats();
      return { expiredBookings, expiredOffers, recoveredOffers };
    },
  };
}
