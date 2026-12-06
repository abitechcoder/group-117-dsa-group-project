function cloneEvent(event) {
  return event ? { ...event, tierIds: [...event.tierIds] } : null;
}

function cloneTier(tier) {
  return tier ? { ...tier } : null;
}

function cloneBooking(booking) {
  return booking ? { ...booking } : null;
}

function cloneWaitlistEntry(entry) {
  return entry ? { ...entry } : null;
}

function cloneWaitlistOffer(offer) {
  return offer ? { ...offer } : null;
}

/**
 * Creates an in-memory repository with async CRUD methods for events, tiers, and bookings.
 */
export function createMemoryRepository() {
  const events = new Map();
  const tiers = new Map();
  const bookingsById = new Map();
  const bookingsByReference = new Map();
  const usersById = new Map();
  const userIdsByEmail = new Map();
  const waitlistEntries = new Map();
  const waitlistOffers = new Map();

  function saveBooking(booking) {
    const record = cloneBooking(booking);
    bookingsById.set(record.id, record);
    bookingsByReference.set(record.reference.toUpperCase(), record);
    return cloneBooking(record);
  }

  return {
    async createUser(user) {
      if (userIdsByEmail.has(user.email)) {
        const error = new Error('Email must be unique.');
        error.code = 'ERR_SQLITE_CONSTRAINT_UNIQUE';
        throw error;
      }
      const record = { ...user };
      usersById.set(record.id, record);
      userIdsByEmail.set(record.email, record.id);
      return { ...record };
    },

    async getUserById(id) {
      const user = usersById.get(id);
      return user ? { ...user } : null;
    },

    async getUserByEmail(email) {
      const id = userIdsByEmail.get(email);
      const user = id ? usersById.get(id) : null;
      return user ? { ...user } : null;
    },

    async createEvent(event) {
      const record = cloneEvent(event);
      events.set(record.id, record);
      return cloneEvent(record);
    },

    async getEventById(id) {
      return cloneEvent(events.get(id) ?? null);
    },

    async updateEvent(event) {
      if (!events.has(event.id)) {
        return null;
      }
      const record = cloneEvent(event);
      events.set(record.id, record);
      return cloneEvent(record);
    },

    async listEvents() {
      return Array.from(events.values(), cloneEvent);
    },

    async createTier(tier) {
      const record = cloneTier(tier);
      tiers.set(record.id, record);
      const event = events.get(record.eventId);
      if (event && !event.tierIds.includes(record.id)) {
        event.tierIds.push(record.id);
      }
      return cloneTier(record);
    },

    async getTierById(id) {
      return cloneTier(tiers.get(id) ?? null);
    },

    async updateTier(tier) {
      if (!tiers.has(tier.id)) {
        return null;
      }
      const record = cloneTier(tier);
      tiers.set(record.id, record);
      return cloneTier(record);
    },

    async reserveSeats(tierId, quantity) {
      const tier = tiers.get(tierId);
      if (!tier) {
        return null;
      }
      if (tier.seatsRemaining < quantity) {
        return { reserved: false, tier: cloneTier(tier) };
      }
      tier.seatsRemaining -= quantity;
      return { reserved: true, tier: cloneTier(tier) };
    },

    async releaseSeats(tierId, quantity) {
      const tier = tiers.get(tierId);
      if (!tier || tier.seatsRemaining + quantity > tier.capacity) {
        return null;
      }
      tier.seatsRemaining += quantity;
      return cloneTier(tier);
    },

    async listTiersByEventId(eventId) {
      const result = [];
      for (const tier of tiers.values()) {
        if (tier.eventId === eventId) {
          result.push(cloneTier(tier));
        }
      }
      return result;
    },

    async createBooking(booking) {
      return saveBooking(booking);
    },

    async getBookingById(id) {
      return cloneBooking(bookingsById.get(id) ?? null);
    },

    async getBookingByReference(reference) {
      if (typeof reference !== 'string') {
        return null;
      }
      return cloneBooking(bookingsByReference.get(reference.trim().toUpperCase()) ?? null);
    },

    async listBookingsByUserId(userId) {
      return Array.from(bookingsById.values())
        .filter((booking) => booking.userId === userId)
        .map(cloneBooking);
    },

    async updateBooking(booking) {
      if (!bookingsById.has(booking.id)) {
        return null;
      }
      return saveBooking(booking);
    },

    async transitionBookingAndReleaseSeats(booking, expectedStatus) {
      const current = bookingsById.get(booking.id);
      const tier = tiers.get(booking.tierId);
      if (!current || current.status !== expectedStatus || !tier) {
        return null;
      }
      if (tier.seatsRemaining + booking.quantity > tier.capacity) {
        return null;
      }
      tier.seatsRemaining += booking.quantity;
      return saveBooking(booking);
    },

    async listPendingBookingsBefore(cutoff) {
      return Array.from(bookingsById.values())
        .filter((booking) => booking.status === 'pending' && booking.createdAt < cutoff)
        .map(cloneBooking);
    },

    async getActiveWaitlistEntry(userId, tierId) {
      for (const entry of waitlistEntries.values()) {
        if (
          entry.userId === userId &&
          entry.tierId === tierId &&
          (entry.status === 'waiting' || entry.status === 'offered')
        ) {
          return cloneWaitlistEntry(entry);
        }
      }
      return null;
    },

    async createWaitlistEntry(entry) {
      for (const existing of waitlistEntries.values()) {
        if (
          existing.userId === entry.userId &&
          existing.tierId === entry.tierId &&
          (existing.status === 'waiting' || existing.status === 'offered')
        ) {
          return null;
        }
      }
      const record = cloneWaitlistEntry(entry);
      waitlistEntries.set(record.id, record);
      return cloneWaitlistEntry(record);
    },

    async listWaitlistEntriesByTier(tierId) {
      return Array.from(waitlistEntries.values())
        .filter((entry) => entry.tierId === tierId && entry.status === 'waiting')
        .sort((left, right) => left.joinedAt.localeCompare(right.joinedAt))
        .map(cloneWaitlistEntry);
    },

    async listWaitlistedTierIds() {
      return [...new Set(
        Array.from(waitlistEntries.values())
          .filter((entry) => entry.status === 'waiting')
          .map((entry) => entry.tierId)
      )];
    },

    async createWaitlistOffer(entryId, offer) {
      const entry = waitlistEntries.get(entryId);
      const tier = tiers.get(offer.tierId);
      if (
        !entry ||
        entry.status !== 'waiting' ||
        !tier ||
        tier.seatsRemaining < offer.quantity
      ) {
        return null;
      }
      tier.seatsRemaining -= offer.quantity;
      entry.status = 'offered';
      waitlistOffers.set(offer.id, cloneWaitlistOffer(offer));
      return cloneWaitlistOffer(offer);
    },

    async listWaitlistOffersByUser(userId) {
      return Array.from(waitlistOffers.values())
        .filter((offer) => offer.userId === userId && offer.status === 'pending')
        .sort((left, right) => left.expiresAt.localeCompare(right.expiresAt))
        .map(cloneWaitlistOffer);
    },

    async getWaitlistOfferById(id) {
      return cloneWaitlistOffer(waitlistOffers.get(id) ?? null);
    },

    async acceptWaitlistOffer(id, now, booking) {
      const offer = waitlistOffers.get(id);
      if (!offer || offer.status !== 'pending' || offer.expiresAt <= now) {
        return null;
      }
      const entry = waitlistEntries.get(offer.waitlistEntryId);
      if (!entry || entry.status !== 'offered') {
        return null;
      }
      offer.status = 'accepted';
      offer.bookingId = booking.id;
      entry.status = 'accepted';
      return saveBooking(booking);
    },

    async expireWaitlistOffer(id, now) {
      const offer = waitlistOffers.get(id);
      if (!offer || offer.status !== 'pending' || offer.expiresAt > now) {
        return null;
      }
      const entry = waitlistEntries.get(offer.waitlistEntryId);
      const tier = tiers.get(offer.tierId);
      if (!entry || !tier || tier.seatsRemaining + offer.quantity > tier.capacity) {
        return null;
      }
      tier.seatsRemaining += offer.quantity;
      offer.status = 'expired';
      entry.status = 'passed';
      return cloneWaitlistOffer(offer);
    },

    async listPendingWaitlistOffers() {
      return Array.from(waitlistOffers.values())
        .filter((offer) => offer.status === 'pending')
        .map(cloneWaitlistOffer);
    },

    async checkInBooking(reference, checkedInAt, checkedInBy, eventId = null) {
      if (typeof reference !== 'string' || reference.trim() === '') {
        return { checkedIn: false, booking: null };
      }
      const booking = bookingsByReference.get(reference.trim().toUpperCase()) ?? null;
      if (!booking) {
        return { checkedIn: false, booking: null };
      }
      if (booking.status !== 'paid' || (eventId && booking.eventId !== eventId)) {
        return { checkedIn: false, booking: cloneBooking(booking) };
      }
      booking.status = 'checked_in';
      booking.checkedInAt = checkedInAt;
      booking.checkedInBy = checkedInBy;
      return { checkedIn: true, booking: cloneBooking(booking) };
    },
  };
}
