import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';

/**
 * Creates a mock payment gateway.
 * It never accepts or inspects card numbers.
 */
export function createMockPaymentGateway() {
  return {
    /**
     * Simulates charging a booking in whole cents.
     * @param {{ amountCents: number, reference?: string, outcome?: string, decline?: boolean }} input
     */
    async charge(input = {}) {
      const { amountCents, reference, outcome = 'approve', decline = false } = input;

      if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
        throw new DomainError('VALIDATION', 'amountCents must be a non-negative integer.');
      }

      if (decline === true || outcome === 'decline') {
        return {
          ok: false,
          status: 'declined',
          reason: 'PAYMENT_DECLINED',
          message: 'Payment was declined by the mock gateway.',
        };
      }

      return {
        ok: true,
        status: 'succeeded',
        transactionId: newId(),
        amountCents,
        reference: reference ?? null,
      };
    },
  };
}
