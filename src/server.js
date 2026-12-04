import { createServer } from 'node:http';
import { DomainError } from './domain/errors.js';

export async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new DomainError('VALIDATION', 'Invalid JSON payload');
  }
}

export function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function mapErrorToHttp(err) {
  if (err instanceof DomainError) {
    if (err.code === 'SOLD_OUT') {
      return { status: 409, body: { code: err.code, error: err.message, details: err.details } };
    }
    if (err.code === 'NOT_FOUND') {
      return { status: 404, body: { code: err.code, error: err.message, details: err.details } };
    }
    if (err.code === 'VALIDATION') {
      return { status: 400, body: { code: err.code, error: err.message, details: err.details } };
    }
  }
  return { status: 500, body: { code: 'INTERNAL_ERROR', error: 'Unexpected server error' } };
}

export function createAppServer({ bookingRepo }) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        return sendJson(res, 200, { status: 'ok' });
      }

      if (req.method === 'GET' && url.pathname === '/api/events') {
        const events = bookingRepo.listEvents();
        return sendJson(res, 200, { events });
      }

      if (req.method === 'POST' && url.pathname === '/api/events') {
        const body = await readJsonBody(req);
        const event = bookingRepo.createEvent(body);
        return sendJson(res, 201, { event });
      }

      if (req.method === 'POST' && url.pathname === '/api/tiers') {
        const body = await readJsonBody(req);
        const tier = bookingRepo.createTier(body);
        return sendJson(res, 201, { tier });
      }

      if (req.method === 'POST' && url.pathname === '/api/bookings') {
        const body = await readJsonBody(req);
        const booking = bookingRepo.bookTickets(body);
        return sendJson(res, 201, { booking });
      }

      if (req.method === 'GET' && url.pathname.startsWith('/api/bookings/')) {
        const reference = url.pathname.split('/').pop();
        const booking = bookingRepo.getBookingByReference(reference);
        if (!booking) {
          throw new DomainError('NOT_FOUND', 'Booking not found', { reference });
        }
        return sendJson(res, 200, { booking });
      }

      throw new DomainError('NOT_FOUND', 'Route not found', { path: url.pathname });
    } catch (err) {
      const { status, body } = mapErrorToHttp(err);
      return sendJson(res, status, body);
    }
  });
}
