import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const SCHEMA_PATH = fileURLToPath(new URL('./schema.sql', import.meta.url));
export const DEFAULT_DB_PATH = fileURLToPath(
  new URL('../../data/ticketing.db', import.meta.url)
);

/**
 * Opens a SQLite database connection, enables foreign keys, and applies schema.sql.
 * @param {string} [dbPath]
 * @returns {DatabaseSync}
 */
export function openDatabase(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(schemaSql);
  const userColumns = db.prepare('PRAGMA table_info(users)').all();
  if (!userColumns.some((column) => column.name === 'password_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  }
  const bookingColumns = db.prepare('PRAGMA table_info(bookings)').all();
  if (!bookingColumns.some((column) => column.name === 'refund_cents')) {
    db.exec('ALTER TABLE bookings ADD COLUMN refund_cents INTEGER NOT NULL DEFAULT 0 CHECK (refund_cents >= 0)');
  }
  if (!bookingColumns.some((column) => column.name === 'cancel_reason')) {
    db.exec('ALTER TABLE bookings ADD COLUMN cancel_reason TEXT');
  }
  if (!bookingColumns.some((column) => column.name === 'checked_in_at')) {
    db.exec('ALTER TABLE bookings ADD COLUMN checked_in_at TEXT');
  }
  if (!bookingColumns.some((column) => column.name === 'checked_in_by')) {
    db.exec('ALTER TABLE bookings ADD COLUMN checked_in_by TEXT REFERENCES users(id)');
  }
  return db;
}
