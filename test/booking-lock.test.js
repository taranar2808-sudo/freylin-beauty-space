import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Isolated throwaway DB: set before importing db.js (dotenv does not
// override existing env vars, so this wins over .env).
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'freylin-test-')), 'test.db');

const { default: db } = await import('../src/db/db.js');
const { lockSlot, releaseSlot, confirmSlot } = await import('../src/services/bookingLock.js');

// bookings.service_id has a foreign key onto services.
db.prepare(`
  INSERT INTO services (id, category_ru, category_de, category_ua, name_ru, name_de, name_ua,
                        price_from, duration_minutes, master, sort_order)
  VALUES ('svc-1', 'к', 'k', 'к', 'Тест', 'Test', 'Тест', 10, 60, 'antonina', 1)
`).run();

const booking = overrides => ({
  client_phone: '+491701234567',
  client_name: 'Тест',
  master: 'antonina',
  service_id: 'svc-1',
  addon_ids: null,
  date: '2026-07-20',
  start_time: '10:00',
  end_time: '11:00',
  ...overrides,
});

const rowById = id => db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);

test.beforeEach(() => db.prepare('DELETE FROM bookings').run());

test('free slot: inserts a pending row and returns its id', () => {
  const id = lockSlot(booking());
  assert.equal(typeof id, 'number');
  const row = rowById(id);
  assert.equal(row.status, 'pending');
  assert.equal(row.google_event_id, null);
  assert.equal(row.start_time, '10:00');
});

test('slot blocked by a confirmed booking: returns null, inserts nothing', () => {
  const first = lockSlot(booking());
  confirmSlot(first, 'evt-1');
  const second = lockSlot(booking({ start_time: '10:30', end_time: '11:30' }));
  assert.equal(second, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, 1);
});

test('slot blocked by a pending booking: pending locks the slot too', () => {
  lockSlot(booking());
  const second = lockSlot(booking());
  assert.equal(second, null);
});

test('touching bookings do not conflict (end of one = start of the other)', () => {
  lockSlot(booking());
  const before = lockSlot(booking({ start_time: '09:00', end_time: '10:00' }));
  const after = lockSlot(booking({ start_time: '11:00', end_time: '12:00' }));
  assert.notEqual(before, null);
  assert.notEqual(after, null);
});

test('same time is free for the other master and for another date', () => {
  lockSlot(booking());
  assert.notEqual(lockSlot(booking({ master: 'elena' })), null);
  assert.notEqual(lockSlot(booking({ date: '2026-07-21' })), null);
});

test('releaseSlot frees the slot again', () => {
  const id = lockSlot(booking());
  releaseSlot(id);
  assert.equal(rowById(id), undefined);
  assert.notEqual(lockSlot(booking()), null);
});

test('confirmSlot sets status and google_event_id', () => {
  const id = lockSlot(booking());
  confirmSlot(id, 'evt-42');
  const row = rowById(id);
  assert.equal(row.status, 'confirmed');
  assert.equal(row.google_event_id, 'evt-42');
});
