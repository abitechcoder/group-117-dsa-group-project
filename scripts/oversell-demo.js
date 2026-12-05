import { openDatabase } from '../src/db/connection.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';

const CONCURRENT_BUYERS = 50;

const db = openDatabase(':memory:');

try {
  const repository = createSqliteRepository(db);
  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, createMockPaymentGateway());

  const event = await eventService.createEvent(
    {
      title: 'Last Ticket Concert',
      city: 'Lagos',
      venue: 'Main Hall',
      startsAt: '2026-12-30T20:00:00Z',
    },
    'org-1'
  );

  const tier = await eventService.addTier(event.id, {
    name: 'Final Seat',
    priceCents: 500000,
    capacity: 1,
  });

  await eventService.publishEvent(event.id);

  const requests = Array.from({ length: CONCURRENT_BUYERS }, (_, index) =>
    bookingService
      .bookTickets(
        {
          tierId: tier.id,
          attendeeName: `Buyer ${index + 1}`,
          quantity: 1,
        },
        `buyer-${index + 1}`
      )
      .then((booking) => ({ ok: true, booking }))
      .catch((error) => ({ ok: false, error }))
  );

  const results = await Promise.all(requests);
  const succeeded = results.filter((r) => r.ok).length;
  const failed = results.length - succeeded;

  const { seatsBooked } = db
    .prepare('SELECT COALESCE(SUM(quantity), 0) AS seatsBooked FROM bookings WHERE tier_id = ?')
    .get(tier.id);
  const { sold } = db
    .prepare('SELECT sold FROM ticket_tiers WHERE id = ?')
    .get(tier.id);

  console.log(`Tier capacity: 1`);
  console.log(`Concurrent requests: ${CONCURRENT_BUYERS}`);
  console.log(`Bookings succeeded: ${succeeded}`);
  console.log(`Bookings failed: ${failed}`);
  console.log(`Seats booked in bookings table: ${seatsBooked}`);
  console.log(`ticket_tiers.sold column: ${sold}`);
} finally {
  db.close();
}
