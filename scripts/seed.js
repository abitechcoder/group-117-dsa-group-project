import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db/connection.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createEventService } from '../src/services/eventService.js';

const SAMPLE_EVENT_COUNT = 50;
const DAY_MS = 24 * 60 * 60 * 1000;
const SAMPLE_ORGANIZER_ID = 'build8-sample-organizer';
const CITIES = ['Lagos', 'Abuja', 'Enugu', 'Port Harcourt', 'Ibadan', 'Kaduna'];
const VENUES = [
  'Landmark Centre',
  'Civic Convention Hall',
  'Unity Arts Pavilion',
  'Riverside Arena',
  'Heritage Hall',
  'Innovation Hub',
];
const SAMPLE_TITLES = [
  'Lagos Afterglow Music Festival',
  'Abuja Ideas Summit',
  'Enugu Makers Market',
  'Port Harcourt Laugh Out Loud',
  'Ibadan Street Food Carnival',
  'Kaduna Creative Futures Forum',
  'Lagos Rhythm by the Lagoon',
  'Abuja Startup Founders Day',
  'Enugu Independent Film Evening',
  'Port Harcourt Coastal Wellness Walk',
  'Ibadan Jazz on the Rooftop',
  'Kaduna Digital Skills Expo',
  'Lagos Handmade Design Bazaar',
  'Abuja Northern Flavours Fair',
  'Enugu Green Living Conference',
  'Port Harcourt Spoken Word Social',
  'Ibadan Heritage Arts Weekend',
  'Kaduna Future of Learning Forum',
  'Lagos Sunset Comedy Club',
  'Abuja Women in Innovation',
  'Enugu Campus Music Showcase',
  'Port Harcourt Riverfront Food Fest',
  'Ibadan Small Business Exchange',
  'Kaduna Photography Open House',
  'Lagos Afrobeats Garden Party',
  'Abuja Public Health Forum',
  'Enugu Book Lovers Gathering',
  'Port Harcourt Tech for Good Summit',
  'Ibadan Contemporary Dance Night',
  'Kaduna Local Crafts Expo',
  'Lagos Creative Founders Breakfast',
  'Abuja Sustainable Cities Meetup',
  'Enugu Mountain Film Festival',
  'Port Harcourt Startup Pitch Night',
  'Ibadan Cultural Drumming Showcase',
  'Kaduna Community Garden Day',
  'Lagos Product Design Conference',
  'Abuja Storytellers Festival',
  'Enugu Artisan Chocolate Fair',
  'Port Harcourt Ocean Conservation Forum',
  'Ibadan Emerging Artists Showcase',
  'Kaduna Game Makers Meetup',
  'Lagos Night Market Live',
  'Abuja Robotics Discovery Day',
  'Enugu Wellness and Mindfulness Retreat',
  'Port Harcourt Photography Walk',
  'Ibadan Future Cities Dialogue',
  'Kaduna Small Business Expo',
  'Lagos Acoustic Sessions',
  'Abuja Science for Everyone Festival',
];
const SOLD_OUT_EVENT_INDICES = new Set([4, 7, 14, 21, 24, 29, 32, 45]);

function getSampleIndex(title) {
  const index = SAMPLE_TITLES.indexOf(title);
  if (index !== -1) return index;
  if (title === 'Build 8 Waitlist Test') return 0;

  const legacyMatch = /^Build 8 Sample .+ (\d{2})$/.exec(title);
  return legacyMatch ? Number(legacyMatch[1]) - 1 : -1;
}

const { dbPath } = loadConfig();
const db = openDatabase(dbPath);

try {
  const now = new Date().toISOString();
  const insertUser = db.prepare(
    'INSERT OR IGNORE INTO users (id, name, email, role, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  insertUser.run(SAMPLE_ORGANIZER_ID, 'Sample Events Organizer', 'samples@example.test', 'organizer', now);

  const repository = createSqliteRepository(db);
  const eventService = createEventService(repository);
  const allEvents = await repository.listEvents();
  const sampleEvents = new Map();
  for (const event of allEvents) {
    if (event.organizerId !== SAMPLE_ORGANIZER_ID) continue;
    const index = getSampleIndex(event.title);
    if (index < 0 || index >= SAMPLE_EVENT_COUNT) continue;
    if (sampleEvents.has(index)) {
      throw new Error(`More than one sample event maps to sample ${index + 1}.`);
    }
    sampleEvents.set(index, event);
  }

  let created = 0;

  for (let index = 0; index < SAMPLE_EVENT_COUNT; index += 1) {
    const title = SAMPLE_TITLES[index];
    let event = sampleEvents.get(index);
    const isExistingEvent = Boolean(event);
    const isRenamed = isExistingEvent && event.title !== title;

    if (event && isRenamed) {
      event = await repository.updateEvent({ ...event, title });
    } else if (!event) {
      if (allEvents.some((existing) => existing.title === title)) {
        throw new Error(`Cannot create sample event because "${title}" is already in use.`);
      }

      event = await eventService.createEvent(
        {
          title,
          city: CITIES[index % CITIES.length],
          venue: VENUES[index % VENUES.length],
          startsAt: new Date(Date.now() + (30 + index) * DAY_MS).toISOString(),
        },
        SAMPLE_ORGANIZER_ID
      );

      await eventService.addTier(event.id, {
        name: index === 0 ? 'Single Seat' : 'Standard',
        priceCents: 150000 + (index % 15) * 25000,
        capacity: index === 0 ? 1 : 20 + (index % 9) * 10,
      });

      if (index > 0 && index % 5 === 0) {
        await eventService.addTier(event.id, {
          name: 'VIP',
          priceCents: 500000 + (index % 10) * 50000,
          capacity: 5 + (index % 4) * 5,
        });
      }

      await eventService.publishEvent(event.id);
      created += 1;
    }

    let tiers = await repository.listTiersByEventId(event.id);
    if (!tiers.some((tier) => tier.name === (index === 0 ? 'Single Seat' : 'Standard'))) {
      await eventService.addTier(event.id, {
        name: index === 0 ? 'Single Seat' : 'Standard',
        priceCents: 150000 + (index % 15) * 25000,
        capacity: index === 0 ? 1 : 20 + (index % 9) * 10,
      });
    }
    if (index > 0 && index % 5 === 0 && !tiers.some((tier) => tier.name === 'VIP')) {
      await eventService.addTier(event.id, {
        name: 'VIP',
        priceCents: 500000 + (index % 10) * 50000,
        capacity: 5 + (index % 4) * 5,
      });
    }

    if (SOLD_OUT_EVENT_INDICES.has(index)) {
      tiers = await repository.listTiersByEventId(event.id);
      for (const tier of tiers) {
        if (tier.seatsRemaining > 0) {
          await repository.updateTier({ ...tier, seatsRemaining: 0 });
        }
      }
    }
  }

  const sampleCount = (await repository.listEvents()).filter(
    (event) => event.organizerId === SAMPLE_ORGANIZER_ID && SAMPLE_TITLES.includes(event.title)
  ).length;
  console.log(
    `Seeded ${created} sample events; ${sampleCount} sample events are available in ${dbPath}.`
  );
} finally {
  db.close();
}
