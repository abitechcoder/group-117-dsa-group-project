import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db/connection.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createEventService } from '../src/services/eventService.js';

const { dbPath } = loadConfig();
const db = openDatabase(dbPath);

try {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM events').get();
  if (count > 0) {
    console.log(`Database already seeded (${count} events in ${dbPath}). Skipping.`);
  } else {
    const now = new Date().toISOString();
    const insertUser = db.prepare(
      'INSERT OR IGNORE INTO users (id, name, email, role, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    insertUser.run('org-1', 'Lagos Events Collective', 'org-1@example.com', 'organizer', now);
    insertUser.run('attendee-1', 'Ada Lovelace', 'ada@example.com', 'attendee', now);
    insertUser.run('staff-1', 'Gate Staff', 'staff-1@example.com', 'staff', now);

    const repository = createSqliteRepository(db);
    const eventService = createEventService(repository);

    const event1 = await eventService.createEvent(
      {
        title: 'Lagos JS & Systems Night',
        city: 'Lagos',
        venue: 'Landmark Centre',
        startsAt: '2026-12-20T18:00:00Z',
      },
      'org-1'
    );
    await eventService.addTier(event1.id, {
      name: 'General Admission',
      priceCents: 250000,
      capacity: 100,
    });
    await eventService.addTier(event1.id, {
      name: 'VIP',
      priceCents: 750000,
      capacity: 20,
    });
    await eventService.publishEvent(event1.id);

    const event2 = await eventService.createEvent(
      {
        title: 'Abuja Jazz & Acoustic Evening',
        city: 'Abuja',
        venue: 'Transcorp Hilton',
        startsAt: '2026-12-28T19:00:00Z',
      },
      'org-1'
    );
    await eventService.addTier(event2.id, {
      name: 'Standard',
      priceCents: 350000,
      capacity: 60,
    });
    await eventService.publishEvent(event2.id);

    console.log(`Seeded 2 published events into ${dbPath}.`);
  }
} finally {
  db.close();
}
