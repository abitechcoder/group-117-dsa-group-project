import { DomainError } from '../domain/errors.js';
import { createClock } from '../lib/clock.js';

const DEFAULT_WINDOW_MS = 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = 30;

/**
 * Extracts a normalized client IP address from an incoming HTTP request.
 * @param {import('node:http').IncomingMessage} req
 * @returns {string}
 */
export function getClientIp(req) {
  const remote = req?.socket?.remoteAddress || 'unknown';
  return String(remote).replace(/^::ffff:/, '');
}

/**
 * Creates a sliding-window per-IP rate limiter.
 * @param {{ windowMs?: number, maxAttempts?: number, clock?: ReturnType<import('./clock.js').createClock> }} [options]
 */
export function createRateLimiter({
  windowMs = DEFAULT_WINDOW_MS,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  clock = createClock(),
} = {}) {
  if (!Number.isSafeInteger(windowMs) || windowMs < 1) {
    throw new TypeError('windowMs must be a positive integer.');
  }
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
    throw new TypeError('maxAttempts must be a positive integer.');
  }

  const hitsByIp = new Map();

  function prune(timestamps, nowMs) {
    const cutoff = nowMs - windowMs;
    while (timestamps.length > 0 && timestamps[0] <= cutoff) {
      timestamps.shift();
    }
  }

  return {
    check(ip) {
      const key = String(ip || 'unknown');
      const nowMs = clock.now().getTime();
      let timestamps = hitsByIp.get(key);
      if (!timestamps) {
        timestamps = [];
        hitsByIp.set(key, timestamps);
      }
      prune(timestamps, nowMs);

      if (timestamps.length >= maxAttempts) {
        const retryAfterMs = Math.max(1000, timestamps[0] + windowMs - nowMs);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        };
      }

      timestamps.push(nowMs);
      return {
        allowed: true,
        remaining: maxAttempts - timestamps.length,
        retryAfterSeconds: 0,
      };
    },

    assertAllowed(req, res) {
      const result = this.check(getClientIp(req));
      if (!result.allowed) {
        if (res && !res.headersSent) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        throw new DomainError(
          'RATE_LIMITED',
          'Too many attempts from this IP. Please try again shortly.'
        );
      }
      return result;
    },
  };
}
