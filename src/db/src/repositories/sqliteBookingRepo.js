import { randomUUID } from 'node:crypto';

export class SqliteBookingRepository {
  constructor(db) {
    this.db = db;
  }

  bookTickets({ tierId, attendeeName, quantity }) {
    const decrementStmt = this.db.prepare(`
      UPDATE ticket_tiers
      SET seats_left = seats_left - ?
      WHERE id = ? AND seats_left >= ?
    `);

    const insertBookingStmt = this.db.prepare(`
      INSERT INTO bookings (id, reference, tier_id, attendee_name, quantity, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'CONFIRMED', ?)
    `);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = decrementStmt.run(quantity, tierId, quantity);

      if (result.changes === 0) {
        this.db.exec('ROLLBACK');
        const err = new Error('Not enough tickets left');
        err.code = 'SOLD_OUT';
        throw err;
      }

      const booking = {
        id: randomUUID(),
        reference: `BK-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        tierId,
        attendeeName,
        quantity,
        status: 'CONFIRMED',
        createdAt: Date.now()
      };

      insertBookingStmt.run(
        booking.id,
        booking.reference,
        booking.tierId,
        booking.attendeeName,
        booking.quantity,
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
