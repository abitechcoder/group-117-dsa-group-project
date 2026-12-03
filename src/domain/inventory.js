import { DomainError } from './errors.js';
import { newId, newReference } from './ids.js';
import { Queue } from './waitlistQueue.js';

const MIN_BOOKING_QUANTITY = 1;
const MAX_BOOKING_QUANTITY = 10;

function assertStore(store) {
  if (
    !store ||
    !(store.events instanceof Map) ||
    !(store.tiers instanceof Map) ||
    !(store.bookings instanceof Map) ||
    !(store.bookingsByReference instanceof Map) ||
    !(store.waitlists instanceof Map)
  ) {
    throw new DomainError('VALIDATION', 'A valid store created by createStore() is required.');
  }
}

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

function assertIsoDate(value, fieldName) {
  const calendarMatch = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
  if (calendarMatch) {
    const [, year, month, day] = calendarMatch;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      date.getUTCFullYear() !== Number(year) ||
      date.getUTCMonth() !== Number(month) - 1 ||
      date.getUTCDate() !== Number(day)
    ) {
      throw new DomainError('VALIDATION', `${fieldName} must be a real ISO date.`);
    }
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  if (!value.includes('T') || Number.isNaN(Date.parse(value))) {
    throw new DomainError('VALIDATION', `${fieldName} must be a real ISO date.`);
  }
  return value;
}

function generateUniqueReference(bookingsByReference) {
  let reference = newReference();
  while (bookingsByReference.has(reference)) {
    reference = newReference();
  }
  return reference;
}

/**
 * Creates a fresh in-memory inventory store.
 * @returns {{ events: Map, tiers: Map, bookings: Map, bookingsByReference: Map, waitlists: Map }}
 */
export function createStore() {
  return {
    events: new Map(),
    tiers: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map(),
  };
}

/**
 * Creates an event in the store.
 * @param {ReturnType<typeof createStore>} store
 * @param {{ title: string, venue?: string, startsAt?: string }} input
 */
export function createEvent(store, input) {
  assertStore(store);
  assertObject(input, 'Event input');

  const title = requireNonEmptyString(input.title, 'title');
  const city = requireNonEmptyString(input.city, 'city');
  const venue = input.venue === undefined ? null : requireNonEmptyString(input.venue, 'venue');
  const rawDate = input.startsAt ?? input.date;
  if (rawDate === undefined) {
    throw new DomainError('VALIDATION', 'startsAt must be a real ISO date.');
  }
  const startsAt = requireNonEmptyString(rawDate, 'startsAt');
  assertIsoDate(startsAt, 'startsAt');

  const event = {
    id: newId(),
    title,
    city,
    venue,
    startsAt,
    tierIds: [],
    status: 'DRAFT',
    published: false,
    publishedAt: null,
    createdAt: new Date().toISOString(),
  };

  store.events.set(event.id, event);
  return event;
}

/**
 * Adds a ticket tier to an existing event.
 * Money is stored as whole cents (never decimals).
 * @param {ReturnType<typeof createStore>} store
 * @param {{ eventId: string, name: string, priceCents: number, capacity: number }} input
 */
export function addTier(store, input) {
  assertStore(store);
  assertObject(input, 'Tier input');

  const eventId = requireNonEmptyString(input.eventId, 'eventId');
  const event = store.events.get(eventId);
  if (!event) {
    throw new DomainError('NOT_FOUND', `Event "${eventId}" was not found.`);
  }

  const name = requireNonEmptyString(input.name, 'name');
  const priceCents = requireSafeInt(input.priceCents, 'priceCents', { min: 0 });
  const capacity = requireSafeInt(input.capacity, 'capacity', { min: 1 });

  const tier = {
    id: newId(),
    eventId,
    name,
    priceCents,
    capacity,
    seatsRemaining: capacity,
    createdAt: new Date().toISOString(),
  };

  store.tiers.set(tier.id, tier);
  store.waitlists.set(tier.id, new Queue());
  event.tierIds.push(tier.id);

  return tier;
}

/**
 * Publishes an event if it has at least one ticket tier.
 * @param {ReturnType<typeof createStore>} store
 * @param {string} eventId
 */
export function publishEvent(store, eventId) {
  assertStore(store);
  const id = requireNonEmptyString(eventId, 'eventId');
  const event = store.events.get(id);
  if (!event) {
    throw new DomainError('NOT_FOUND', `Event "${id}" was not found.`);
  }
  if (event.tierIds.length === 0) {
    throw new DomainError('INVALID_STATE', 'An event cannot be published without ticket tiers.');
  }

  event.status = 'PUBLISHED';
  event.published = true;
  event.publishedAt = event.publishedAt ?? new Date().toISOString();
  return event;
}

/**
 * Unpublishes an event so it leaves the public list.
 * @param {ReturnType<typeof createStore>} store
 * @param {string} eventId
 */
export function unpublishEvent(store, eventId) {
  assertStore(store);
  const id = requireNonEmptyString(eventId, 'eventId');
  const event = store.events.get(id);
  if (!event) {
    throw new DomainError('NOT_FOUND', `Event "${id}" was not found.`);
  }

  event.status = 'DRAFT';
  event.published = false;
  return event;
}

/**
 * Returns non-mutating event summaries with ticket-tier availability.
 * @param {ReturnType<typeof createStore>} store
 * @param {{ publishedOnly?: boolean }} [options]
 */
export function listEventSummaries(store, { publishedOnly = true } = {}) {
  assertStore(store);

  return Array.from(store.events.values())
    .filter((event) => !publishedOnly || event.published === true)
    .map((event) => {
      const tiers = event.tierIds
        .map((tierId) => store.tiers.get(tierId))
        .filter(Boolean)
        .map((tier) => ({
          id: tier.id,
          eventId: tier.eventId,
          name: tier.name,
          priceCents: tier.priceCents,
          capacity: tier.capacity,
          seatsRemaining: tier.seatsRemaining,
        }));

      const cheapestTier =
        tiers.length === 0
          ? null
          : tiers.reduce((cheapest, tier) =>
              tier.priceCents < cheapest.priceCents ? tier : cheapest
            );
      const totalSeatsRemaining = tiers.reduce(
        (total, tier) => total + tier.seatsRemaining,
        0
      );

      return {
        id: event.id,
        title: event.title,
        city: event.city,
        venue: event.venue,
        startsAt: event.startsAt,
        date: event.startsAt,
        status: event.status,
        published: event.published,
        tierIds: [...event.tierIds],
        tiers,
        cheapestPriceCents: cheapestTier?.priceCents ?? null,
        priceCents: cheapestTier?.priceCents ?? null,
        totalSeatsRemaining,
        seatsRemaining: totalSeatsRemaining,
        availableSeats: totalSeatsRemaining,
        createdAt: event.createdAt,
      };
    });
}

/**
 * Books 1 to 10 tickets from a single tier.
 * If there are not enough seats, throws SOLD_OUT and changes nothing.
 * @param {ReturnType<typeof createStore>} store
 * @param {{ tierId: string, attendeeName: string, quantity: number }} input
 */
export function bookTickets(store, input) {
  assertStore(store);
  assertObject(input, 'Booking input');

  const tierId = requireNonEmptyString(input.tierId, 'tierId');
  const attendeeName = requireNonEmptyString(input.attendeeName, 'attendeeName');
  const quantity = requireSafeInt(input.quantity, 'quantity', {
    min: MIN_BOOKING_QUANTITY,
    max: MAX_BOOKING_QUANTITY,
  });

  const tier = store.tiers.get(tierId);
  if (!tier) {
    throw new DomainError('NOT_FOUND', `Tier "${tierId}" was not found.`);
  }

  if (tier.seatsRemaining < quantity) {
    throw new DomainError(
      'SOLD_OUT',
      `Not enough seats in tier "${tier.name}": requested ${quantity}, remaining ${tier.seatsRemaining}.`
    );
  }

  const id = newId();
  const reference = generateUniqueReference(store.bookingsByReference);
  const totalCents = tier.priceCents * quantity;

  const booking = {
    id,
    reference,
    eventId: tier.eventId,
    tierId: tier.id,
    attendeeName,
    quantity,
    unitPriceCents: tier.priceCents,
    totalCents,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
    cancelledAt: null,
  };

  tier.seatsRemaining -= quantity;
  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking);

  return booking;
}

/**
 * Cancels an existing booking and releases its seats back to the tier.
 * Cancelling the same booking twice throws an error.
 * @param {ReturnType<typeof createStore>} store
 * @param {string} bookingId
 */
export function cancelBooking(store, bookingId) {
  assertStore(store);
  const id = requireNonEmptyString(bookingId, 'bookingId');

  const booking = store.bookings.get(id);
  if (!booking) {
    throw new DomainError('NOT_FOUND', `Booking "${id}" was not found.`);
  }

  if (booking.status === 'CANCELLED') {
    throw new DomainError('ALREADY_CANCELLED', `Booking "${booking.reference}" is already cancelled.`);
  }

  const tier = store.tiers.get(booking.tierId);
  if (!tier) {
    throw new DomainError('NOT_FOUND', `Tier "${booking.tierId}" was not found.`);
  }

  tier.seatsRemaining += booking.quantity;
  booking.status = 'CANCELLED';
  booking.cancelledAt = new Date().toISOString();

  return booking;
}

/**
 * Finds a booking by its reference code in O(1) time using a Map.
 * Returns null if no booking matches the reference.
 * @param {ReturnType<typeof createStore>} store
 * @param {string} reference
 */
export function findBookingByReference(store, reference) {
  assertStore(store);
  const normalized = requireNonEmptyString(reference, 'reference').toUpperCase();
  return store.bookingsByReference.get(normalized) ?? null;
}

/**
 * Adds an attendee to the FIFO waitlist for a tier.
 * @param {ReturnType<typeof createStore>} store
 * @param {{ tierId: string, attendeeName: string, quantity?: number }} input
 */
export function joinWaitlist(store, input) {
  assertStore(store);
  assertObject(input, 'Waitlist input');

  const tierId = requireNonEmptyString(input.tierId, 'tierId');
  const tier = store.tiers.get(tierId);
  if (!tier) {
    throw new DomainError('NOT_FOUND', `Tier "${tierId}" was not found.`);
  }

  const attendeeName = requireNonEmptyString(input.attendeeName, 'attendeeName');
  const quantity =
    input.quantity === undefined
      ? 1
      : requireSafeInt(input.quantity, 'quantity', {
          min: MIN_BOOKING_QUANTITY,
          max: MAX_BOOKING_QUANTITY,
        });

  const entry = {
    id: newId(),
    eventId: tier.eventId,
    tierId: tier.id,
    attendeeName,
    quantity,
    joinedAt: new Date().toISOString(),
  };

  const queue = store.waitlists.get(tier.id);
  queue.enqueue(entry);

  return entry;
}

/**
 * Returns the next entry in the waitlist for a tier without removing it, or null if empty.
 * @param {ReturnType<typeof createStore>} store
 * @param {string} tierId
 */
export function peekWaitlist(store, tierId) {
  assertStore(store);
  const id = requireNonEmptyString(tierId, 'tierId');
  const queue = store.waitlists.get(id);
  if (!queue) {
    throw new DomainError('NOT_FOUND', `Tier "${id}" was not found.`);
  }
  return queue.peek() ?? null;
}
