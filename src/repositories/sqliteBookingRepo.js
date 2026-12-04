import { randomUUID } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

export class SqliteBookingRepository {
  constructor(db) {
    this.db = db;
  }

  createEvent({ id = randomUUID(), title, status = 'PUBLISHED' }) {
    if (!title || typeof title !== 'string' || title.trim() === '') {
      throw new DomainError('VALIDATION', 'Event title is required');
    }
    this.db
      .prepare('INSERT INTO events (id, title, status) VALUES (?, ?, ?)')
      .run(id, title.trim(), status);
    return { id, title: title.trim(), status };
  }

  listEvents() {
    const events = this.db.prepare('SELECT * FROM events').all();
    const tiersStmt = this.db.prepare('SELECT * FROM ticket_tiers WHERE event_id = ?');
    return events.map((evt) => ({
      ...evt,
      tiers: tiersStmt.all(evt.id)
    }));
  }

  createTier({ id = randomUUID(), eventId, name, priceKobo, capacity }) {
    if (!eventId || !name || typeof name !== 'string' || name.trim() === '') {
      throw new DomainError('VALIDATION', 'Event ID and tier name are required');
    }
    if (!Number.isInteger(priceKobo) || priceKobo < 0) {
      throw new DomainError('VALIDATION', 'Price must be a non-negative integer in kobo', { priceKobo });
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new DomainError('VALIDATION', 'Capacity must be at least 1', { capacity });
    }

    const eventExists = this.db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
    if (!eventExists) {
      throw new DomainError('NOT_FOUND', 'Event not found', { eventId });
    }

    this.db
      .prepare(`
        INSERT INTO ticket_tiers (id, event_id, name, price_kobo, capacity, seats_left)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(id, eventId, name.trim(), priceKobo, capacity, capacity);

    return { id, eventId, name: name.trim(), priceKobo, capacity, seatsLeft: capacity };
  }

  getBookingByReference(reference) {
    if (!reference || typeof reference !== 'string') {
      throw new DomainError('VALIDATION', 'Booking reference is required');
    }
    return (
      this.db.prepare('SELECT * FROM bookings WHERE reference = ?').get(reference) || null
    );
  }

  bookTickets({ tierId, attendeeName, quantity }) {
    if (!tierId || !attendeeName || typeof attendeeName !== 'string' || attendeeName.trim() === '') {
      throw new DomainError('VALIDATION', 'tierId and attendeeName are required');
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new DomainError('VALIDATION', 'Quantity must be a positive integer', { quantity });
    }

    const getTierStmt = this.db.prepare(`
      SELECT t.id, t.price_kobo, e.status AS event_status
      FROM ticket_tiers t
      JOIN events e ON t.event_id = e.id
      WHERE t.id = ?
    `);

    const decrementStmt = this.db.prepare(`
      UPDATE ticket_tiers
      SET seats_left = seats_left - ?
      WHERE id = ? AND seats_left >= ?
    `);

    const insertBookingStmt = this.db.prepare(`
      INSERT INTO bookings (id, reference, tier_id, attendee_name, quantity, total_kobo, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'CONFIRMED', ?)
    `);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const tier = getTierStmt.get(tierId);
      if (!tier) {
        this.db.exec('ROLLBACK');
        throw new DomainError('NOT_FOUND', 'Ticket tier not found', { tierId });
      }

      if (tier.event_status !== 'PUBLISHED') {
        this.db.exec('ROLLBACK');
        throw new DomainError('VALIDATION', 'Event is not open for booking', { status: tier.event_status });
      }

      const totalKobo = tier.price_kobo * quantity;
      const result = decrementStmt.run(quantity, tierId, quantity);

      if (result.changes === 0) {
        this.db.exec('ROLLBACK');
        throw new DomainError('SOLD_OUT', 'Not enough tickets left', { tierId, requested: quantity });
      }

      const booking = {
        id: randomUUID(),
        reference: `BK-${randomUUID().slice(0, 8).toUpperCase()}`,
        tierId,
        attendeeName: attendeeName.trim(),
        quantity,
        totalKobo,
        status: 'CONFIRMED',
        createdAt: Date.now()
      };

      insertBookingStmt.run(
        booking.id,
        booking.reference,
        booking.tierId,
        booking.attendeeName,
        booking.quantity,
        booking.totalKobo,
        booking.createdAt
      );

      this.db.exec('COMMIT');
      return booking;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
