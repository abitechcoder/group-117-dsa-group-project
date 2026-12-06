import { DomainError } from '../domain/errors.js';

export function createSeatService(repository, waitlistService) {
  if (!repository) throw new TypeError('seatService requires a repository.');
  if (!waitlistService) throw new TypeError('seatService requires a waitlistService.');

  return {
    async offerFreedSeats(tierId) {
      const tier = await repository.getTierById(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', `Tier "${tierId}" was not found.`);
      return waitlistService.offerAvailableSeats(tierId);
    },
  };
}
