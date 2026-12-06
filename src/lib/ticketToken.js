import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

function requireTicketSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TypeError('TICKET_SECRET must contain at least 32 characters.');
  }
  return secret;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signContent(content, secret) {
  return createHmac('sha256', secret).update(content).digest();
}

/**
 * Signs a ticket token containing only the booking reference and issued-at timestamp.
 * Never includes personal data such as attendee name or email.
 * @param {string} bookingReference
 * @param {string} [secret]
 * @param {{ now?: number }} [options]
 * @returns {string}
 */
export function signTicketToken(
  bookingReference,
  secret = process.env.TICKET_SECRET,
  options = {}
) {
  const key = requireTicketSecret(secret);
  if (typeof bookingReference !== 'string' || bookingReference.trim().length === 0) {
    throw new DomainError('VALIDATION', 'bookingReference must be a non-empty string.');
  }
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new TypeError('Issued-at timestamp must be a non-negative integer.');
  }

  const payload = encode({
    ref: bookingReference.trim().toUpperCase(),
    iat: now,
  });
  const sig = signContent(payload, key).toString('base64url');
  return `${payload}.${sig}`;
}

/**
 * Verifies a signed ticket token using constant-time HMAC-SHA256 comparison.
 * @param {string} token
 * @param {string} [secret]
 * @returns {{ ref: string, iat: number }}
 */
export function verifyTicketToken(token, secret = process.env.TICKET_SECRET) {
  const key = requireTicketSecret(secret);
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new DomainError('INVALID', 'Ticket code is invalid.');
  }

  try {
    const parts = token.trim().split('.');
    if (parts.length !== 2) {
      throw new Error('Malformed ticket token.');
    }
    const [payloadPart, signaturePart] = parts;
    if (!payloadPart || !signaturePart) {
      throw new Error('Malformed ticket token.');
    }

    const suppliedSignature = Buffer.from(signaturePart, 'base64url');
    const expectedSignature = signContent(payloadPart, key);
    if (
      suppliedSignature.length !== expectedSignature.length ||
      !timingSafeEqual(suppliedSignature, expectedSignature)
    ) {
      throw new Error('Invalid ticket token signature.');
    }

    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      typeof payload.ref !== 'string' ||
      payload.ref.trim().length === 0 ||
      !Number.isSafeInteger(payload.iat) ||
      payload.iat < 0
    ) {
      throw new Error('Invalid ticket token payload.');
    }

    // Ensure no unexpected personal fields exist in the payload.
    const keys = Object.keys(payload);
    if (keys.length !== 2 || !keys.includes('ref') || !keys.includes('iat')) {
      throw new Error('Unexpected fields in ticket token payload.');
    }

    return {
      ref: payload.ref.trim().toUpperCase(),
      iat: payload.iat,
    };
  } catch {
    throw new DomainError('INVALID', 'Ticket code is invalid.');
  }
}
