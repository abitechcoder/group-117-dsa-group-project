import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

const TOKEN_LIFETIME_SECONDS = 60 * 60;

function requireSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TypeError('JWT_SECRET must contain at least 32 characters.');
  }
  return secret;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signature(input, secret) {
  return createHmac('sha256', secret).update(input).digest();
}

export function signToken(user, secret = process.env.JWT_SECRET, options = {}) {
  const key = requireSecret(secret);
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const lifetime = options.expiresInSeconds ?? TOKEN_LIFETIME_SECONDS;
  if (!Number.isSafeInteger(lifetime) || lifetime < 1) {
    throw new TypeError('Token lifetime must be a positive whole number of seconds.');
  }
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    sub: user.id,
    email: user.email,
    role: user.role,
    iat: now,
    exp: now + lifetime,
  });
  const content = `${header}.${payload}`;
  return `${content}.${signature(content, key).toString('base64url')}`;
}

export function verifyToken(token, secret = process.env.JWT_SECRET, options = {}) {
  const key = requireSecret(secret);
  if (typeof token !== 'string') {
    throw new DomainError('UNAUTHENTICATED', 'A valid bearer token is required.');
  }

  try {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Malformed token.');
    const [headerPart, payloadPart, signaturePart] = parts;
    const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
    if (!header || header.alg !== 'HS256') throw new Error('Unsupported token algorithm.');

    const suppliedSignature = Buffer.from(signaturePart, 'base64url');
    const expectedSignature = signature(`${headerPart}.${payloadPart}`, key);
    if (
      suppliedSignature.length !== expectedSignature.length ||
      !timingSafeEqual(suppliedSignature, expectedSignature)
    ) {
      throw new Error('Invalid token signature.');
    }

    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    const now = options.now ?? Math.floor(Date.now() / 1000);
    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      !['attendee', 'organizer', 'staff'].includes(payload.role) ||
      !Number.isSafeInteger(payload.exp) ||
      !Number.isSafeInteger(payload.iat) ||
      payload.exp <= now ||
      payload.iat > now
    ) {
      throw new Error('Invalid or expired token claims.');
    }
    return payload;
  } catch {
    throw new DomainError('UNAUTHENTICATED', 'A valid bearer token is required.');
  }
}
