import { newId, newReference } from '../src/domain/ids.js';

const BOOKINGS = 100_000;
const LOOKUPS = 500;

const bookingsArray = [];
const bookingsMap = new Map();

for (let i = 0; i < BOOKINGS; i += 1) {
  let reference = newReference();
  while (bookingsMap.has(reference)) {
    reference = newReference();
  }

  const booking = {
    id: newId(),
    reference,
    attendeeName: `Attendee ${i + 1}`,
    quantity: 1,
    totalCents: 2500,
  };

  bookingsArray.push(booking);
  bookingsMap.set(reference, booking);
}

// Pick references spread across the dataset (including the tail) to avoid best-case bias.
const targets = [];
const step = Math.floor(BOOKINGS / LOOKUPS);
for (let i = 0; i < LOOKUPS; i += 1) {
  targets.push(bookingsArray[i * step].reference);
}

const arrayStart = performance.now();
let arrayFound = 0;
for (const ref of targets) {
  const match = bookingsArray.find((b) => b.reference === ref);
  if (match) arrayFound += 1;
}
const arrayMs = performance.now() - arrayStart;

const mapStart = performance.now();
let mapFound = 0;
for (const ref of targets) {
  const match = bookingsMap.get(ref);
  if (match) mapFound += 1;
}
const mapMs = performance.now() - mapStart;

console.log(`Bookings: ${BOOKINGS.toLocaleString()} | Lookups: ${LOOKUPS.toLocaleString()}`);
console.log(`Array.find (O(n)): ${arrayMs.toFixed(3)} ms (found ${arrayFound})`);
console.log(`Map.get    (O(1)): ${mapMs.toFixed(3)} ms (found ${mapFound})`);
if (mapMs > 0) {
  console.log(`Speedup: ${(arrayMs / mapMs).toFixed(1)}x faster with Map.get`);
}
