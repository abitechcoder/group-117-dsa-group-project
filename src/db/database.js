import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function initDb(dbPath = './data/ticketing.sqlite') {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT'
    );

    CREATE TABLE IF NOT EXISTS ticket_tiers (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      name TEXT NOT NULL,
      price_kobo INTEGER NOT NULL CHECK (price_kobo >= 0),
      capacity INTEGER NOT NULL CHECK (capacity >= 0),
      seats_left INTEGER NOT NULL CHECK (seats_left >= 0),
      FOREIGN KEY (event_id) REFERENCES events(id)
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      tier_id TEXT NOT NULL,
      attendee_name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity >= 1),
      total_kobo INTEGER NOT NULL CHECK (total_kobo >= 0),
      status TEXT NOT NULL DEFAULT 'CONFIRMED',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (tier_id) REFERENCES ticket_tiers(id)
    );
  `);

  return db;
}
