import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/http/app.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';

const TOKEN_SECRET = 'test-secret-with-more-than-thirty-two-characters';
const testTokens = new Map();

async function request(baseUrl, path, { method = 'GET', userId, body } = {}) {
  const headers = {};
  if (userId !== undefined) {
    headers.Authorization = `Bearer ${testTokens.get(userId)}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = await res.json();
  return { status: res.status, data };
}

describe('Build 4 REST API', () => {
  let server;
  let baseUrl;
  let chargeCalls;
  let refundCalls;
  const users = [
    ['org-1', 'organizer'],
    ['user-ada', 'attendee'],
    ['user-bayo', 'attendee'],
    ['user-chidi', 'attendee'],
  ];

  beforeEach(async () => {
    testTokens.clear();
    chargeCalls = 0;
    refundCalls = 0;
    const baseGateway = createMockPaymentGateway();
    const paymentGateway = {
      async charge(input) {
        chargeCalls += 1;
        return baseGateway.charge(input);
      },
      async refund(input) {
        refundCalls += 1;
        return baseGateway.refund(input);
      },
    };

    server = createApp({ paymentGateway, tokenSecret: TOKEN_SECRET });
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
    for (const [id, role] of users) {
      const response = await fetch(`${baseUrl}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: `${id}@example.test`,
          name: id,
          password: 'a-long-test-password',
          role,
        }),
      });
      const data = await response.json();
      testTokens.set(id, data.token);
    }
  });

  afterEach(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('requires a bearer token on protected endpoints with standard error shape', async () => {
    const res = await request(baseUrl, '/api/events', {
      method: 'POST',
      body: {
        title: 'No Auth Event',
        city: 'Lagos',
        startsAt: '2026-12-20T18:00:00Z',
      },
    });
    assert.equal(res.status, 401);
    assert.equal(res.data.error.code, 'UNAUTHENTICATED');
    assert.equal(typeof res.data.error.message, 'string');
  });

  it('S02-S05: creates, adds tiers, publishes, unpublishes, searches, filters, and sorts events', async () => {
    // Reject invalid event creation
    const badEvent = await request(baseUrl, '/api/events', {
      method: 'POST',
      userId: 'org-1',
      body: { title: '', city: 'Lagos', startsAt: 'not-a-date' },
    });
    assert.equal(badEvent.status, 400);
    assert.equal(badEvent.data.error.code, 'VALIDATION');

    // Create two events
    const lagosRes = await request(baseUrl, '/api/events', {
      method: 'POST',
      userId: 'org-1',
      body: {
        title: 'Lagos Tech Meetup',
        city: 'Lagos',
        venue: 'Landmark',
        startsAt: '2026-12-10T18:00:00Z',
      },
    });
    assert.equal(lagosRes.status, 201);
    assert.equal(lagosRes.data.status, 'DRAFT');
    assert.equal(lagosRes.data.published, false);

    const abujaRes = await request(baseUrl, '/api/events', {
      method: 'POST',
      userId: 'org-1',
      body: {
        title: 'Abuja Jazz Night',
        city: 'Abuja',
        venue: 'Transcorp',
        startsAt: '2026-12-05T17:00:00Z',
      },
    });
    assert.equal(abujaRes.status, 201);

    // Drafts are hidden from GET /api/events
    const emptyPublic = await request(baseUrl, '/api/events');
    assert.equal(emptyPublic.status, 200);
    assert.deepEqual(emptyPublic.data.events, []);

    // Publishing tierless event fails with INVALID_STATE
    const tierlessPub = await request(baseUrl, `/api/events/${lagosRes.data.id}/publish`, {
      method: 'POST',
      userId: 'org-1',
    });
    assert.equal(tierlessPub.status, 409);
    assert.equal(tierlessPub.data.error.code, 'INVALID_STATE');

    // Invalid tier rejected
    const badTier = await request(baseUrl, `/api/events/${lagosRes.data.id}/tiers`, {
      method: 'POST',
      userId: 'org-1',
      body: { name: 'VIP', priceCents: 10.5, capacity: 10 },
    });
    assert.equal(badTier.status, 400);
    assert.equal(badTier.data.error.code, 'VALIDATION');

    // Unknown event tier rejected
    const missingEventTier = await request(baseUrl, '/api/events/missing-id/tiers', {
      method: 'POST',
      userId: 'org-1',
      body: { name: 'VIP', priceCents: 5000, capacity: 10 },
    });
    assert.equal(missingEventTier.status, 404);
    assert.equal(missingEventTier.data.error.code, 'NOT_FOUND');

    // Add valid tiers
    const lagosTier = await request(baseUrl, `/api/events/${lagosRes.data.id}/tiers`, {
      method: 'POST',
      userId: 'org-1',
      body: { name: 'General', priceCents: 500000, capacity: 100 },
    });
    assert.equal(lagosTier.status, 201);
    assert.equal(lagosTier.data.seatsRemaining, 100);

    const abujaTier = await request(baseUrl, `/api/events/${abujaRes.data.id}/tiers`, {
      method: 'POST',
      userId: 'org-1',
      body: { name: 'Early Bird', priceCents: 200000, capacity: 50 },
    });
    assert.equal(abujaTier.status, 201);

    // Publish both events
    const pub1 = await request(baseUrl, `/api/events/${lagosRes.data.id}/publish`, {
      method: 'POST',
      userId: 'org-1',
    });
    assert.equal(pub1.status, 200);
    assert.equal(pub1.data.published, true);

    const pub2 = await request(baseUrl, `/api/events/${abujaRes.data.id}/publish`, {
      method: 'POST',
      userId: 'org-1',
    });
    assert.equal(pub2.status, 200);

    // Search & filter
    const jazzSearch = await request(baseUrl, '/api/events?q=JAZZ');
    assert.equal(jazzSearch.status, 200);
    assert.equal(jazzSearch.data.events.length, 1);
    assert.equal(jazzSearch.data.events[0].title, 'Abuja Jazz Night');

    const cityFilter = await request(baseUrl, '/api/events?city=lagos');
    assert.equal(cityFilter.status, 200);
    assert.equal(cityFilter.data.events.length, 1);
    assert.equal(cityFilter.data.events[0].title, 'Lagos Tech Meetup');

    const priceSorted = await request(baseUrl, '/api/events?maxPriceCents=500000&sortBy=price');
    assert.equal(priceSorted.status, 200);
    assert.deepEqual(
      priceSorted.data.events.map((e) => e.title),
      ['Abuja Jazz Night', 'Lagos Tech Meetup']
    );

    const dateTo = await request(baseUrl, '/api/events?to=2026-12-05');
    assert.equal(dateTo.status, 200);
    assert.equal(dateTo.data.events.length, 1);
    assert.equal(dateTo.data.events[0].title, 'Abuja Jazz Night');

    const badSort = await request(baseUrl, '/api/events?sortBy=popularity');
    assert.equal(badSort.status, 400);
    assert.equal(badSort.data.error.code, 'VALIDATION');

    // Unpublish hides event
    const unpub = await request(baseUrl, `/api/events/${abujaRes.data.id}/unpublish`, {
      method: 'POST',
      userId: 'org-1',
    });
    assert.equal(unpub.status, 200);
    assert.equal(unpub.data.published, false);

    const afterUnpub = await request(baseUrl, '/api/events');
    assert.equal(afterUnpub.data.events.length, 1);
    assert.equal(afterUnpub.data.events[0].title, 'Lagos Tech Meetup');
  });

  it('S06-S07: books tickets, handles declined/duplicate/foreign payments, and cancels unpaid bookings', async () => {
    const ev = await request(baseUrl, '/api/events', {
      method: 'POST',
      userId: 'org-1',
      body: { title: 'Concert', city: 'Lagos', startsAt: '2026-12-20T19:00:00Z' },
    });
    const tier = await request(baseUrl, `/api/events/${ev.data.id}/tiers`, {
      method: 'POST',
      userId: 'org-1',
      body: { name: 'Standard', priceCents: 2500, capacity: 3 },
    });
    await request(baseUrl, `/api/events/${ev.data.id}/publish`, {
      method: 'POST',
      userId: 'org-1',
    });

    // Invalid quantity
    const badQty = await request(baseUrl, '/api/bookings', {
      method: 'POST',
      userId: 'user-ada',
      body: { tierId: tier.data.id, attendeeName: 'Ada', quantity: 11 },
    });
    assert.equal(badQty.status, 400);
    assert.equal(badQty.data.error.code, 'VALIDATION');

    // Book 2 of 3 seats
    const booking1 = await request(baseUrl, '/api/bookings', {
      method: 'POST',
      userId: 'user-ada',
      body: { tierId: tier.data.id, attendeeName: 'Ada', quantity: 2 },
    });
    assert.equal(booking1.status, 201);
    assert.equal(booking1.data.status, 'pending');
    assert.equal(booking1.data.totalCents, 5000);

    // Oversell rejected
    const oversell = await request(baseUrl, '/api/bookings', {
      method: 'POST',
      userId: 'user-bayo',
      body: { tierId: tier.data.id, attendeeName: 'Bayo', quantity: 2 },
    });
    assert.equal(oversell.status, 409);
    assert.equal(oversell.data.error.code, 'SOLD_OUT');

    // Another user cannot pay for Ada's booking
    const wrongOwner = await request(baseUrl, `/api/bookings/${booking1.data.reference}/pay`, {
      method: 'POST',
      userId: 'user-bayo',
      body: {},
    });
    assert.equal(wrongOwner.status, 404);
    assert.equal(wrongOwner.data.error.code, 'NOT_FOUND');
    assert.equal(chargeCalls, 0);

    // Declined card leaves booking pending so attendee can retry
    const declined = await request(baseUrl, `/api/bookings/${booking1.data.reference}/pay`, {
      method: 'POST',
      userId: 'user-ada',
      body: { decline: true },
    });
    assert.equal(declined.status, 402);
    assert.equal(declined.data.error.code, 'PAYMENT_DECLINED');
    assert.equal(chargeCalls, 1);

    // Retry payment succeeds
    const paid = await request(baseUrl, `/api/bookings/${booking1.data.reference}/pay`, {
      method: 'POST',
      userId: 'user-ada',
      body: {},
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.data.status, 'paid');
    assert.equal(paid.data.reference, booking1.data.reference);
    assert.equal(chargeCalls, 2);

    // Paying already-paid booking is rejected and does NOT charge again
    const doublePay = await request(baseUrl, `/api/bookings/${booking1.data.reference}/pay`, {
      method: 'POST',
      userId: 'user-ada',
      body: {},
    });
    assert.equal(doublePay.status, 409);
    assert.equal(doublePay.data.error.code, 'INVALID_TRANSITION');
    assert.equal(chargeCalls, 2);

    // Paid bookings are refunded and release their seats in Build 8
    const cancelPaid = await request(baseUrl, `/api/bookings/${booking1.data.reference}/cancel`, {
      method: 'POST',
      userId: 'user-ada',
    });
    assert.equal(cancelPaid.status, 200);
    assert.equal(cancelPaid.data.status, 'refunded');
    assert.equal(cancelPaid.data.refundCents, 5000);
    assert.equal(refundCalls, 1);

    // Book the last 1 seat, then cancel it (unpaid) and verify seat is released
    const booking2 = await request(baseUrl, '/api/bookings', {
      method: 'POST',
      userId: 'user-bayo',
      body: { tierId: tier.data.id, attendeeName: 'Bayo', quantity: 1 },
    });
    assert.equal(booking2.status, 201);

    const cancelled = await request(baseUrl, `/api/bookings/${booking2.data.reference}/cancel`, {
      method: 'POST',
      userId: 'user-bayo',
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.status, 'cancelled');

    // Paying a cancelled booking fails with INVALID_TRANSITION
    const payCancelled = await request(baseUrl, `/api/bookings/${booking2.data.reference}/pay`, {
      method: 'POST',
      userId: 'user-bayo',
      body: {},
    });
    assert.equal(payCancelled.status, 409);
    assert.equal(payCancelled.data.error.code, 'INVALID_TRANSITION');

    // Released seat can now be booked again
    const booking3 = await request(baseUrl, '/api/bookings', {
      method: 'POST',
      userId: 'user-chidi',
      body: { tierId: tier.data.id, attendeeName: 'Chidi', quantity: 1 },
    });
    assert.equal(booking3.status, 201);
  });
});
