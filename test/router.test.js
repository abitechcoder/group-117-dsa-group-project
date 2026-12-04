import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from '../src/http/router.js';

describe('Router', () => {
  it('matches exact method and path', () => {
    const router = createRouter();
    const handler = () => 'ok';
    router.get('/health', handler);

    const match = router.match('GET', '/health');
    assert.ok(match);
    assert.equal(match.handler, handler);
    assert.deepEqual(match.params, {});
  });

  it('extracts :params and decodes URL-encoded values', () => {
    const router = createRouter();
    const handler = () => 'booking';
    router.get('/api/events/:eventId/bookings/:bookingRef', handler);

    const match = router.match('GET', '/api/events/evt-123/bookings/K7M9%2DP2X4');
    assert.ok(match);
    assert.equal(match.handler, handler);
    assert.deepEqual(match.params, {
      eventId: 'evt-123',
      bookingRef: 'K7M9-P2X4',
    });
  });

  it('returns null when method does not match', () => {
    const router = createRouter();
    router.get('/api/events', () => {});

    assert.equal(router.match('POST', '/api/events'), null);
  });

  it('returns null when path or segment count does not match', () => {
    const router = createRouter();
    router.get('/api/events/:id', () => {});

    assert.equal(router.match('GET', '/api/events'), null);
    assert.equal(router.match('GET', '/api/events/1/extra'), null);
    assert.equal(router.match('GET', '/api/other/1'), null);
  });
});
