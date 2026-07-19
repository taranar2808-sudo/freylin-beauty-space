import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';

// Isolated throwaway DB AND uploads dir: both resolved at import time from
// env, so they must be set before app.js (→ portfolioStorage.js) loads.
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'freylin-test-')), 'test.db');
const UPLOADS = mkdtempSync(path.join(tmpdir(), 'freylin-uploads-'));
process.env.PORTFOLIO_UPLOADS_DIR = UPLOADS;

const { default: db } = await import('../src/db/db.js');
const { createApp } = await import('../src/app.js');

const PASSWORD = 'test-password';
const app = createApp({
  allowedOrigins: [],
  admin: {
    passwordHash: bcrypt.hashSync(PASSWORD, 4),
    sessionSecret: 'test-secret',
    loginRateLimit: { windowMs: 60 * 1000, limit: 1000 },
  },
});
const server = app.listen(0);
const BASE = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let cookie = null;
async function adminFetch(pathname, options = {}) {
  if (!cookie) {
    const res = await fetch(`${BASE}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: PASSWORD }),
    });
    cookie = res.headers.get('set-cookie').split(';')[0];
  }
  return fetch(`${BASE}${pathname}`, {
    ...options,
    headers: { Cookie: cookie, ...options.headers },
  });
}

function uploadForm(buffer, { type = 'image/png', master = 'antonina', caption = '', sortOrder = '0' } = {}) {
  const form = new FormData();
  form.append('image', new Blob([buffer], { type }), 'photo.png');
  form.append('master', master);
  form.append('caption', caption);
  form.append('sort_order', sortOrder);
  return form;
}

const filesOnDisk = () => readdirSync(UPLOADS);

// A real 2400×1200 PNG so the resize path is actually exercised.
const bigPng = await sharp({
  create: { width: 2400, height: 1200, channels: 3, background: { r: 180, g: 90, b: 120 } },
}).png().toBuffer();

// --- auth ------------------------------------------------------------------

test('portfolio admin API requires auth', async () => {
  const res = await fetch(`${BASE}/admin/api/portfolio`);
  assert.equal(res.status, 401);
});

// --- upload ------------------------------------------------------------------

test('valid upload: resized webp lands on disk, row in DB, filenames match', async () => {
  const res = await adminFetch('/admin/api/portfolio', {
    method: 'POST',
    body: uploadForm(bigPng, { caption: 'Тестовое фото', sortOrder: '5' }),
  });
  assert.equal(res.status, 201);
  const { item } = await res.json();

  assert.match(item.image_filename, /^[0-9a-f-]{36}\.webp$/, 'uuid.webp name, not the original');
  assert.equal(item.caption, 'Тестовое фото');
  assert.equal(item.sort_order, 5);
  assert.equal(item.active, 1);

  const onDisk = path.join(UPLOADS, item.image_filename);
  assert.ok(existsSync(onDisk), 'processed file exists on disk');
  const meta = await sharp(onDisk).metadata();
  assert.equal(meta.format, 'webp', 're-encoded to webp');
  assert.equal(meta.width, 1600, '2400px wide input capped at 1600');

  const row = db.prepare('SELECT * FROM portfolio WHERE id = ?').get(item.id);
  assert.equal(row.image_filename, item.image_filename);
});

test('small images are not enlarged', async () => {
  const smallPng = await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 10, g: 10, b: 10 } },
  }).png().toBuffer();
  const res = await adminFetch('/admin/api/portfolio', {
    method: 'POST',
    body: uploadForm(smallPng, { master: 'elena' }),
  });
  assert.equal(res.status, 201);
  const { item } = await res.json();
  const meta = await sharp(path.join(UPLOADS, item.image_filename)).metadata();
  assert.equal(meta.width, 800);
});

test('disallowed MIME type → 400, nothing saved', async () => {
  const before = filesOnDisk().length;
  const res = await adminFetch('/admin/api/portfolio', {
    method: 'POST',
    body: uploadForm(Buffer.from('%PDF-1.4 fake'), { type: 'application/pdf' }),
  });
  assert.equal(res.status, 400);
  assert.equal(filesOnDisk().length, before);
});

test('spoofed MIME (garbage bytes as image/jpeg) → 400, nothing saved', async () => {
  const before = filesOnDisk().length;
  const rowsBefore = db.prepare('SELECT COUNT(*) n FROM portfolio').get().n;
  const res = await adminFetch('/admin/api/portfolio', {
    method: 'POST',
    body: uploadForm(Buffer.from('definitely not an image'), { type: 'image/jpeg' }),
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'upload_rejected');
  assert.equal(filesOnDisk().length, before, 'no file saved');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM portfolio').get().n, rowsBefore, 'no DB row');
});

test('file over 10MB → 413, no crash', async () => {
  const before = filesOnDisk().length;
  const huge = Buffer.alloc(11 * 1024 * 1024, 7);
  const res = await adminFetch('/admin/api/portfolio', {
    method: 'POST',
    body: uploadForm(huge, { type: 'image/png' }),
  });
  assert.equal(res.status, 413);
  assert.equal(filesOnDisk().length, before);
  // server is still alive
  assert.equal((await fetch(`${BASE}/health`)).status, 200);
});

// --- metadata update ----------------------------------------------------------

test('PUT updates caption/sort_order/active, file untouched', async () => {
  const { item } = await (await adminFetch('/admin/api/portfolio', {
    method: 'POST',
    body: uploadForm(bigPng),
  })).json();

  const res = await adminFetch(`/admin/api/portfolio/${item.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caption: 'Новая подпись', active: false, sort_order: 9 }),
  });
  assert.equal(res.status, 200);
  const updated = (await res.json()).item;
  assert.equal(updated.caption, 'Новая подпись');
  assert.equal(updated.active, 0);
  assert.equal(updated.sort_order, 9);
  assert.equal(updated.image_filename, item.image_filename, 'PUT never swaps the file');
  assert.ok(existsSync(path.join(UPLOADS, item.image_filename)));

  await adminFetch(`/admin/api/portfolio/${item.id}`, { method: 'DELETE' });
});

// --- delete ---------------------------------------------------------------------

test('DELETE removes the DB row and the file on disk', async () => {
  const { item } = await (await adminFetch('/admin/api/portfolio', {
    method: 'POST',
    body: uploadForm(bigPng),
  })).json();
  const onDisk = path.join(UPLOADS, item.image_filename);
  assert.ok(existsSync(onDisk));

  const res = await adminFetch(`/admin/api/portfolio/${item.id}`, { method: 'DELETE' });
  assert.equal(res.status, 200);
  assert.equal(existsSync(onDisk), false, 'file deleted from disk');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM portfolio WHERE id = ?').get(item.id).n, 0);

  const again = await adminFetch(`/admin/api/portfolio/${item.id}`, { method: 'DELETE' });
  assert.equal(again.status, 404);
});

// --- public endpoint --------------------------------------------------------------

test('public /portfolio: active only, capitalized master, working image_url', async () => {
  db.prepare('DELETE FROM portfolio').run();
  const upload = async (master, caption) => (await (await adminFetch('/admin/api/portfolio', {
    method: 'POST',
    body: uploadForm(bigPng, { master, caption }),
  })).json()).item;

  const antonina = await upload('antonina', 'Маникюр');
  const elena = await upload('elena', 'Ресницы');
  const hidden = await upload('elena', 'Скрытое');
  await adminFetch(`/admin/api/portfolio/${hidden.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: false }),
  });

  const all = await (await fetch(`${BASE}/portfolio`)).json();
  assert.deepEqual(all.map(r => r.id).sort(), [antonina.id, elena.id].sort(), 'inactive row hidden');
  const first = all.find(r => r.id === antonina.id);
  assert.equal(first.master, 'Antonina');
  assert.equal(first.caption, 'Маникюр');
  assert.equal(first.image_url, `/uploads/portfolio/${antonina.image_filename}`);

  // the served file really resolves
  const img = await fetch(`${BASE}${first.image_url}`);
  assert.equal(img.status, 200);
  assert.match(img.headers.get('content-type'), /image\/webp/);

  const onlyElena = await (await fetch(`${BASE}/portfolio?master=Elena`)).json();
  assert.deepEqual(onlyElena.map(r => r.id), [elena.id]);

  const bad = await fetch(`${BASE}/portfolio?master=Both`);
  assert.equal(bad.status, 400);
});
