import { requireRole, requireUser } from './guards.js';
import { DomainError } from '../domain/errors.js';

function parseSearchQuery(query) {
  const rawMaxPrice = query.get('maxPriceCents');
  const maxPriceCents =
    rawMaxPrice === null || rawMaxPrice === '' ? undefined : Number(rawMaxPrice);

  const rawOnlyAvailable = query.get('onlyAvailable');
  let onlyAvailable;
  if (rawOnlyAvailable === 'true') {
    onlyAvailable = true;
  } else if (rawOnlyAvailable === 'false') {
    onlyAvailable = false;
  } else if (rawOnlyAvailable !== null && rawOnlyAvailable !== '') {
    throw new DomainError('VALIDATION', 'onlyAvailable must be "true" or "false".');
  }

  const criteria = {
    q: query.get('q') ?? undefined,
    city: query.get('city') ?? undefined,
    from: query.get('from') ?? undefined,
    to: query.get('to') ?? undefined,
    maxPriceCents,
    onlyAvailable,
  };

  const sortBy = query.get('sortBy') || 'date';
  return { criteria, sortBy };
}

/**
 * Registers the authenticated event and booking API routes.
 * @param {import('./router.js').Router} router
 * @param {{
 *   eventService: ReturnType<import('../services/eventService.js').createEventService>,
 *   bookingService: ReturnType<import('../services/bookingService.js').createBookingService>,
 *   sendJson: Function,
 *   tokenSecret: string
 * }} deps
 */
export function registerApiRoutes(
  router,
  { eventService, bookingService, waitlistService, checkinService, checkinLimiter, sendJson, tokenSecret }
) {
  router.post('/api/events', async ({ req, res, body }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'organizer');
    const event = await eventService.createEvent(body, user.sub);
    sendJson(res, 201, event);
  });

  router.post('/api/events/:id/tiers', async ({ req, res, params, body }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'organizer');
    const tier = await eventService.addTier(params.id, body, user.sub);
    sendJson(res, 201, tier);
  });

  router.post('/api/events/:id/publish', async ({ req, res, params }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'organizer');
    const event = await eventService.publishEvent(params.id, user.sub);
    sendJson(res, 200, event);
  });

  router.post('/api/events/:id/unpublish', async ({ req, res, params }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'organizer');
    const event = await eventService.unpublishEvent(params.id, user.sub);
    sendJson(res, 200, event);
  });

  router.get('/api/events/mine', async ({ req, res }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'organizer');
    const events = await eventService.listOrganizerEvents(user.sub);
    sendJson(res, 200, { events });
  });

  router.get('/api/events/:id', async ({ res, params }) => {
    const event = await eventService.getPublishedEvent(params.id);
    sendJson(res, 200, event);
  });

  router.get('/api/events', async ({ res, query }) => {
    const { criteria, sortBy } = parseSearchQuery(query);
    const events = await eventService.searchEvents(criteria, sortBy);
    sendJson(res, 200, { events });
  });

  router.post('/api/bookings', async ({ req, res, body }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const booking = await bookingService.bookTickets(body, user.sub);
    sendJson(res, 201, booking);
  });

  router.get('/api/bookings', async ({ req, res }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const bookings = await bookingService.listBookings(user.sub);
    sendJson(res, 200, { bookings });
  });

  router.get('/api/bookings/:reference', async ({ req, res, params }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const booking = await bookingService.getBooking(params.reference, user.sub);
    sendJson(res, 200, booking);
  });

  router.post('/api/bookings/:reference/pay', async ({ req, res, params, body }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const booking = await bookingService.payBooking(params.reference, body, user.sub);
    sendJson(res, 200, booking);
  });

  router.post('/api/bookings/:reference/cancel', async ({ req, res, params }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const booking = await bookingService.cancelBooking(params.reference, user.sub);
    sendJson(res, 200, booking);
  });

  router.get('/api/bookings/:reference/refund-preview', async ({ req, res, params }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const preview = await bookingService.previewCancellation(params.reference, user.sub);
    sendJson(res, 200, preview);
  });

  router.post('/api/waitlist', async ({ req, res, body }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const entry = await waitlistService.joinWaitlist(body, user.sub);
    sendJson(res, 201, entry);
  });

  router.get('/api/waitlist/offers', async ({ req, res }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const offers = await waitlistService.listOffers(user.sub);
    sendJson(res, 200, { offers });
  });

  router.post('/api/waitlist/offers/:id/accept', async ({ req, res, params }) => {
    const user = requireRole(requireUser(req, tokenSecret), 'attendee');
    const booking = await waitlistService.acceptOffer(params.id, user.sub);
    sendJson(res, 200, booking);
  });

  router.post('/api/checkin', async ({ req, res, body }) => {
    if (checkinLimiter) checkinLimiter.assertAllowed(req, res);
    const user = requireRole(requireUser(req, tokenSecret), 'staff');
    const result = await checkinService.checkIn(body, user.sub);
    sendJson(res, 200, result);
  });
}
