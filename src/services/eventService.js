import { DomainError } from '../domain/errors.js';
import { searchEvents as searchEventSummaries } from '../domain/eventSearch.js';
import { newId } from '../domain/ids.js';

function assertObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('VALIDATION', `${label} must be an object.`);
  }
}

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new DomainError('VALIDATION', `${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireSafeInt(value, fieldName, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new DomainError(
      'VALIDATION',
      `${fieldName} must be an integer between ${min} and ${max}.`
    );
  }
  return value;
}

function assertIsoDate(value, fieldName) {
  const calendarMatch = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
  if (calendarMatch) {
    const [, year, month, day] = calendarMatch;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      date.getUTCFullYear() !== Number(year) ||
      date.getUTCMonth() !== Number(month) - 1 ||
      date.getUTCDate() !== Number(day)
    ) {
      throw new DomainError('VALIDATION', `${fieldName} must be a real ISO date.`);
    }
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  if (!value.includes('T') || Number.isNaN(Date.parse(value))) {
    throw new DomainError('VALIDATION', `${fieldName} must be a real ISO date.`);
  }
  return value;
}

function buildSummary(event, tiers) {
  const cheapestTier =
    tiers.length === 0
      ? null
      : tiers.reduce((cheapest, tier) =>
          tier.priceCents < cheapest.priceCents ? tier : cheapest
        );
  const totalSeatsRemaining = tiers.reduce((total, tier) => total + tier.seatsRemaining, 0);

  return {
    id: event.id,
    organizerId: event.organizerId,
    title: event.title,
    city: event.city,
    venue: event.venue,
    startsAt: event.startsAt,
    date: event.startsAt,
    status: event.status,
    published: event.published,
    tierIds: [...event.tierIds],
    tiers,
    cheapestPriceCents: cheapestTier?.priceCents ?? null,
    priceCents: cheapestTier?.priceCents ?? null,
    totalSeatsRemaining,
    seatsRemaining: totalSeatsRemaining,
    availableSeats: totalSeatsRemaining,
    createdAt: event.createdAt,
  };
}

function assertEventOwner(event, organizerId) {
  if (organizerId !== undefined && event.organizerId !== organizerId) {
    throw new DomainError('FORBIDDEN', 'You can only change events that you own.');
  }
}

/**
 * Creates the event service with an injected repository.
 * @param {ReturnType<import('../repositories/memory.js').createMemoryRepository>} repository
 */
export function createEventService(repository) {
  if (!repository) {
    throw new TypeError('eventService requires a repository.');
  }

  return {
    async createEvent(input, organizerId) {
      assertObject(input, 'Event input');
      const title = requireNonEmptyString(input.title, 'title');
      const city = requireNonEmptyString(input.city, 'city');
      const venue = input.venue === undefined ? null : requireNonEmptyString(input.venue, 'venue');
      const rawDate = input.startsAt ?? input.date;
      if (rawDate === undefined) {
        throw new DomainError('VALIDATION', 'startsAt must be a real ISO date.');
      }
      const startsAt = assertIsoDate(requireNonEmptyString(rawDate, 'startsAt'), 'startsAt');

      const event = {
        id: newId(),
        organizerId: organizerId ?? null,
        title,
        city,
        venue,
        startsAt,
        tierIds: [],
        status: 'DRAFT',
        published: false,
        publishedAt: null,
        createdAt: new Date().toISOString(),
      };

      return repository.createEvent(event);
    },

    async addTier(eventId, input, organizerId) {
      const id = requireNonEmptyString(eventId, 'eventId');
      assertObject(input, 'Tier input');

      const event = await repository.getEventById(id);
      if (!event) {
        throw new DomainError('NOT_FOUND', `Event "${id}" was not found.`);
      }
      assertEventOwner(event, organizerId);

      const name = requireNonEmptyString(input.name, 'name');
      const priceCents = requireSafeInt(input.priceCents, 'priceCents', { min: 0 });
      const capacity = requireSafeInt(input.capacity, 'capacity', { min: 1 });

      const tier = {
        id: newId(),
        eventId: event.id,
        name,
        priceCents,
        capacity,
        seatsRemaining: capacity,
        createdAt: new Date().toISOString(),
      };

      return repository.createTier(tier);
    },

    async publishEvent(eventId, organizerId) {
      const id = requireNonEmptyString(eventId, 'eventId');
      const event = await repository.getEventById(id);
      if (!event) {
        throw new DomainError('NOT_FOUND', `Event "${id}" was not found.`);
      }
      assertEventOwner(event, organizerId);

      const tiers = await repository.listTiersByEventId(event.id);
      if (tiers.length === 0) {
        throw new DomainError(
          'INVALID_STATE',
          'An event cannot be published without ticket tiers.'
        );
      }

      return repository.updateEvent({
        ...event,
        status: 'PUBLISHED',
        published: true,
        publishedAt: event.publishedAt ?? new Date().toISOString(),
      });
    },

    async unpublishEvent(eventId, organizerId) {
      const id = requireNonEmptyString(eventId, 'eventId');
      const event = await repository.getEventById(id);
      if (!event) {
        throw new DomainError('NOT_FOUND', `Event "${id}" was not found.`);
      }
      assertEventOwner(event, organizerId);

      return repository.updateEvent({
        ...event,
        status: 'DRAFT',
        published: false,
      });
    },

    async searchEvents(criteria = {}, sortBy = 'date') {
      const events = await repository.listEvents();
      const publishedEvents = events.filter((event) => event.published === true);
      const summaries = await Promise.all(
        publishedEvents.map(async (event) => {
          const tiers = await repository.listTiersByEventId(event.id);
          return buildSummary(event, tiers);
        })
      );

      return searchEventSummaries(summaries, criteria, sortBy);
    },

    async getPublishedEvent(eventId) {
      const event = await repository.getEventById(requireNonEmptyString(eventId, 'eventId'));
      if (!event || event.published !== true) {
        throw new DomainError('NOT_FOUND', 'Event was not found.');
      }
      const tiers = await repository.listTiersByEventId(event.id);
      return buildSummary(event, tiers);
    },

    async listOrganizerEvents(organizerId) {
      const events = await repository.listEvents();
      const ownedEvents = events.filter((event) => event.organizerId === organizerId);
      return Promise.all(ownedEvents.map(async (event) => {
        const tiers = await repository.listTiersByEventId(event.id);
        return buildSummary(event, tiers);
      }));
    },
  };
}
