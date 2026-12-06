import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError } from '../domain/errors.js';
import { createMockPaymentGateway } from '../lib/mockPaymentGateway.js';
import { createMemoryRepository } from '../repositories/memory.js';
import { createBookingService } from '../services/bookingService.js';
import { createEventService } from '../services/eventService.js';
import { createAuthService } from '../services/authService.js';
import { createWaitlistService } from '../services/waitlistService.js';
import { createSeatService } from '../services/seatService.js';
import { createCheckinService } from '../services/checkinService.js';
import { createClock } from '../lib/clock.js';
import { createRateLimiter } from '../lib/rateLimit.js';
import { applySecurityHeaders } from './securityHeaders.js';
import { createRouter } from './router.js';
import { registerApiRoutes } from './routes.js';
import { registerAuthRoutes } from '../routes/auth.js';

const DEFAULT_PUBLIC_DIR = fileURLToPath(new URL('../../public', import.meta.url));
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
});

const ERROR_STATUS_MAP = Object.freeze({
  VALIDATION: 400,
  INVALID: 400,
  INVALID_JSON: 400,
  INVALID_PATH: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  EMAIL_TAKEN: 409,
  PAYMENT_DECLINED: 402,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  INVALID_TRANSITION: 409,
  ALREADY_CHECKED_IN: 409,
  WRONG_EVENT: 409,
  BOOKING_EXPIRED: 409,
  OFFER_EXPIRED: 409,
  NOT_SOLD_OUT: 409,
  ALREADY_ON_WAITLIST: 409,
  RATE_LIMITED: 429,
  PAYMENT_REFUND_FAILED: 502,
  EVENT_STARTED: 409,
  SOLD_OUT: 409,
  ALREADY_CANCELLED: 409,
  PAYLOAD_TOO_LARGE: 413,
});

/**
 * Sends a JSON response.
 * @param {http.ServerResponse} res
 * @param {number} statusCode
 * @param {unknown} payload
 */
export function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/**
 * Sends a standardized JSON error response: {"error":{"code","message"}}.
 * @param {http.ServerResponse} res
 * @param {number} statusCode
 * @param {string} code
 * @param {string} message
 */
export function sendError(res, statusCode, code, message) {
  sendJson(res, statusCode, {
    error: { code, message },
  });
}

async function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        settled = true;
        req.destroy();
        reject(new DomainError('PAYLOAD_TOO_LARGE', 'Request body is too large.'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      reject(new DomainError('VALIDATION', 'Failed to read request body.'));
    });
  });
}

async function parseJsonBodyIfPresent(req) {
  const method = String(req.method || 'GET').toUpperCase();
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  const expectsJson = contentType.includes('application/json');
  const hasBodyMethod = method === 'POST' || method === 'PUT' || method === 'PATCH';

  if (!expectsJson && !hasBodyMethod) {
    return undefined;
  }

  const raw = await readRawBody(req);
  if (raw.trim().length === 0) {
    return undefined;
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw new DomainError('INVALID_JSON', 'Request body must be valid JSON.');
  }
}

function isWithinRoot(rootDir, targetPath) {
  return targetPath === rootDir || targetPath.startsWith(rootDir + path.sep);
}

async function serveStaticFile(req, res, pathname, publicDir) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return sendError(res, 400, 'INVALID_PATH', 'Malformed request path.');
  }

  if (decodedPath.includes('\0')) {
    return sendError(res, 400, 'INVALID_PATH', 'Malformed request path.');
  }

  const rootDir = path.resolve(publicDir);
  const relativePath = decodedPath.replace(/^\/+/, '') || 'index.html';
  let targetPath = path.resolve(rootDir, relativePath);

  if (!isWithinRoot(rootDir, targetPath)) {
    return sendError(res, 403, 'FORBIDDEN', 'Access denied.');
  }

  let stats;
  try {
    stats = await fs.stat(targetPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return sendError(res, 404, 'NOT_FOUND', 'Not found.');
    }
    throw err;
  }

  if (stats.isDirectory()) {
    targetPath = path.resolve(targetPath, 'index.html');
    if (!isWithinRoot(rootDir, targetPath)) {
      return sendError(res, 403, 'FORBIDDEN', 'Access denied.');
    }
    try {
      stats = await fs.stat(targetPath);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return sendError(res, 404, 'NOT_FOUND', 'Not found.');
      }
      throw err;
    }
  }

  const [realRoot, realTarget] = await Promise.all([
    fs.realpath(rootDir),
    fs.realpath(targetPath),
  ]);
  if (!isWithinRoot(realRoot, realTarget)) {
    return sendError(res, 403, 'FORBIDDEN', 'Access denied.');
  }

  const ext = path.extname(realTarget).toLowerCase();
  const contentType = CONTENT_TYPES[ext] || 'application/octet-stream';
  const data = await fs.readFile(realTarget);

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': data.byteLength,
  });

  if (String(req.method || 'GET').toUpperCase() === 'HEAD') {
    res.end();
    return;
  }
  res.end(data);
}

/**
 * Creates the HTTP server with /health, router dispatch, JSON error handling,
 * and safe static file serving from public/.
 * @param {{
 *   publicDir?: string,
 *   router?: import('./router.js').Router,
 *   tokenSecret?: string,
 *   repository?: ReturnType<import('../repositories/memory.js').createMemoryRepository>
 * }} [options]
 * @returns {http.Server}
 */
export function createApp(options = {}) {
  const publicDir = options.publicDir ?? DEFAULT_PUBLIC_DIR;
  const router = options.router ?? createRouter();

  router.get('/health', ({ res }) => {
    sendJson(res, 200, { status: 'ok' });
  });

  if (options.registerApi !== false) {
    const repository = options.repository ?? createMemoryRepository();
    const tokenSecret = options.tokenSecret ?? process.env.JWT_SECRET;
    const ticketSecret = options.ticketSecret ?? process.env.TICKET_SECRET;
    const authService = options.authService ?? createAuthService(repository, tokenSecret);
    const paymentGateway = options.paymentGateway ?? createMockPaymentGateway();
    const clock = options.clock ?? createClock();
    const eventService = options.eventService ?? createEventService(repository);
    const waitlistService =
      options.waitlistService ?? createWaitlistService(repository, { clock });
    const seatService = options.seatService ?? createSeatService(repository, waitlistService);
    const bookingService =
      options.bookingService ??
      createBookingService(repository, paymentGateway, { clock, seatService, ticketSecret });
    const checkinService =
      options.checkinService ?? createCheckinService(repository, { clock, ticketSecret });
    const loginLimiter =
      options.loginLimiter ??
      createRateLimiter({
        clock,
        maxAttempts: options.rateLimit?.loginMaxAttempts ?? 30,
        windowMs: options.rateLimit?.windowMs ?? 60 * 1000,
      });
    const checkinLimiter =
      options.checkinLimiter ??
      createRateLimiter({
        clock,
        maxAttempts: options.rateLimit?.checkinMaxAttempts ?? 60,
        windowMs: options.rateLimit?.windowMs ?? 60 * 1000,
      });

    registerAuthRoutes(router, { authService, sendJson, tokenSecret, loginLimiter });
    registerApiRoutes(router, {
      eventService,
      bookingService,
      waitlistService,
      checkinService,
      checkinLimiter,
      sendJson,
      tokenSecret,
    });
  }

  return http.createServer(async (req, res) => {
    applySecurityHeaders(res);
    try {
      const method = String(req.method || 'GET').toUpperCase();
      const rawUrl = req.url || '/';
      const rawPathname = rawUrl.split('?')[0];
      const url = new URL(rawUrl, 'http://localhost');
      const pathname = url.pathname;

      const body = await parseJsonBodyIfPresent(req);
      const matched = router.match(method, pathname);

      if (matched) {
        await matched.handler({
          req,
          res,
          params: matched.params,
          query: url.searchParams,
          body,
        });
        return;
      }

      if (pathname === '/api' || pathname.startsWith('/api/')) {
        sendError(res, 404, 'NOT_FOUND', 'Route not found.');
        return;
      }

      if (method === 'GET' || method === 'HEAD') {
        await serveStaticFile(req, res, rawPathname, publicDir);
        return;
      }

      sendError(res, 404, 'NOT_FOUND', 'Route not found.');
    } catch (err) {
      if (res.headersSent) {
        res.end();
        return;
      }

      if (err instanceof DomainError) {
        const status = ERROR_STATUS_MAP[err.code] ?? 400;
        sendError(res, status, err.code, err.message);
        return;
      }

      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred.');
    }
  });
}
