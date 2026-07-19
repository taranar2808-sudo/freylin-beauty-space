import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';

// Isolated throwaway DB: set before importing app.js (which pulls in db.js).
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'freylin-test-')), 'test.db');

const { default: db } = await import('../src/db/db.js');
const { createApp } = await import('../src/app.js');

const PASSWORD = 'test-password';
const ADMIN = {
  passwordHash: bcrypt.hashSync(PASSWORD, 4), // low cost: it's a test
  sessionSecret: 'test-secret',
  // Roomy login budget so the many logins below never trip the limiter;
  // the rate-limit test builds its own app with the real tiny limit.
  loginRateLimit: { windowMs: 60 * 1000, limit: 1000 },
};

// --- fixtures -----------------------------------------------------------
db.prepare(`
  INSERT INTO services (id, category_ru, category_de, category_ua, name_ru, name_de, name_ua,
                        price_from, duration_minutes, master, sort_order, active, is_addon)
  VALUES ('ant-001', 'к', 'k', 'к', 'Маникюр', 'x', 'x', 40, 60, 'antonina', 1, 1, 0)
`).run();
db.prepare(`INSERT INTO clients (phone, name, master, visits_count, last_visit_date)
            VALUES ('+491701234567', 'Ирина', 'antonina', 3, '2026-07-01')`).run();
db.prepare(`INSERT INTO bookings (client_phone, client_name, master, service_id, date, start_time, end_time)
            VALUES ('+491701234567', 'Ирина', 'antonina', 'ant-001', '2099-01-05', '10:00', '11:00')`).run();
db.prepare(`INSERT INTO bookings (client_phone, client_name, master, service_id, date, start_time, end_time)
            VALUES ('+491701234567', 'Ирина', 'antonina', 'ant-001', '2020-01-05', '10:00', '11:00')`).run();

const app = createApp({ allowedOrigins: [], admin: ADMIN });
const server = app.listen(0);
const BASE = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

// --- helpers --------------------------------------------------------------

async function login(password = PASSWORD) {
  const res = await fetch(`${BASE}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return { res, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? null };
}

/** Authenticated JSON request against the shared app. */
let sharedCookie = null;
async function adminFetch(pathname, options = {}) {
  if (!sharedCookie) sharedCookie = (await login()).cookie;
  return fetch(`${BASE}${pathname}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Cookie: sharedCookie, ...options.headers },
  });
}

// --- auth ---------------------------------------------------------------

test('admin API without a session is rejected with 401', async () => {
  for (const pathname of ['/admin/api/session', '/admin/api/services', '/admin/api/schedule',
    '/admin/api/clients', '/admin/api/bookings']) {
    const res = await fetch(`${BASE}${pathname}`);
    assert.equal(res.status, 401, pathname);
    assert.deepEqual(await res.json(), { error: 'unauthorized' });
  }
});

test('login: wrong password → 401 and no session cookie', async () => {
  const { res, cookie } = await login('wrong-password');
  assert.equal(res.status, 401);
  assert.equal((await res.json()).success, false);
  assert.equal(cookie, null);
});

test('login: correct password → 200, session cookie set, /api/session opens', async () => {
  const { res, cookie } = await login();
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { success: true });
  assert.ok(cookie?.startsWith('connect.sid='), 'session cookie expected');
  assert.match(res.headers.get('set-cookie'), /SameSite=Lax/i);
  assert.match(res.headers.get('set-cookie'), /HttpOnly/i);

  const check = await fetch(`${BASE}/admin/api/session`, { headers: { Cookie: cookie } });
  assert.equal(check.status, 200);
  assert.deepEqual(await check.json(), { authenticated: true });
});

test('logout destroys the session', async () => {
  const { cookie } = await login();
  const out = await fetch(`${BASE}/admin/logout`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(out.status, 200);
  const after = await fetch(`${BASE}/admin/api/session`, { headers: { Cookie: cookie } });
  assert.equal(after.status, 401);
});

test('login rate limit: 6th attempt from one IP gets 429', async () => {
  const limitedApp = createApp({
    allowedOrigins: [],
    admin: { ...ADMIN, loginRateLimit: { windowMs: 60 * 1000, limit: 5 } },
  });
  const limitedServer = limitedApp.listen(0);
  try {
    const base = `http://127.0.0.1:${limitedServer.address().port}`;
    const attempt = () => fetch(`${base}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'nope' }),
    });
    for (let i = 1; i <= 5; i++) assert.equal((await attempt()).status, 401, `attempt #${i}`);
    const sixth = await attempt();
    assert.equal(sixth.status, 429);
    assert.equal((await sixth.json()).error, 'rate_limited');
  } finally {
    limitedServer.close();
  }
});

// --- services CRUD --------------------------------------------------------

test('services: create inactive → visible in admin list, hidden from public /services', async () => {
  const created = await adminFetch('/admin/api/services', {
    method: 'POST',
    body: JSON.stringify({
      master: 'antonina', name_ru: 'Тестовая услуга', category_ru: 'Тест',
      price_from: 30, duration_minutes: 30, active: false,
    }),
  });
  assert.equal(created.status, 201);
  const { service } = await created.json();
  assert.match(service.id, /^ant-\d{3}$/); // auto-generated id
  assert.equal(service.active, 0);
  assert.equal(service.name_de, 'Тестовая услуга'); // DE/UA fall back to RU

  const adminList = await (await adminFetch('/admin/api/services')).json();
  assert.ok(adminList.services.some(s => s.id === service.id), 'admin list shows inactive');

  const publicList = await (await fetch(`${BASE}/services`)).json();
  assert.ok(!publicList.some(s => s.id === service.id), 'public list must hide inactive');
});

test('services: update price + activate → change is visible in public /services', async () => {
  const { service } = await (await adminFetch('/admin/api/services', {
    method: 'POST',
    body: JSON.stringify({
      master: 'elena', name_ru: 'Апдейт-тест', category_ru: 'Тест',
      price_from: 10, duration_minutes: 20, active: false,
    }),
  })).json();

  const updated = await adminFetch(`/admin/api/services/${service.id}`, {
    method: 'PUT',
    body: JSON.stringify({
      master: 'elena', name_ru: 'Апдейт-тест', category_ru: 'Тест',
      price_from: 99, duration_minutes: 20, active: true,
    }),
  });
  assert.equal(updated.status, 200);

  const publicRow = (await (await fetch(`${BASE}/services`)).json()).find(s => s.id === service.id);
  assert.ok(publicRow, 'activated service must appear publicly');
  assert.equal(publicRow.price_from, 99);

  // cleanup for other assertions
  await adminFetch(`/admin/api/services/${service.id}`, { method: 'DELETE' });
});

test('services: delete removes from both admin and public lists', async () => {
  const { service } = await (await adminFetch('/admin/api/services', {
    method: 'POST',
    body: JSON.stringify({
      master: 'antonina', name_ru: 'На удаление', category_ru: 'Тест',
      duration_minutes: 10, active: true,
    }),
  })).json();

  const del = await adminFetch(`/admin/api/services/${service.id}`, { method: 'DELETE' });
  assert.equal(del.status, 200);

  const adminList = await (await adminFetch('/admin/api/services')).json();
  assert.ok(!adminList.services.some(s => s.id === service.id));
  const publicList = await (await fetch(`${BASE}/services`)).json();
  assert.ok(!publicList.some(s => s.id === service.id));

  const again = await adminFetch(`/admin/api/services/${service.id}`, { method: 'DELETE' });
  assert.equal(again.status, 404);
});

test('services: a service referenced by bookings cannot be deleted (409)', async () => {
  const res = await adminFetch('/admin/api/services/ant-001', { method: 'DELETE' });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'service_in_use');
});

test('services: validation errors → 400', async () => {
  const res = await adminFetch('/admin/api/services', {
    method: 'POST',
    body: JSON.stringify({ master: 'both', name_ru: '', duration_minutes: -5 }),
  });
  assert.equal(res.status, 400);
  const { messages } = await res.json();
  assert.ok(messages.length >= 3);
});

// --- schedule ---------------------------------------------------------------

test('schedule: day marked off deletes the row, working day upserts it', async () => {
  let res = await adminFetch('/admin/api/schedule', {
    method: 'PUT',
    body: JSON.stringify({ schedule: [
      { master: 'antonina', day_of_week: 1, work_start: '09:00', work_end: '18:00' },
      { master: 'antonina', day_of_week: 2, off: true },
    ] }),
  });
  assert.equal(res.status, 200);
  let rows = db.prepare('SELECT * FROM schedule WHERE master = ?').all('antonina');
  assert.deepEqual(rows.map(r => [r.day_of_week, r.work_start, r.work_end]), [[1, '09:00', '18:00']]);

  // update the same day + close it again
  res = await adminFetch('/admin/api/schedule', {
    method: 'PUT',
    body: JSON.stringify({ schedule: [
      { master: 'antonina', day_of_week: 1, work_start: '10:00', work_end: '16:00' },
    ] }),
  });
  assert.equal(res.status, 200);
  rows = db.prepare('SELECT * FROM schedule WHERE master = ? AND day_of_week = 1').all('antonina');
  assert.deepEqual([rows[0].work_start, rows[0].work_end], ['10:00', '16:00']);

  res = await adminFetch('/admin/api/schedule', {
    method: 'PUT',
    body: JSON.stringify({ schedule: [{ master: 'antonina', day_of_week: 1, off: true }] }),
  });
  assert.equal(res.status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM schedule WHERE master = ?').get('antonina').n, 0);
});

test('schedule: invalid time or start >= end → 400, nothing applied', async () => {
  const before = db.prepare('SELECT COUNT(*) n FROM schedule').get().n;
  for (const bad of [
    { master: 'antonina', day_of_week: 3, work_start: '25:00', work_end: '26:00' },
    { master: 'antonina', day_of_week: 3, work_start: '18:00', work_end: '09:00' },
    { master: 'nobody', day_of_week: 3, work_start: '09:00', work_end: '18:00' },
    { master: 'antonina', day_of_week: 9, work_start: '09:00', work_end: '18:00' },
  ]) {
    const res = await adminFetch('/admin/api/schedule', {
      method: 'PUT',
      body: JSON.stringify({ schedule: [bad] }),
    });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
  assert.equal(db.prepare('SELECT COUNT(*) n FROM schedule').get().n, before);
});

// --- clients & bookings: read-only ------------------------------------------

test('clients: GET works (with search), mutating methods do not exist', async () => {
  const all = await (await adminFetch('/admin/api/clients')).json();
  assert.equal(all.clients.length, 1);
  assert.equal(all.clients[0].name, 'Ирина');

  const found = await (await adminFetch('/admin/api/clients?search=1701')).json();
  assert.equal(found.clients.length, 1);
  const none = await (await adminFetch('/admin/api/clients?search=нет-такого')).json();
  assert.equal(none.clients.length, 0);

  for (const method of ['POST', 'PUT', 'DELETE']) {
    const res = await adminFetch('/admin/api/clients', { method, body: '{}' });
    assert.equal(res.status, 404, `${method} /clients must not exist`);
  }
});

test('bookings: GET is sorted upcoming-first, mutating methods do not exist', async () => {
  const { bookings } = await (await adminFetch('/admin/api/bookings')).json();
  assert.equal(bookings.length, 2);
  assert.equal(bookings[0].date, '2099-01-05', 'upcoming booking first');
  assert.equal(bookings[1].date, '2020-01-05');

  const filtered = await (await adminFetch('/admin/api/bookings?master=elena')).json();
  assert.equal(filtered.bookings.length, 0);

  for (const method of ['POST', 'PUT', 'DELETE']) {
    const res = await adminFetch('/admin/api/bookings', { method, body: '{}' });
    assert.equal(res.status, 404, `${method} /bookings must not exist`);
  }
  for (const method of ['PUT', 'DELETE']) {
    const res = await adminFetch(`/admin/api/bookings/${bookings[0].id}`, { method, body: '{}' });
    assert.equal(res.status, 404, `${method} /bookings/:id must not exist`);
  }
});

// --- security: failed-login log ------------------------------------------------

test('failed-logins endpoint requires auth', async () => {
  const res = await fetch(`${BASE}/admin/api/security/failed-logins`);
  assert.equal(res.status, 401);
});

test('failed logins are recorded (ip + timestamp, no password), capped at 20', async () => {
  // Fresh app: the shared one already has failed attempts from other tests.
  const freshApp = createApp({ allowedOrigins: [], admin: ADMIN });
  const freshServer = freshApp.listen(0);
  try {
    const base = `http://127.0.0.1:${freshServer.address().port}`;
    const failOnce = secret => fetch(`${base}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: secret }),
    });
    const readLog = async () => {
      const login = await fetch(`${base}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: PASSWORD }),
      });
      const cookie = login.headers.get('set-cookie').split(';')[0];
      const res = await fetch(`${base}/admin/api/security/failed-logins`, {
        headers: { Cookie: cookie },
      });
      return (await res.json()).failed_logins;
    };

    for (let i = 0; i < 3; i++) await failOnce('super-secret-attempt');
    let log = await readLog();
    assert.equal(log.length, 3);
    for (const entry of log) {
      assert.ok(entry.timestamp && !Number.isNaN(Date.parse(entry.timestamp)));
      assert.ok(entry.ip, 'ip recorded');
      assert.ok(!JSON.stringify(entry).includes('super-secret-attempt'),
        'the submitted password must never be logged');
    }

    // 22 more failures → buffer keeps only the newest 20
    for (let i = 0; i < 22; i++) await failOnce(`nope-${i}`);
    log = await readLog();
    assert.equal(log.length, 20);
  } finally {
    freshServer.close();
  }
});

// --- security: cookie flags -----------------------------------------------------

test('session cookie: no Secure flag by default (plain-http dev keeps working)', async () => {
  const { res, cookie } = await login();
  assert.equal(res.status, 200);
  assert.ok(cookie, 'cookie present over plain http');
  assert.doesNotMatch(res.headers.get('set-cookie'), /;\s*Secure/i);
});

test('session cookie: secureCookies=true withholds the cookie over plain http', async () => {
  // Documents WHY the flag is configurable: with Secure forced on, an
  // http connection gets a 200 but no session cookie — login would break.
  const secureApp = createApp({ allowedOrigins: [], admin: { ...ADMIN, secureCookies: true } });
  const secureServer = secureApp.listen(0);
  try {
    const base = `http://127.0.0.1:${secureServer.address().port}`;
    const res = await fetch(`${base}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: PASSWORD }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('set-cookie'), null);
  } finally {
    secureServer.close();
  }
});

// --- static pages -------------------------------------------------------------

test('static admin pages are served without auth (data stays protected)', async () => {
  for (const page of ['/admin/login.html', '/admin/index.html']) {
    const res = await fetch(`${BASE}${page}`);
    assert.equal(res.status, 200, page);
    assert.match(res.headers.get('content-type'), /text\/html/);
  }
});
