import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db/connection.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createApp } from '../src/http/app.js';
import { signTicketToken, verifyTicketToken } from '../src/lib/ticketToken.js';
import { createClock } from '../src/lib/clock.js';

const JWT_SECRET = 'jwt-test-secret-with-at-least-thirty-two-characters';
const TICKET_SECRET = 'ticket-test-secret-different-from-jwt-32-chars';

describe('Build 9 QR check-in, security headers, and rate limiting', () => {
  let db;
  let server;
  let baseUrl;
  let currentTime = '2027-01-01T09:00:00.000Z';
  const clock = createClock(() => new Date(currentTime));

  before(async () => {
    db = openDatabase(':memory:');
    const repository = createSqliteRepository(db);
    server = createApp({
      repository,
      tokenSecret: JWT_SECRET,
      ticketSecret: TICKET_SECRET,
      clock,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    db.close();
  });

  async function request(path, { method = 'GET', token, body } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      data: text ? JSON.parse(text) : null,
    };
  }

  async function signup(email, role, name = 'Test User') {
    const res = await request('/api/auth/signup', {
      method: 'POST',
      body: { email, role, name, password: 'correct-horse-battery' },
    });
    assert.equal(res.status, 201);
    return res.data;
  }

  async function createPaidBooking(suffix) {
    const organizer = await signup(`org-${suffix}@example.test`, 'organizer', 'Org');
    const attendee = await signup(`att-${suffix}@example.test`, 'attendee', 'Ada Lovelace');
    const staff = await signup(`staff-${suffix}@example.test`, 'staff', 'Door Staff');

    const event = await request('/api/events', {
      method: 'POST',
      token: organizer.token,
      body: { title: `Event ${suffix}`, city: 'Lagos', startsAt: '2027-02-01T18:00:00Z' },
    });
    const tier = await request(`/api/events/${event.data.id}/tiers`, {
      method: 'POST',
      token: organizer.token,
      body: { name: 'General', priceCents: 50000, capacity: 10 },
    });
    await request(`/api/events/${event.data.id}/publish`, {
      method: 'POST',
      token: organizer.token,
    });

    const booking = await request('/api/bookings', {
      method: 'POST',
      token: attendee.token,
      body: { tierId: tier.data.id, attendeeName: 'Ada Lovelace', quantity: 2 },
    });
    const paid = await request(`/api/bookings/${booking.data.reference}/pay`, {
      method: 'POST',
      token: attendee.token,
      body: {},
    });
    assert.equal(paid.status, 200);
    return { organizer, attendee, staff, event: event.data, booking: paid.data };
  }

  it('signs and verifies ticket tokens without personal data and rejects missing secret', () => {
    assert.throws(() => signTicketToken('BK-1234', ''), TypeError);
    const token = signTicketToken('BK-1234', TICKET_SECRET, { now: 1700000000 });
    const [payloadPart] = token.split('.');
    const decoded = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    assert.deepEqual(decoded, { ref: 'BK-1234', iat: 1700000000 });
    assert.equal('name' in decoded, false);
    assert.equal('email' in decoded, false);

    const verified = verifyTicketToken(token, TICKET_SECRET);
    assert.deepEqual(verified, { ref: 'BK-1234', iat: 1700000000 });

    // Token signed with JWT_SECRET must not verify under TICKET_SECRET.
    assert.throws(() => verifyTicketToken(token, JWT_SECRET), { code: 'INVALID' });
  });

  it('rejects a forged or edited ticket token', async () => {
    const { staff, booking } = await createPaidBooking('forged');
    const valid = booking.ticketToken;
    const tamperedSig = `${valid.slice(0, -1)}${valid.at(-1) === 'a' ? 'b' : 'a'}`;

    const forgedRes = await request('/api/checkin', {
      method: 'POST',
      token: staff.token,
      body: { token: tamperedSig },
    });
    assert.equal(forgedRes.status, 400);
    assert.equal(forgedRes.data.error.code, 'INVALID');

    const garbageRes = await request('/api/checkin', {
      method: 'POST',
      token: staff.token,
      body: { token: 'not.a.valid.token' },
    });
    assert.equal(garbageRes.status, 400);
    assert.equal(garbageRes.data.error.code, 'INVALID');
  });

  it('admits a paid booking once and rejects duplicate scans with first check-in time', async () => {
    const { staff, booking } = await createPaidBooking('dup');
    const firstTime = '2027-01-01T09:05:00.000Z';
    currentTime = firstTime;

    const first = await request('/api/checkin', {
      method: 'POST',
      token: staff.token,
      body: { token: booking.ticketToken },
    });
    assert.equal(first.status, 200);
    assert.equal(first.data.admitted, true);
    assert.equal(first.data.checkedInAt, firstTime);

    currentTime = '2027-01-01T09:10:00.000Z';
    const second = await request('/api/checkin', {
      method: 'POST',
      token: staff.token,
      body: { token: booking.ticketToken },
    });
    assert.equal(second.status, 409);
    assert.equal(second.data.error.code, 'ALREADY_CHECKED_IN');
    assert.match(second.data.error.message, new RegExp(firstTime));
  });

  it('rejects a cancelled or refunded booking code', async () => {
    const { attendee, staff, booking } = await createPaidBooking('cancelled');
    const token = booking.ticketToken;

    const cancelled = await request(`/api/bookings/${booking.reference}/cancel`, {
      method: 'POST',
      token: attendee.token,
    });
    assert.equal(cancelled.status, 200);

    const checkin = await request('/api/checkin', {
      method: 'POST',
      token: staff.token,
      body: { token },
    });
    assert.equal(checkin.status, 409);
    assert.equal(checkin.data.error.code, 'INVALID_STATE');
  });

  it('rejects non-staff roles with FORBIDDEN', async () => {
    const { attendee, organizer, booking } = await createPaidBooking('role');

    const asAttendee = await request('/api/checkin', {
      method: 'POST',
      token: attendee.token,
      body: { token: booking.ticketToken },
    });
    assert.equal(asAttendee.status, 403);
    assert.equal(asAttendee.data.error.code, 'FORBIDDEN');

    const asOrganizer = await request('/api/checkin', {
      method: 'POST',
      token: organizer.token,
      body: { token: booking.ticketToken },
    });
    assert.equal(asOrganizer.status, 403);
    assert.equal(asOrganizer.data.error.code, 'FORBIDDEN');
  });

  it('rejects a ticket scanned at a different event without checking it in', async () => {
    const { staff, booking } = await createPaidBooking('wrong-event');

    const wrongEvent = await request('/api/checkin', {
      method: 'POST',
      token: staff.token,
      body: { token: booking.ticketToken, eventId: 'different-event-id' },
    });
    assert.equal(wrongEvent.status, 409);
    assert.equal(wrongEvent.data.error.code, 'WRONG_EVENT');

    // Ticket must still be usable at its real event.
    const rightEvent = await request('/api/checkin', {
      method: 'POST',
      token: staff.token,
      body: { token: booking.ticketToken, eventId: booking.eventId },
    });
    assert.equal(rightEvent.status, 200);
    assert.equal(rightEvent.data.admitted, true);
  });

  it('admits exactly one when two staff scan the same code simultaneously', async () => {
    const { staff, booking } = await createPaidBooking('concurrent');
    const staff2 = await signup('staff-concurrent-2@example.test', 'staff', 'Door Staff 2');

    const [scan1, scan2] = await Promise.all([
      request('/api/checkin', {
        method: 'POST',
        token: staff.token,
        body: { token: booking.ticketToken },
      }),
      request('/api/checkin', {
        method: 'POST',
        token: staff2.token,
        body: { token: booking.ticketToken },
      }),
    ]);

    const statuses = [scan1.status, scan2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);
    const rejected = scan1.status === 409 ? scan1 : scan2;
    assert.equal(rejected.data.error.code, 'ALREADY_CHECKED_IN');
  });

  it('includes security headers on API and static responses', async () => {
    const apiRes = await fetch(`${baseUrl}/health`);
    const csp = apiRes.headers.get('content-security-policy');
    assert.ok(csp);
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /unsafe-inline/);
    assert.equal(apiRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(apiRes.headers.get('referrer-policy'), 'no-referrer');

    const htmlRes = await fetch(`${baseUrl}/checkin.html`);
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get('x-content-type-options'), 'nosniff');
  });

  it('rate limits login and check-in attempts per IP', async () => {
    const limitedServer = createApp({
      tokenSecret: JWT_SECRET,
      ticketSecret: TICKET_SECRET,
      rateLimit: { loginMaxAttempts: 2, checkinMaxAttempts: 2, windowMs: 60_000 },
    });
    await new Promise((resolve) => limitedServer.listen(0, '127.0.0.1', resolve));
    const limitedUrl = `http://127.0.0.1:${limitedServer.address().port}`;

    try {
      const loginAttempt = () =>
        fetch(`${limitedUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody@example.test', password: 'wrong-password' }),
        });

      const l1 = await loginAttempt();
      const l2 = await loginAttempt();
      const l3 = await loginAttempt();
      assert.equal(l1.status, 401);
      assert.equal(l2.status, 401);
      assert.equal(l3.status, 429);
      assert.ok(l3.headers.get('retry-after'));
      const l3Body = await l3.json();
      assert.equal(l3Body.error.code, 'RATE_LIMITED');

      const checkinAttempt = () =>
        fetch(`${limitedUrl}/api/checkin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: 'bad' }),
        });

      const c1 = await checkinAttempt();
      const c2 = await checkinAttempt();
      const c3 = await checkinAttempt();
      assert.equal(c1.status, 401);
      assert.equal(c2.status, 401);
      assert.equal(c3.status, 429);
    } finally {
      await new Promise((resolve, reject) => {
        limitedServer.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
