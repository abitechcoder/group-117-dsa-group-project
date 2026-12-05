import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/http/app.js';
import { signToken } from '../src/lib/token.js';

const TOKEN_SECRET = 'auth-test-secret-with-at-least-thirty-two-characters';

describe('Build 7 authentication and authorization', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createApp({ tokenSecret: TOKEN_SECRET });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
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
    return { status: response.status, data: await response.json() };
  }

  async function signup(email, role = 'attendee', name = 'Test User') {
    return request('/api/auth/signup', {
      method: 'POST',
      body: { email, role, name, password: 'correct-horse-battery' },
    });
  }

  it('signs up, stores only a password hash, and returns a usable signed token', async () => {
    const result = await signup('attendee@example.test');
    assert.equal(result.status, 201);
    assert.equal(result.data.user.email, 'attendee@example.test');
    assert.equal(result.data.user.role, 'attendee');
    assert.equal(typeof result.data.token, 'string');
    assert.equal('password' in result.data, false);
    assert.equal('passwordHash' in result.data.user, false);

    const me = await request('/api/auth/me', { token: result.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.id, result.data.user.id);
    assert.equal('passwordHash' in me.data.user, false);
  });

  it('rejects duplicate email and invalid signup inputs', async () => {
    await signup('duplicate@example.test');
    const duplicate = await signup('DUPLICATE@example.test');
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.data.error.code, 'EMAIL_TAKEN');

    const shortPassword = await request('/api/auth/signup', {
      method: 'POST',
      body: { email: 'short@example.test', password: 'short', role: 'attendee' },
    });
    assert.equal(shortPassword.status, 400);
    assert.equal(shortPassword.data.error.code, 'VALIDATION');
  });

  it('logs in with correct credentials and gives identical errors for unknown email and wrong password', async () => {
    await signup('login@example.test');
    const success = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'LOGIN@example.test', password: 'correct-horse-battery' },
    });
    assert.equal(success.status, 200);
    assert.equal(typeof success.data.token, 'string');

    const wrongPassword = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'login@example.test', password: 'wrong-password' },
    });
    const unknownEmail = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'missing@example.test', password: 'wrong-password' },
    });
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.deepEqual(wrongPassword.data.error, unknownEmail.data.error);
    assert.equal(wrongPassword.data.error.code, 'INVALID_CREDENTIALS');
  });

  it('rejects missing, edited, expired, and unsupported-algorithm tokens', async () => {
    const missing = await request('/api/auth/me');
    assert.equal(missing.status, 401);
    assert.equal(missing.data.error.code, 'UNAUTHENTICATED');

    const created = await signup('token@example.test');
    const lastCharacter = created.data.token.at(-1);
    const editedToken = `${created.data.token.slice(0, -1)}${lastCharacter === 'a' ? 'b' : 'a'}`;
    const edited = await request('/api/auth/me', { token: editedToken });
    assert.equal(edited.status, 401);

    const expiredToken = signToken(
      { id: 'expired', email: 'expired@example.test', role: 'attendee' },
      TOKEN_SECRET,
      { now: Math.floor(Date.now() / 1000) - 120, expiresInSeconds: 60 }
    );
    const expired = await request('/api/auth/me', { token: expiredToken });
    assert.equal(expired.status, 401);

    const [header, payload] = created.data.token.split('.');
    const unsupportedHeader = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url');
    const unsupported = await request('/api/auth/me', {
      token: `${unsupportedHeader}.${payload}.${header}`,
    });
    assert.equal(unsupported.status, 401);
  });

  it('enforces roles and event ownership on the server', async () => {
    const attendee = await signup('role-attendee@example.test');
    const owner = await signup('owner@example.test', 'organizer');
    const otherOrganizer = await signup('other-organizer@example.test', 'organizer');

    const forbiddenCreate = await request('/api/events', {
      method: 'POST',
      token: attendee.data.token,
      body: { title: 'Forbidden', city: 'Lagos', startsAt: '2027-01-01T10:00:00Z' },
    });
    assert.equal(forbiddenCreate.status, 403);
    assert.equal(forbiddenCreate.data.error.code, 'FORBIDDEN');

    const event = await request('/api/events', {
      method: 'POST',
      token: owner.data.token,
      body: { title: 'Owner event', city: 'Lagos', startsAt: '2027-01-01T10:00:00Z' },
    });
    const forbiddenEdit = await request(`/api/events/${event.data.id}/tiers`, {
      method: 'POST',
      token: otherOrganizer.data.token,
      body: { name: 'General', priceCents: 50000, capacity: 10 },
    });
    assert.equal(forbiddenEdit.status, 403);
    assert.equal(forbiddenEdit.data.error.code, 'FORBIDDEN');

    const wrongRole = await request('/api/bookings', {
      method: 'POST',
      token: owner.data.token,
      body: { tierId: 'some-tier', quantity: 1 },
    });
    assert.equal(wrongRole.status, 403);
    assert.equal(wrongRole.data.error.code, 'FORBIDDEN');
  });

  it('attendees can only list, read, and cancel their own bookings', async () => {
    const organizer = await signup('booking-owner-organizer@example.test', 'organizer');
    const attendeeA = await signup('booking-a@example.test');
    const attendeeB = await signup('booking-b@example.test');
    const event = await request('/api/events', {
      method: 'POST',
      token: organizer.data.token,
      body: { title: 'Private booking event', city: 'Lagos', startsAt: '2027-01-01T10:00:00Z' },
    });
    const tier = await request(`/api/events/${event.data.id}/tiers`, {
      method: 'POST',
      token: organizer.data.token,
      body: { name: 'General', priceCents: 50000, capacity: 10 },
    });
    const booking = await request('/api/bookings', {
      method: 'POST',
      token: attendeeA.data.token,
      body: { tierId: tier.data.id, attendeeName: 'Attendee A', quantity: 1 },
    });

    const ownerList = await request('/api/bookings', { token: attendeeA.data.token });
    assert.equal(ownerList.data.bookings.length, 1);
    const otherList = await request('/api/bookings', { token: attendeeB.data.token });
    assert.deepEqual(otherList.data.bookings, []);

    const otherRead = await request(`/api/bookings/${booking.data.reference}`, {
      token: attendeeB.data.token,
    });
    assert.equal(otherRead.status, 404);
    assert.equal(otherRead.data.error.code, 'NOT_FOUND');
    const otherCancel = await request(`/api/bookings/${booking.data.reference}/cancel`, {
      method: 'POST',
      token: attendeeB.data.token,
    });
    assert.equal(otherCancel.status, 404);
    assert.equal(otherCancel.data.error.code, 'NOT_FOUND');
  });
});
