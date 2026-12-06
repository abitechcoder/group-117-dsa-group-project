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
    refundCents: row.refund_cents ?? 0,
    cancellationReason: row.cancel_reason ?? null,
    paymentId: row.payment_id ?? undefined,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    cancelledAt: row.cancelled_at,
    checkedInAt: row.checked_in_at ?? null,
    checkedInBy: row.checked_in_by ?? null,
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
  const checkInBookingStmt = db.prepare(
    `UPDATE bookings
     SET status = 'checked_in', checked_in_at = ?, checked_in_by = ?
     WHERE UPPER(reference) = UPPER(?)
       AND status = 'paid'
       AND (? IS NULL OR event_id = ?)`
  );
  const updateBookingStmt = db.prepare(
    `UPDATE bookings
     SET status = ?, payment_id = ?, paid_at = ?, cancelled_at = ?, refund_cents = ?, cancel_reason = ?
     WHERE id = ?`
  );
  const insertWaitlistEntryStmt = db.prepare(
    `INSERT INTO waitlist_entries
      (id, user_id, event_id, tier_id, quantity, status, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const selectWaitlistEntryStmt = db.prepare('SELECT * FROM waitlist_entries WHERE id = ?');
  const selectActiveWaitlistEntryStmt = db.prepare(
    `SELECT * FROM waitlist_entries
     WHERE user_id = ? AND tier_id = ? AND status IN ('waiting', 'offered')
     LIMIT 1`
  );
  const selectWaitlistEntriesByTierStmt = db.prepare(
    `SELECT * FROM waitlist_entries
     WHERE tier_id = ? AND status = 'waiting'
     ORDER BY joined_at, rowid`
  );
  const selectWaitlistedTierIdsStmt = db.prepare(
    `SELECT DISTINCT tier_id FROM waitlist_entries
     WHERE status = 'waiting' ORDER BY tier_id`
  );
  const insertWaitlistOfferStmt = db.prepare(
    `INSERT INTO waitlist_offers
      (id, waitlist_entry_id, user_id, event_id, tier_id, quantity, status, created_at, expires_at, booking_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const selectWaitlistOfferStmt = db.prepare('SELECT * FROM waitlist_offers WHERE id = ?');
  const setWaitlistOfferBookingStmt = db.prepare(
    `UPDATE waitlist_offers
     SET booking_id = ?
     WHERE id = ? AND status = 'accepted'`
  );
  const selectPendingOffersByUserStmt = db.prepare(
    `SELECT * FROM waitlist_offers
     WHERE user_id = ? AND status = 'pending'
     ORDER BY expires_at, id`
  );
  const selectPendingOffersStmt = db.prepare(
    `SELECT * FROM waitlist_offers WHERE status = 'pending' ORDER BY expires_at, id`
  );
  const listPendingBookingsBeforeStmt = db.prepare(
    `SELECT * FROM bookings WHERE status = 'pending' AND created_at < ? ORDER BY created_at, id`
  );
  const updateWaitlistOfferStatusStmt = db.prepare(
    `UPDATE waitlist_offers SET status = ? WHERE id = ? AND status = 'pending'`
  );
  const updateWaitlistEntryStatusStmt = db.prepare(
    `UPDATE waitlist_entries SET status = ? WHERE id = ? AND status = ?`
  );

  function withTransaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function insertBooking(booking) {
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
    return mapBookingRow(selectBookingByIdStmt.get(booking.id));
  }

  function mapWaitlistEntry(row) {
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      eventId: row.event_id,
      tierId: row.tier_id,
      quantity: row.quantity,
      status: row.status,
      joinedAt: row.joined_at,
    };
  }

  function mapWaitlistOffer(row) {
    if (!row) return null;
    return {
      id: row.id,
      waitlistEntryId: row.waitlist_entry_id,
      userId: row.user_id,
      eventId: row.event_id,
      tierId: row.tier_id,
      quantity: row.quantity,
      status: row.status,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      bookingId: row.booking_id ?? undefined,
    };
  }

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
      return insertBooking(booking);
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
        booking.refundCents ?? 0,
        booking.cancellationReason ?? null,
        booking.id
      );
      if (result.changes === 0) {
        return null;
      }
      return this.getBookingById(booking.id);
    },

    async transitionBookingAndReleaseSeats(booking, expectedStatus) {
      return withTransaction(() => {
        const changed = db.prepare(
          `UPDATE bookings
           SET status = ?, payment_id = ?, paid_at = ?, cancelled_at = ?, refund_cents = ?, cancel_reason = ?
           WHERE id = ? AND status = ?`
        ).run(
          booking.status,
          booking.paymentId ?? null,
          booking.paidAt ?? null,
          booking.cancelledAt ?? null,
          booking.refundCents ?? 0,
          booking.cancellationReason ?? null,
          booking.id,
          expectedStatus
        );
        if (changed.changes !== 1) return null;
        const released = releaseSeatsStmt.run(booking.quantity, booking.tierId, booking.quantity);
        if (released.changes !== 1) {
          throw new Error(`Could not release seats for booking "${booking.reference}".`);
        }
        return mapBookingRow(selectBookingByIdStmt.get(booking.id));
      });
    },

    async listPendingBookingsBefore(cutoff) {
      return listPendingBookingsBeforeStmt.all(cutoff).map(mapBookingRow);
    },

    async getActiveWaitlistEntry(userId, tierId) {
      return mapWaitlistEntry(selectActiveWaitlistEntryStmt.get(userId, tierId));
    },

    async createWaitlistEntry(entry) {
      return withTransaction(() => {
        if (selectActiveWaitlistEntryStmt.get(entry.userId, entry.tierId)) return null;
        ensureUser(entry.userId, 'attendee');
        insertWaitlistEntryStmt.run(
          entry.id,
          entry.userId,
          entry.eventId,
          entry.tierId,
          entry.quantity,
          entry.status,
          entry.joinedAt
        );
        return mapWaitlistEntry(selectWaitlistEntryStmt.get(entry.id));
      });
    },

    async listWaitlistEntriesByTier(tierId) {
      return selectWaitlistEntriesByTierStmt.all(tierId).map(mapWaitlistEntry);
    },

    async listWaitlistedTierIds() {
      return selectWaitlistedTierIdsStmt.all().map((row) => row.tier_id);
    },

    async createWaitlistOffer(entryId, offer) {
      return withTransaction(() => {
        const held = reserveSeatsStmt.run(offer.quantity, offer.tierId, offer.quantity);
        if (held.changes !== 1) return null;
        const entry = updateWaitlistEntryStatusStmt.run('offered', entryId, 'waiting');
        if (entry.changes !== 1) {
          throw new Error(`Waitlist entry "${entryId}" is no longer waiting.`);
        }
        insertWaitlistOfferStmt.run(
          offer.id,
          entryId,
          offer.userId,
          offer.eventId,
          offer.tierId,
          offer.quantity,
          offer.status,
          offer.createdAt,
          offer.expiresAt,
          offer.bookingId ?? null
        );
        return mapWaitlistOffer(selectWaitlistOfferStmt.get(offer.id));
      });
    },

    async listWaitlistOffersByUser(userId) {
      return selectPendingOffersByUserStmt.all(userId).map(mapWaitlistOffer);
    },

    async getWaitlistOfferById(id) {
      return mapWaitlistOffer(selectWaitlistOfferStmt.get(id));
    },

    async acceptWaitlistOffer(id, now, booking) {
      return withTransaction(() => {
        const claimed = db.prepare(
          `UPDATE waitlist_offers
           SET status = 'accepted'
           WHERE id = ? AND status = 'pending' AND expires_at > ?`
        ).run(id, now);
        if (claimed.changes !== 1) return null;
        const offer = selectWaitlistOfferStmt.get(id);
        const entry = updateWaitlistEntryStatusStmt.run(
          'accepted',
          offer.waitlist_entry_id,
          'offered'
        );
        if (entry.changes !== 1) {
          throw new Error(`Waitlist entry for offer "${id}" is not active.`);
        }
        const createdBooking = insertBooking(booking);
        const linked = setWaitlistOfferBookingStmt.run(booking.id, id);
        if (linked.changes !== 1) {
          throw new Error(`Could not link booking to accepted offer "${id}".`);
        }
        return createdBooking;
      });
    },

    async expireWaitlistOffer(id, now) {
      return withTransaction(() => {
        const offer = selectWaitlistOfferStmt.get(id);
        if (!offer || offer.status !== 'pending' || offer.expires_at > now) return null;
        const expired = updateWaitlistOfferStatusStmt.run('expired', id);
        if (expired.changes !== 1) return null;
        const released = releaseSeatsStmt.run(offer.quantity, offer.tier_id, offer.quantity);
        if (released.changes !== 1) {
          throw new Error(`Could not release seats for expired offer "${id}".`);
        }
        const entry = updateWaitlistEntryStatusStmt.run(
          'passed',
          offer.waitlist_entry_id,
          'offered'
        );
        if (entry.changes !== 1) {
          throw new Error(`Waitlist entry for offer "${id}" is not active.`);
        }
        return mapWaitlistOffer(selectWaitlistOfferStmt.get(id));
      });
    },

    async listPendingWaitlistOffers() {
      return selectPendingOffersStmt.all().map(mapWaitlistOffer);
    },

    async checkInBooking(reference, checkedInAt, checkedInBy, eventId = null) {
      if (typeof reference !== 'string' || reference.trim() === '') {
        return { checkedIn: false, booking: null };
      }
      const normalizedRef = reference.trim();
      const targetEventId = eventId ?? null;
      const result = checkInBookingStmt.run(
        checkedInAt,
        checkedInBy,
        normalizedRef,
        targetEventId,
        targetEventId
      );
      const booking = mapBookingRow(selectBookingByReferenceStmt.get(normalizedRef));
      return {
        checkedIn: result.changes === 1,
        booking,
      };
    },
  };
}
