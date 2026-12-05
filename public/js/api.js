import { mockEvents } from './mockData.js';

const bookings = new Map();

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function eventSummary(event) {
  const tiers = clone(event.tiers);
  const prices = tiers.map((tier) => tier.priceCents).filter(Number.isSafeInteger);
  const cheapest = prices.length ? Math.min(...prices) : null;
  const totalSeatsRemaining = tiers.reduce((total, tier) => total + tier.seatsRemaining, 0);
  return {
    ...clone(event),
    cheapestPriceCents: cheapest,
    priceCents: cheapest,
    totalSeatsRemaining,
    seatsRemaining: totalSeatsRemaining,
    availableSeats: totalSeatsRemaining,
  };
}

function rejected(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function filterAndSortEvents(criteria = {}, sortBy = 'date') {
  let events = mockEvents.filter((event) => event.published).map(eventSummary);
  const q = String(criteria.q || '').trim().toLowerCase();
  const city = String(criteria.city || '').trim().toLowerCase();

  if (q) {
    events = events.filter((event) =>
      `${event.title} ${event.venue}`.toLowerCase().includes(q)
    );
  }
  if (city) {
    events = events.filter((event) => event.city.toLowerCase() === city);
  }
  if (criteria.maxPriceCents !== undefined && criteria.maxPriceCents !== '') {
    const maxPrice = Number(criteria.maxPriceCents);
    if (!Number.isSafeInteger(maxPrice) || maxPrice < 0) {
      rejected('VALIDATION', 'Maximum price must be a whole number of cents.');
    }
    events = events.filter((event) => event.cheapestPriceCents !== null &&
      event.cheapestPriceCents <= maxPrice);
  }
  if (criteria.onlyAvailable === true) {
    events = events.filter((event) => event.totalSeatsRemaining > 0);
  }
  if (criteria.from) {
    const from = Date.parse(`${criteria.from}T00:00:00.000Z`);
    events = events.filter((event) => Date.parse(event.startsAt) >= from);
  }
  if (criteria.to) {
    const to = Date.parse(`${criteria.to}T23:59:59.999Z`);
    events = events.filter((event) => Date.parse(event.startsAt) <= to);
  }

  if (!['date', 'price', 'availability'].includes(sortBy)) {
    rejected('VALIDATION', `Unknown sort option "${sortBy}".`);
  }
  events.sort((left, right) => {
    let primary = 0;
    if (sortBy === 'price') {
      if (left.cheapestPriceCents === null) primary = 1;
      else if (right.cheapestPriceCents === null) primary = -1;
      else primary = left.cheapestPriceCents - right.cheapestPriceCents;
    } else if (sortBy === 'availability') {
      primary = right.totalSeatsRemaining - left.totalSeatsRemaining;
    } else {
      primary = Date.parse(left.startsAt) - Date.parse(right.startsAt);
    }
    if (primary !== 0) return primary;
    const title = left.title.localeCompare(right.title);
    return title !== 0 ? title : left.id.localeCompare(right.id);
  });
  return events;
}

export async function listEvents(criteria = {}, sortBy = 'date') {
  return { events: filterAndSortEvents(criteria, sortBy) };
}

export async function getEvent(eventId) {
  const event = mockEvents.find((item) => item.id === eventId);
  if (!event) {
    rejected('NOT_FOUND', `Event "${eventId}" was not found.`);
  }
  return eventSummary(event);
}

export async function createBooking({ tierId, attendeeName, quantity }) {
  const quantityValue = Number(quantity);
  if (!Number.isInteger(quantityValue) || quantityValue < 1 || quantityValue > 10) {
    rejected('VALIDATION', 'Quantity must be a whole number between 1 and 10.');
  }

  let tier = null;
  let event = null;
  for (const candidateEvent of mockEvents) {
    tier = candidateEvent.tiers.find((item) => item.id === tierId);
    if (tier) {
      event = candidateEvent;
      break;
    }
  }
  if (!tier) rejected('NOT_FOUND', `Tier "${tierId}" was not found.`);
  if (tier.seatsRemaining < quantityValue) {
    rejected('SOLD_OUT', `Only ${tier.seatsRemaining} seats remain.`);
  }

  tier.seatsRemaining -= quantityValue;
  const reference = `ET-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const booking = {
    id: `booking-${reference.toLowerCase()}`,
    reference,
    eventId: event.id,
    tierId: tier.id,
    attendeeName: String(attendeeName || '').trim(),
    quantity: quantityValue,
    unitPriceCents: tier.priceCents,
    totalCents: tier.priceCents * quantityValue,
    status: 'pending',
    holdExpiresAt: Date.now() + 10 * 60 * 1000,
  };
  bookings.set(reference, booking);
  return clone(booking);
}

export async function pay(reference, paymentInput = {}) {
  const booking = bookings.get(reference);
  if (!booking) rejected('NOT_FOUND', `Booking "${reference}" was not found.`);
  if (booking.status === 'paid') {
    rejected('INVALID_TRANSITION', 'This booking has already been paid.');
  }
  if (booking.status === 'cancelled') {
    rejected('INVALID_TRANSITION', 'A cancelled booking cannot be paid.');
  }

  const card = String(paymentInput.cardNumber || '').replace(/\D/g, '');
  if (paymentInput.decline || card.endsWith('0002')) {
    rejected('PAYMENT_DECLINED', 'The mock card was declined. Check the details and try again.');
  }

  booking.status = 'paid';
  booking.paidAt = new Date().toISOString();
  booking.paymentId = `mock-${reference.toLowerCase()}`;
  return clone(booking);
}
