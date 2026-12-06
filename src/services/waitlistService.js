import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import { createClock } from '../lib/clock.js';

const OFFER_HOLD_MS = 10 * 60 * 1000;

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError('VALIDATION', `${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireQuantity(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 10) {
    throw new DomainError('VALIDATION', 'quantity must be an integer between 1 and 10.');
  }
  return value;
}

async function generateUniqueReference(repository) {
  let reference = newReference();
  while (await repository.getBookingByReference(reference)) {
    reference = newReference();
  }
  return reference;
}

export function createWaitlistService(repository, { clock = createClock() } = {}) {
  if (!repository) throw new TypeError('waitlistService requires a repository.');

  async function offerAvailableSeats(tierId) {
    const offers = [];
    while (true) {
      const tier = await repository.getTierById(tierId);
      if (!tier || tier.seatsRemaining < 1) return offers;
      const [entry] = await repository.listWaitlistEntriesByTier(tierId);
      if (!entry || entry.quantity > tier.seatsRemaining) return offers;

      const createdAt = clock.now();
      const offer = await repository.createWaitlistOffer(entry.id, {
        id: newId(),
        waitlistEntryId: entry.id,
        userId: entry.userId,
        eventId: entry.eventId,
        tierId: entry.tierId,
        quantity: entry.quantity,
        status: 'pending',
        createdAt: createdAt.toISOString(),
        expiresAt: new Date(createdAt.getTime() + OFFER_HOLD_MS).toISOString(),
      });
      if (!offer) return offers;
      offers.push(offer);
    }
  }

  return {
    async joinWaitlist(input, userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new DomainError('VALIDATION', 'Waitlist input must be an object.');
      }
      const tierId = requireNonEmptyString(input.tierId, 'tierId');
      const tier = await repository.getTierById(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', `Tier "${tierId}" was not found.`);
      if (tier.seatsRemaining > 0) {
        throw new DomainError('NOT_SOLD_OUT', 'You can only join a waitlist for a sold-out tier.');
      }

      const quantity = input.quantity === undefined ? 1 : requireQuantity(input.quantity);
      const existing = await repository.getActiveWaitlistEntry(callerId, tierId);
      if (existing) {
        throw new DomainError('ALREADY_ON_WAITLIST', "You are already on this tier's waitlist.");
      }

      const entry = await repository.createWaitlistEntry({
        id: newId(),
        userId: callerId,
        eventId: tier.eventId,
        tierId,
        quantity,
        status: 'waiting',
        joinedAt: clock.now().toISOString(),
      });
      if (!entry) {
        throw new DomainError('ALREADY_ON_WAITLIST', "You are already on this tier's waitlist.");
      }
      return entry;
    },

    async listOffers(userId) {
      const offers = await repository.listWaitlistOffersByUser(
        requireNonEmptyString(userId, 'userId')
      );
      return Promise.all(offers.map(async (offer) => {
        const [event, tier] = await Promise.all([
          repository.getEventById(offer.eventId),
          repository.getTierById(offer.tierId),
        ]);
        if (!event || !tier) {
          throw new DomainError('NOT_FOUND', `Details for waitlist offer "${offer.id}" were not found.`);
        }
        return {
          ...offer,
          eventTitle: event.title,
          tierName: tier.name,
          priceCents: tier.priceCents,
        };
      }));
    },

    async acceptOffer(offerId, userId) {
      const callerId = requireNonEmptyString(userId, 'userId');
      const id = requireNonEmptyString(offerId, 'offerId');
      const offer = await repository.getWaitlistOfferById(id);
      if (!offer || offer.userId !== callerId) {
        throw new DomainError('NOT_FOUND', `Waitlist offer "${id}" was not found.`);
      }
      const now = clock.now();
      if (offer.status !== 'pending' || Date.parse(offer.expiresAt) <= now.getTime()) {
        throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired.');
      }

      const tier = await repository.getTierById(offer.tierId);
      if (!tier) throw new DomainError('NOT_FOUND', `Tier "${offer.tierId}" was not found.`);
      const user = await repository.getUserById(callerId);
      const totalCents = tier.priceCents * offer.quantity;
      if (!Number.isSafeInteger(totalCents)) {
        throw new DomainError('VALIDATION', 'Booking total must be a whole safe integer in cents.');
      }
      const booking = {
        id: newId(),
        reference: await generateUniqueReference(repository),
        userId: callerId,
        eventId: offer.eventId,
        tierId: offer.tierId,
        attendeeName: user?.name ?? callerId,
        quantity: offer.quantity,
        unitPriceCents: tier.priceCents,
        totalCents,
        refundCents: 0,
        status: 'pending',
        createdAt: now.toISOString(),
        paidAt: null,
        cancelledAt: null,
      };
      const accepted = await repository.acceptWaitlistOffer(id, now.toISOString(), booking);
      if (!accepted) {
        const latest = await repository.getWaitlistOfferById(id);
        if (latest?.status === 'pending' && Date.parse(latest.expiresAt) <= clock.now().getTime()) {
          throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired.');
        }
        throw new DomainError('INVALID_TRANSITION', 'This waitlist offer is no longer available.');
      }
      return accepted;
    },

    async offerAvailableSeats(tierId) {
      return offerAvailableSeats(requireNonEmptyString(tierId, 'tierId'));
    },

    async processAvailableSeats() {
      const tierIds = await repository.listWaitlistedTierIds();
      const offers = [];
      for (const tierId of tierIds) {
        offers.push(...await offerAvailableSeats(tierId));
      }
      return offers;
    },

    async expireOffers(now = clock.now()) {
      const timestamp = now.toISOString();
      const offers = await repository.listPendingWaitlistOffers();
      const expired = [];
      for (const offer of offers) {
        if (Date.parse(offer.expiresAt) > now.getTime()) continue;
        const result = await repository.expireWaitlistOffer(offer.id, timestamp);
        if (!result) continue;
        expired.push(result);
        await offerAvailableSeats(offer.tierId);
      }
      return expired;
    },
  };
}
