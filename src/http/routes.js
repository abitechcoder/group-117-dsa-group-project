import { DomainError } from '../domain/errors.js';

function requireUserId(req) {
  const raw = req.headers['x-user-id'];
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new DomainError('UNAUTHORIZED', 'x-user-id header is required.');
  }
  return raw.trim();
}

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
 * Registers Build 4 REST API routes onto the provided router.
 * @param {import('./router.js').Router} router
 * @param {{
 *   eventService: ReturnType<import('../services/eventService.js').createEventService>,
 *   bookingService: ReturnType<import('../services/bookingService.js').createBookingService>,
 *   sendJson: Function
 * }} deps
 */
export function registerApiRoutes(router, { eventService, bookingService, sendJson }) {
  router.post('/api/events', async ({ req, res, body }) => {
    const userId = requireUserId(req);
    const event = await eventService.createEvent(body, userId);
    sendJson(res, 201, event);
  });

  router.post('/api/events/:id/tiers', async ({ req, res, params, body }) => {
    requireUserId(req);
    const tier = await eventService.addTier(params.id, body);
    sendJson(res, 201, tier);
  });

  router.post('/api/events/:id/publish', async ({ req, res, params }) => {
    requireUserId(req);
    const event = await eventService.publishEvent(params.id);
    sendJson(res, 200, event);
  });

  router.post('/api/events/:id/unpublish', async ({ req, res, params }) => {
    requireUserId(req);
    const event = await eventService.unpublishEvent(params.id);
    sendJson(res, 200, event);
  });

  router.get('/api/events', async ({ res, query }) => {
    const { criteria, sortBy } = parseSearchQuery(query);
    const events = await eventService.searchEvents(criteria, sortBy);
    sendJson(res, 200, { events });
  });

  router.post('/api/bookings', async ({ req, res, body }) => {
    const userId = requireUserId(req);
    const booking = await bookingService.bookTickets(body, userId);
    sendJson(res, 201, booking);
  });

  router.post('/api/bookings/:reference/pay', async ({ req, res, params, body }) => {
    const userId = requireUserId(req);
    const booking = await bookingService.payBooking(params.reference, body, userId);
    sendJson(res, 200, booking);
  });

  router.post('/api/bookings/:reference/cancel', async ({ req, res, params }) => {
    const userId = requireUserId(req);
    const booking = await bookingService.cancelBooking(params.reference, userId);
    sendJson(res, 200, booking);
  });
}
