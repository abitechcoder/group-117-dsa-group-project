import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';

/**
 * Creates a mock payment gateway.
 * It never accepts or inspects card numbers.
 */
export function createMockPaymentGateway() {
  const refundsByReference = new Map();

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

    async refund(input = {}) {
      const { amountCents, reference, paymentId } = input;
      if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
        throw new DomainError('VALIDATION', 'amountCents must be a non-negative integer.');
      }
      if (typeof reference !== 'string' || reference.trim() === '') {
        throw new DomainError('VALIDATION', 'A booking reference is required for a refund.');
      }

      const key = reference.trim().toUpperCase();
      const existing = refundsByReference.get(key);
      if (existing) {
        if (existing.amountCents !== amountCents) {
          throw new DomainError('INVALID_STATE', 'A refund already exists for a different amount.');
        }
        return { ...existing };
      }

      const result = {
        ok: true,
        status: 'refunded',
        transactionId: newId(),
        amountCents,
        reference: key,
        paymentId: paymentId ?? null,
      };
      refundsByReference.set(key, result);
      return { ...result };
    },
  };
}
