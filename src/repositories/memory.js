function cloneEvent(event) {
  return event ? { ...event, tierIds: [...event.tierIds] } : null;
}

function cloneTier(tier) {
  return tier ? { ...tier } : null;
}

function cloneBooking(booking) {
  return booking ? { ...booking } : null;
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
      const record = cloneBooking(booking);
      bookingsById.set(record.id, record);
      bookingsByReference.set(record.reference.toUpperCase(), record);
      return cloneBooking(record);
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
      const record = cloneBooking(booking);
      bookingsById.set(record.id, record);
      bookingsByReference.set(record.reference.toUpperCase(), record);
      return cloneBooking(record);
    },
  };
}
