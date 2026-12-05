import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/http/app.js';
import { createRouter } from '../src/http/router.js';
import { loadConfig } from '../src/config.js';

describe('HTTP server and config', () => {
  let server;
  let baseUrl;

  before(async () => {
    const router = createRouter();
    router.get('/api/boom', () => {
      throw new Error('sensitive internal database failure');
    });

    server = createApp({ router, registerApi: false });
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('GET /health returns 200 {"status":"ok"}', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /application\/json/);
    const data = await res.json();
    assert.deepEqual(data, { status: 'ok' });
  });

  it('returns JSON 404 with standard error shape for unknown /api paths', async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    const data = await res.json();
    assert.equal(typeof data.error?.code, 'string');
    assert.equal(typeof data.error?.message, 'string');
    assert.equal(data.error.code, 'NOT_FOUND');
  });

  it('returns JSON 400 with standard error shape for bad JSON', async () => {
    const res = await fetch(`${baseUrl}/api/anything`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken": ',
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.deepEqual(Object.keys(data), ['error']);
    assert.equal(data.error.code, 'INVALID_JSON');
    assert.equal(typeof data.error.message, 'string');
  });

  it('serves static files from public/', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
    const html = await res.text();
    assert.match(html, /Find your next experience/);
  });

  it('blocks path traversal outside public/', async () => {
    const { port } = server.address();
    const result = await new Promise((resolve, reject) => {
      http
        .get({ hostname: '127.0.0.1', port, path: '/%2e%2e/package.json' }, (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            body += chunk;
          });
          res.on('end', () => {
            resolve({ status: res.statusCode, body });
          });
        })
        .on('error', reject);
    });

    assert.equal(result.status, 403);
    const data = JSON.parse(result.body);
    assert.equal(data.error.code, 'FORBIDDEN');
  });

  it('never leaks stack traces on unexpected errors', async () => {
    const res = await fetch(`${baseUrl}/api/boom`);
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.doesNotMatch(text, /sensitive internal database failure/);
    assert.doesNotMatch(text, /at /);
    const data = JSON.parse(text);
    assert.equal(data.error.code, 'INTERNAL_ERROR');
  });

  it('loads PORT from env with default 3000', () => {
    assert.equal(loadConfig({}).port, 3000);
    assert.equal(loadConfig({ PORT: '4567' }).port, 4567);
    assert.equal(loadConfig({ DB_PATH: ':memory:' }).dbPath, ':memory:');
    assert.throws(() => loadConfig({ PORT: 'not-a-port' }), RangeError);
  });
});
