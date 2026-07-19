import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Router } from 'express';

// Isolated throwaway DB: set before importing app.js (which pulls in the
// real routers and therefore db.js). dotenv does not override existing env
// vars, so this wins over .env.
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'freylin-test-')), 'test.db');

const { createApp } = await import('../src/app.js');

const ALLOWED = 'http://localhost:8080';

// Stub routers: security tests exercise the wrapping middleware only, the
// endpoints' own behavior is covered by their dedicated test files.
function stubRouters() {
  const ok = name => {
    const router = Router();
    router.get('/', (_req, res) => res.json({ stub: name }));
    router.post('/', (req, res) => res.json({ stub: name, received: req.body }));
    return router;
  };
  return { services: ok('services'), availableSlots: ok('slots'), createBooking: ok('booking') };
}

function makeServer(overrides = {}) {
  const app = createApp({ allowedOrigins: [ALLOWED], ...stubRouters(), ...overrides });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base };
}

// --- CORS ---------------------------------------------------------------

test('CORS: allowed origin is echoed back (not *)', async () => {
  const { server, base } = makeServer();
  try {
    const res = await fetch(`${base}/health`, { headers: { Origin: ALLOWED } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), ALLOWED);
    assert.match(res.headers.get('vary') ?? '', /Origin/);
  } finally {
    server.close();
  }
});

test('CORS: unknown origin gets no Access-Control-Allow-Origin header', async () => {
  const { server, base } = makeServer();
  try {
    const res = await fetch(`${base}/health`, { headers: { Origin: 'http://evil.example' } });
    assert.equal(res.status, 200); // server answers; the browser blocks
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  } finally {
    server.close();
  }
});

test('CORS: request without Origin (curl-style) passes through', async () => {
  const { server, base } = makeServer();
  try {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  } finally {
    server.close();
  }
});

test('CORS: preflight from allowed origin gets 204 with methods/headers', async () => {
  const { server, base } = makeServer();
  try {
    const res = await fetch(`${base}/create-booking`, {
      method: 'OPTIONS',
      headers: {
        Origin: ALLOWED,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), ALLOWED);
    assert.match(res.headers.get('access-control-allow-methods'), /POST/);
    assert.match(res.headers.get('access-control-allow-headers'), /Content-Type/i);
  } finally {
    server.close();
  }
});

// --- rate limiting --------------------------------------------------------

test('rate limit: 6th POST /create-booking from one IP gets 429 with JSON body', async () => {
  const { server, base } = makeServer({
    bookingRateLimit: { windowMs: 60 * 1000, limit: 5 },
  });
  try {
    const post = () => fetch(`${base}/create-booking`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    for (let i = 1; i <= 5; i++) {
      const res = await post();
      assert.equal(res.status, 200, `request #${i} should still pass`);
    }
    const sixth = await post();
    assert.equal(sixth.status, 429);
    const body = await sixth.json();
    assert.equal(body.error, 'rate_limited');
    assert.ok(body.message.length > 0);
  } finally {
    server.close();
  }
});

test('rate limit: read budget is shared by /services and /available-slots', async () => {
  const { server, base } = makeServer({
    readRateLimit: { windowMs: 60 * 1000, limit: 3 },
  });
  try {
    assert.equal((await fetch(`${base}/services`)).status, 200);
    assert.equal((await fetch(`${base}/available-slots`)).status, 200);
    assert.equal((await fetch(`${base}/services`)).status, 200);
    const fourth = await fetch(`${base}/available-slots`);
    assert.equal(fourth.status, 429);
    assert.equal((await fourth.json()).error, 'rate_limited');
  } finally {
    server.close();
  }
});

test('rate limit: read limiter does not eat into the booking budget', async () => {
  const { server, base } = makeServer({
    readRateLimit: { windowMs: 60 * 1000, limit: 2 },
    bookingRateLimit: { windowMs: 60 * 1000, limit: 2 },
  });
  try {
    assert.equal((await fetch(`${base}/services`)).status, 200);
    assert.equal((await fetch(`${base}/services`)).status, 200);
    assert.equal((await fetch(`${base}/services`)).status, 429);
    const booking = await fetch(`${base}/create-booking`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(booking.status, 200);
  } finally {
    server.close();
  }
});

// --- body size limit --------------------------------------------------------

test('body limit: JSON over 10kb gets a clean 413, not a crash', async () => {
  const { server, base } = makeServer();
  try {
    const huge = JSON.stringify({ client_name: 'x'.repeat(20 * 1024) });
    const res = await fetch(`${base}/create-booking`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: huge,
    });
    assert.equal(res.status, 413);
    const body = await res.json();
    assert.equal(body.error, 'entity.too.large');

    // The server survived and keeps answering.
    assert.equal((await fetch(`${base}/health`)).status, 200);
  } finally {
    server.close();
  }
});

test('body limit: malformed JSON gets 400, not 500', async () => {
  const { server, base } = makeServer();
  try {
    const res = await fetch(`${base}/create-booking`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    assert.equal(res.status, 400);
  } finally {
    server.close();
  }
});

// --- helmet -----------------------------------------------------------------

test('helmet: security headers are set, X-Powered-By is gone', async () => {
  const { server, base } = makeServer();
  try {
    const res = await fetch(`${base}/health`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.ok(res.headers.get('content-security-policy'));
  } finally {
    server.close();
  }
});
