import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  findBookingByReference,
  joinWaitlist,
  peekWaitlist,
} from '../src/domain/inventory.js';
import { DomainError } from '../src/domain/errors.js';

function formatCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

const store = createStore();

const event = createEvent(store, {
  title: 'Lagos JS & Systems Night',
  city: 'Lagos',
  venue: 'Civic Innovation Lab',
  startsAt: '2026-12-15T18:00:00Z',
});

const tier = addTier(store, {
  eventId: event.id,
  name: 'General Admission',
  priceCents: 2500,
  capacity: 3,
});

console.log(`Event: ${event.title}`);
console.log(`Tier: ${tier.name} | Price: ${formatCents(tier.priceCents)} | Capacity: ${tier.capacity}`);
console.log('---');

// 1. Ada books 2 of 3 seats
const adaBooking = bookTickets(store, {
  tierId: tier.id,
  attendeeName: 'Ada',
  quantity: 2,
});
console.log(
  `1. Ada booked ${adaBooking.quantity} seats (ref: ${adaBooking.reference}, total: ${formatCents(adaBooking.totalCents)}). Seats left: ${tier.seatsRemaining}`
);

// 2. Bayo tries to book 2 seats when only 1 is left -> SOLD_OUT
try {
  bookTickets(store, {
    tierId: tier.id,
    attendeeName: 'Bayo',
    quantity: 2,
  });
} catch (error) {
  if (error instanceof DomainError) {
    console.log(
      `2. Bayo's booking for 2 seats was refused [${error.code}]: ${error.message} Seats left: ${tier.seatsRemaining}`
    );
  } else {
    throw error;
  }
}

// 3. Chidi books the last seat -> event sells out
const chidiBooking = bookTickets(store, {
  tierId: tier.id,
  attendeeName: 'Chidi',
  quantity: 1,
});
console.log(
  `3. Chidi booked ${chidiBooking.quantity} seat (ref: ${chidiBooking.reference}). Seats left: ${tier.seatsRemaining} (SOLD OUT)`
);

// 4. Two people join the waitlist
const firstWaiter = joinWaitlist(store, {
  tierId: tier.id,
  attendeeName: 'Damilola',
  quantity: 1,
});
const secondWaiter = joinWaitlist(store, {
  tierId: tier.id,
  attendeeName: 'Emeka',
  quantity: 2,
});
console.log(
  `4. Waitlist joined: ${firstWaiter.attendeeName} (1st), then ${secondWaiter.attendeeName} (2nd).`
);

// 5. Look up Ada's booking by reference in O(1)
const found = findBookingByReference(store, adaBooking.reference);
console.log(
  `5. Lookup by reference "${adaBooking.reference}": found ${found.attendeeName} (${found.quantity} seats, status: ${found.status}).`
);

// 6. Ada cancels her booking, freeing seats, and the next person in line is named
const cancelled = cancelBooking(store, adaBooking.id);
const nextInLine = peekWaitlist(store, tier.id);
console.log(
  `6. Ada cancelled booking ${cancelled.reference} (status: ${cancelled.status}). Seats left: ${tier.seatsRemaining}.`
);
console.log(
  `   Next person in line on the waitlist: ${nextInLine ? nextInLine.attendeeName : 'None'}`
);
