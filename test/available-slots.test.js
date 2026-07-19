import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';

// Isolated throwaway DB: set before importing db.js (dotenv does not
// override existing env vars, so this wins over .env).
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'freylin-test-')), 'test.db');

const { default: db } = await import('../src/db/db.js');
const { availableSlotsRouter } = await import('../src/routes/available-slots.js');

// --- fixtures: one 60-min service, Mon-Fri 09:00-19:00 -------------------
db.prepare(`
  INSERT INTO services (id, category_ru, category_de, category_ua, name_ru, name_de, name_ua,
                        price_from, duration_minutes, master, sort_order)
  VALUES ('svc-60', 'к', 'k', 'к', 'Тест', 'Test', 'Тест', 10, 60, 'antonina', 1)
`).run();
for (let dow = 1; dow <= 5; dow++) {
  db.prepare('INSERT INTO schedule (master, day_of_week, work_start, work_end) VALUES (?, ?, ?, ?)')
    .run('antonina', dow, '09:00', '19:00');
}

const { nextWeekday } = await import('./helpers.js');
const MONDAY = nextWeekday(1); // future working day, today-buffer not involved

// --- app with an injectable busy-intervals mock ---------------------------
let busyResult = [];
let busyCalls = 0;

const app = express();
app.use('/available-slots', availableSlotsRouter({
  getBusy: async () => {
    busyCalls += 1;
    if (busyResult instanceof Error) throw busyResult;
    return busyResult;
  },
}));

const server = app.listen(0);
const BASE = `http://localhost:${server.address().port}`;
test.after(() => server.close());

const getSlots = async (date = MONDAY) => {
  const res = await fetch(`${BASE}/available-slots?date=${date}&master=Antonina&service_id=svc-60`);
  return { status: res.status, data: await res.json() };
};

test.beforeEach(() => {
  db.prepare('DELETE FROM bookings').run();
  busyResult = [];
  busyCalls = 0;
});

test('external busy interval removes exactly the overlapping slots', async () => {
  busyResult = [{ start: '10:00', end: '11:30' }];
  const { status, data } = await getSlots();
  assert.equal(status, 200);
  assert.equal(data.closed, false);
  // 60-min service: starts 09:15..11:15 overlap the busy block.
  assert.ok(data.available_slots.includes('09:00'), '09:00 ends exactly at 10:00 — touching, stays');
  assert.ok(!data.available_slots.includes('09:15'));
  assert.ok(!data.available_slots.includes('11:15'));
  assert.ok(data.available_slots.includes('11:30'), 'starts exactly at busy end — stays');
});

test('local bookings and external events block together', async () => {
  db.prepare(`
    INSERT INTO bookings (master, service_id, date, start_time, end_time, status)
    VALUES ('antonina', 'svc-60', ?, '14:00', '15:00', 'confirmed')
  `).run(MONDAY);
  busyResult = [{ start: '10:00', end: '11:00' }];

  const { data } = await getSlots();
  assert.ok(!data.available_slots.includes('10:30'), 'blocked by external event');
  assert.ok(!data.available_slots.includes('14:00'), 'blocked by local booking');
  assert.ok(data.available_slots.includes('12:00'), 'gap between the two stays open');
});

test('all-day event (00:00-23:59 interval) blocks every slot', async () => {
  busyResult = [{ start: '00:00', end: '23:59' }];
  const { data } = await getSlots();
  assert.deepEqual(data.available_slots, []);
  assert.equal(data.closed, false);
});

test('fail-open: Google error still returns 200 based on local bookings only', async () => {
  db.prepare(`
    INSERT INTO bookings (master, service_id, date, start_time, end_time, status)
    VALUES ('antonina', 'svc-60', ?, '10:00', '11:00', 'confirmed')
  `).run(MONDAY);
  busyResult = new Error('simulated Google outage');

  const { status, data } = await getSlots();
  assert.equal(status, 200);
  assert.equal(data.closed, false);
  assert.ok(!data.available_slots.includes('10:00'), 'local booking still blocks');
  assert.ok(data.available_slots.includes('11:00'), 'the rest of the day is offered');
});

test('closed day answers before Google is ever queried', async () => {
  const { data } = await getSlots(nextWeekday(6)); // Saturday — no schedule row
  assert.deepEqual(data, { available_slots: [], closed: true });
  assert.equal(busyCalls, 0);
});
