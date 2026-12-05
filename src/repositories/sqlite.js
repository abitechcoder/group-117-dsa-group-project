function mapEventRow(row, tierIds = []) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    startsAt: row.starts_at,
    tierIds,
    status: row.status,
    published: row.published === 1,
    publishedAt: row.published_at,
    createdAt: row.created_at,
  };
}

function mapTierRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    seatsRemaining: row.capacity - row.sold,
    createdAt: row.created_at,
  };
}

function mapBookingRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    eventId: row.event_id,
    tierId: row.tier_id,
    attendeeName: row.attendee_name,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    totalCents: row.total_cents,
    status: row.status,
    paymentId: row.payment_id ?? undefined,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    cancelledAt: row.cancelled_at,
  };
}

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
  };
}

/**
 * Creates a SQLite-backed repository with the same async interface as memory.js.
 * Every query uses ? placeholders.
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function createSqliteRepository(db) {
  if (!db) {
    throw new TypeError('createSqliteRepository requires a DatabaseSync instance.');
  }

  const insertPlaceholderUserStmt = db.prepare(
    'INSERT OR IGNORE INTO users (id, name, email, role, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const insertUserStmt = db.prepare(
    'INSERT INTO users (id, name, email, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const selectUserByIdStmt = db.prepare('SELECT * FROM users WHERE id = ?');
  const selectUserByEmailStmt = db.prepare('SELECT * FROM users WHERE email = ?');
  const selectBookingsByUserIdStmt = db.prepare(
    'SELECT * FROM bookings WHERE user_id = ? ORDER BY created_at DESC'
  );

  const insertEventStmt = db.prepare(
    `INSERT INTO events (
      id, organizer_id, title, city, venue, starts_at, status, published, published_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const selectEventByIdStmt = db.prepare('SELECT * FROM events WHERE id = ?');
  const updateEventStmt = db.prepare(
    `UPDATE events
     SET organizer_id = ?, title = ?, city = ?, venue = ?, starts_at = ?,
         status = ?, published = ?, published_at = ?
     WHERE id = ?`
  );
  const selectAllEventsStmt = db.prepare('SELECT * FROM events');

  const insertTierStmt = db.prepare(
    `INSERT INTO ticket_tiers (
      id, event_id, name, price_cents, capacity, sold, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const selectTierByIdStmt = db.prepare('SELECT * FROM ticket_tiers WHERE id = ?');
  const updateTierStmt = db.prepare(
    'UPDATE ticket_tiers SET sold = ? WHERE id = ?'
  );
  const reserveSeatsStmt = db.prepare(
    'UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity'
  );
  const releaseSeatsStmt = db.prepare(
    'UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold - ? >= 0'
  );
  const selectTiersByEventIdStmt = db.prepare(
    'SELECT * FROM ticket_tiers WHERE event_id = ?'
  );
  const selectTierIdsByEventIdStmt = db.prepare(
    'SELECT id FROM ticket_tiers WHERE event_id = ?'
  );

  const insertBookingStmt = db.prepare(
    `INSERT INTO bookings (
      id, reference, user_id, event_id, tier_id, attendee_name,
      quantity, unit_price_cents, total_cents, status, payment_id,
      created_at, paid_at, cancelled_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const selectBookingByIdStmt = db.prepare('SELECT * FROM bookings WHERE id = ?');
  const selectBookingByReferenceStmt = db.prepare(
    'SELECT * FROM bookings WHERE UPPER(reference) = UPPER(?)'
  );
  const updateBookingStmt = db.prepare(
    `UPDATE bookings
     SET status = ?, payment_id = ?, paid_at = ?, cancelled_at = ?
     WHERE id = ?`
  );

  function ensureUser(userId, role = 'attendee') {
    if (typeof userId !== 'string' || userId.trim() === '') {
      return;
    }
    insertPlaceholderUserStmt.run(
      userId,
      userId,
      `${userId}@local.invalid`,
      role,
      new Date().toISOString()
    );
  }

  function getTierIdsForEvent(eventId) {
    return selectTierIdsByEventIdStmt.all(eventId).map((row) => row.id);
  }

  return {
    async createUser(user) {
      insertUserStmt.run(
        user.id,
        user.name,
        user.email,
        user.role,
        user.passwordHash,
        user.createdAt
      );
      return mapUserRow(selectUserByIdStmt.get(user.id));
    },

    async getUserById(id) {
      return mapUserRow(selectUserByIdStmt.get(id));
    },

    async getUserByEmail(email) {
      return mapUserRow(selectUserByEmailStmt.get(email));
    },

    async createEvent(event) {
      if (event.organizerId) {
        ensureUser(event.organizerId, 'organizer');
      }
      insertEventStmt.run(
        event.id,
        event.organizerId ?? null,
        event.title,
        event.city,
        event.venue ?? null,
        event.startsAt,
        event.status,
        event.published ? 1 : 0,
        event.publishedAt ?? null,
        event.createdAt
      );
      return this.getEventById(event.id);
    },

    async getEventById(id) {
      const row = selectEventByIdStmt.get(id);
      if (!row) {
        return null;
      }
      return mapEventRow(row, getTierIdsForEvent(row.id));
    },

    async updateEvent(event) {
      const result = updateEventStmt.run(
        event.organizerId ?? null,
        event.title,
        event.city,
        event.venue ?? null,
        event.startsAt,
        event.status,
        event.published ? 1 : 0,
        event.publishedAt ?? null,
        event.id
      );
      if (result.changes === 0) {
        return null;
      }
      return this.getEventById(event.id);
    },

    async listEvents() {
      const rows = selectAllEventsStmt.all();
      return rows.map((row) => mapEventRow(row, getTierIdsForEvent(row.id)));
    },

    async createTier(tier) {
      const sold = tier.capacity - tier.seatsRemaining;
      insertTierStmt.run(
        tier.id,
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        sold,
        tier.createdAt
      );
      return this.getTierById(tier.id);
    },

    async getTierById(id) {
      return mapTierRow(selectTierByIdStmt.get(id));
    },

    async updateTier(tier) {
      const sold = tier.capacity - tier.seatsRemaining;
      const result = updateTierStmt.run(sold, tier.id);
      if (result.changes === 0) {
        return null;
      }
      return this.getTierById(tier.id);
    },

    async reserveSeats(tierId, quantity) {
      const result = reserveSeatsStmt.run(quantity, tierId, quantity);
      if (result.changes === 0) {
        const tier = selectTierByIdStmt.get(tierId);
        if (!tier) {
          return null;
        }
        return { reserved: false, tier: mapTierRow(tier) };
      }
      return { reserved: true, tier: mapTierRow(selectTierByIdStmt.get(tierId)) };
    },

    async releaseSeats(tierId, quantity) {
      const result = releaseSeatsStmt.run(quantity, tierId, quantity);
      if (result.changes === 0) {
        return null;
      }
      return this.getTierById(tierId);
    },

    async listTiersByEventId(eventId) {
      return selectTiersByEventIdStmt.all(eventId).map(mapTierRow);
    },

    async createBooking(booking) {
      ensureUser(booking.userId, 'attendee');
      insertBookingStmt.run(
        booking.id,
        booking.reference,
        booking.userId,
        booking.eventId,
        booking.tierId,
        booking.attendeeName,
        booking.quantity,
        booking.unitPriceCents,
        booking.totalCents,
        booking.status,
        booking.paymentId ?? null,
        booking.createdAt,
        booking.paidAt ?? null,
        booking.cancelledAt ?? null
      );
      return this.getBookingById(booking.id);
    },

    async getBookingById(id) {
      return mapBookingRow(selectBookingByIdStmt.get(id));
    },

    async getBookingByReference(reference) {
      if (typeof reference !== 'string') {
        return null;
      }
      return mapBookingRow(selectBookingByReferenceStmt.get(reference.trim()));
    },

    async listBookingsByUserId(userId) {
      return selectBookingsByUserIdStmt.all(userId).map(mapBookingRow);
    },

    async updateBooking(booking) {
      const result = updateBookingStmt.run(
        booking.status,
        booking.paymentId ?? null,
        booking.paidAt ?? null,
        booking.cancelledAt ?? null,
        booking.id
      );
      if (result.changes === 0) {
        return null;
      }
      return this.getBookingById(booking.id);
    },
  };
}
