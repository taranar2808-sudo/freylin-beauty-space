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
const { createBookingRouter } = await import('../src/routes/create-booking.js');

// --- fixtures ---------------------------------------------------------
const insertService = db.prepare(`
  INSERT INTO services (id, category_ru, category_de, category_ua, name_ru, name_de, name_ua,
                        price_from, duration_minutes, master, sort_order, active, is_addon)
  VALUES (@id, 'к', 'k', 'к', @name_ru, 'x', 'x', @price, @duration, @master, 1, @active, @is_addon)
`);
[
  { id: 'ant-base', name_ru: 'Маникюр тест', price: 40, duration: 60, master: 'antonina', active: 1, is_addon: 0 },
  { id: 'ele-base', name_ru: 'Объём 3D', price: 55, duration: 110, master: 'elena', active: 1, is_addon: 0 },
  { id: 'ele-add-1', name_ru: 'Современные эффекты', price: 5, duration: 10, master: 'elena', active: 1, is_addon: 1 },
  { id: 'ele-add-2', name_ru: 'Изгиб M / L', price: 5, duration: 0, master: 'elena', active: 1, is_addon: 1 },
].forEach(row => insertService.run(row));

for (const master of ['antonina', 'elena']) {
  for (let dow = 1; dow <= 5; dow++) {
    db.prepare('INSERT INTO schedule (master, day_of_week, work_start, work_end) VALUES (?, ?, ?, ?)')
      .run(master, dow, '09:00', '19:00');
  }
}

// Next Monday is a working day, next Saturday is closed (schedule above
// covers Mon-Fri only). Computed at run time — see helpers.js.
const { nextWeekday } = await import('./helpers.js');
const MONDAY = nextWeekday(1);
const SATURDAY = nextWeekday(6);

// --- app with injectable calendar mocks ------------------------------
const calendarCalls = [];
let calendarShouldFail = false;
let busyResult = [];
let lockCalls = 0;

const { lockSlot } = await import('../src/services/bookingLock.js');

const app = express();
app.use(express.json());
app.use('/create-booking', createBookingRouter({
  createEvent: async args => {
    if (calendarShouldFail) throw new Error('simulated Google outage');
    calendarCalls.push(args);
    return `evt-${calendarCalls.length}`;
  },
  getBusy: async () => {
    if (busyResult instanceof Error) throw busyResult;
    return busyResult;
  },
  lock: booking => {
    lockCalls += 1;
    return lockSlot(booking);
  },
}));

const server = app.listen(0);
const BASE = `http://localhost:${server.address().port}`;
test.after(() => server.close());

const postBooking = async body => {
  const res = await fetch(`${BASE}/create-booking`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
};

const validBody = overrides => ({
  master: 'Antonina',
  service_id: 'ant-base',
  date: MONDAY,
  start_time: '10:00',
  client_name: 'Иван Тест',
  client_phone: '+49 170 1234567',
  ...overrides,
});

test.beforeEach(() => {
  db.prepare('DELETE FROM bookings').run();
  db.prepare('DELETE FROM clients').run();
  calendarCalls.length = 0;
  calendarShouldFail = false;
  busyResult = [];
  lockCalls = 0;
});

// --- success paths ------------------------------------------------------
test('booking without add-ons: confirmed row, calendar event, correct times', async () => {
  const { status, data } = await postBooking(validBody());
  assert.equal(status, 200);
  assert.equal(data.success, true);
  assert.equal(data.master, 'Antonina');
  assert.equal(data.start_time, '10:00');

  const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(data.booking_id);
  assert.equal(row.status, 'confirmed');
  assert.equal(row.google_event_id, 'evt-1');
  assert.equal(row.end_time, '11:00');
  assert.equal(row.addon_ids, null);
  assert.equal(row.client_phone, '+491701234567');

  assert.equal(calendarCalls.length, 1);
  const event = calendarCalls[0];
  assert.equal(event.masterKey, 'antonina');
  assert.equal(event.summary, 'Иван Тест — Маникюр тест');
  assert.equal(event.endTime, '11:00');
});

test('Elena booking with add-ons: summary and total duration include them', async () => {
  const { data } = await postBooking(validBody({
    master: 'Elena',
    service_id: 'ele-base',
    addon_ids: ['ele-add-1', 'ele-add-2'],
  }));
  assert.equal(data.success, true);

  const event = calendarCalls[0];
  assert.equal(event.summary, 'Иван Тест — Объём 3D + Современные эффекты + Изгиб M / L');
  assert.equal(event.endTime, '12:00'); // 10:00 + 110 + 10 + 0 minutes

  const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(data.booking_id);
  assert.equal(row.end_time, '12:00');
  assert.deepEqual(JSON.parse(row.addon_ids), ['ele-add-1', 'ele-add-2']);
});

// --- slot conflicts -------------------------------------------------------
test('second request for an overlapping slot: slot_taken, single row in DB', async () => {
  const first = await postBooking(validBody());
  assert.equal(first.data.success, true);

  const second = await postBooking(validBody({ start_time: '10:30' }));
  assert.equal(second.status, 200);
  assert.equal(second.data.success, false);
  assert.equal(second.data.error, 'slot_taken');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, 1);
  assert.equal(calendarCalls.length, 1); // no calendar call for the loser
});

// --- validation -----------------------------------------------------------
test("service of another master: 400, nothing inserted", async () => {
  const { status, data } = await postBooking(validBody({ master: 'Elena' })); // ant-base is Antonina's
  assert.equal(status, 400);
  assert.equal(data.success, false);
  assert.match(data.message, /does not belong to master 'Elena'/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, 0);
});

test("add-on of another master: 400", async () => {
  const { status, data } = await postBooking(validBody({ addon_ids: ['ele-add-1'] }));
  assert.equal(status, 400);
  assert.match(data.message, /Add-on 'ele-add-1' does not belong/);
});

test('base service passed as add-on: 400', async () => {
  const { status, data } = await postBooking(validBody({
    master: 'Elena', service_id: 'ele-base', addon_ids: ['ele-base'],
  }));
  assert.equal(status, 400);
  assert.match(data.message, /is not an add-on/);
});

test('add-on booked as the base service: 400', async () => {
  const { status } = await postBooking(validBody({ master: 'Elena', service_id: 'ele-add-1' }));
  assert.equal(status, 400);
});

test('service does not fit into the working day: 400', async () => {
  const { status, data } = await postBooking(validBody({ start_time: '18:30' })); // +60 min > 19:00
  assert.equal(status, 400);
  assert.match(data.message, /does not fit into the working day/);
});

test('closed day (Saturday): 400', async () => {
  const { status, data } = await postBooking(validBody({ date: SATURDAY }));
  assert.equal(status, 400);
  assert.match(data.message, /does not work on/);
});

test('past date: 400', async () => {
  const { status } = await postBooking(validBody({ date: '2026-07-01' }));
  assert.equal(status, 400);
});

test('unrecognizable phone: 400, no client row created', async () => {
  const { status, data } = await postBooking(validBody({ client_phone: '12345' }));
  assert.equal(status, 400);
  assert.match(data.message, /phone number/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM clients').get().n, 0);
});

// --- external calendar events ------------------------------------------------
test('external event on the requested interval: slot_taken, DB untouched, lock never called', async () => {
  busyResult = [{ start: '10:00', end: '11:00' }];
  const { status, data } = await postBooking(validBody());
  assert.equal(status, 200);
  assert.equal(data.success, false);
  assert.equal(data.error, 'slot_taken');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, 0);
  assert.equal(lockCalls, 0, 'lockSlot must not run when an external event blocks the slot');
  assert.equal(calendarCalls.length, 0);
});

test('external event elsewhere in the day does not block the booking', async () => {
  busyResult = [{ start: '15:00', end: '16:00' }];
  const { data } = await postBooking(validBody()); // 10:00-11:00
  assert.equal(data.success, true);
});

test('fail-open: freebusy error still allows booking a locally free slot', async () => {
  busyResult = new Error('simulated Google outage');
  const { data } = await postBooking(validBody());
  assert.equal(data.success, true);
  assert.equal(lockCalls, 1);
  const row = db.prepare('SELECT status FROM bookings WHERE id = ?').get(data.booking_id);
  assert.equal(row.status, 'confirmed');
});

// --- calendar failure -------------------------------------------------------
test('calendar failure: calendar_error response and the pending row is released', async () => {
  calendarShouldFail = true;
  const { status, data } = await postBooking(validBody());
  assert.equal(status, 200);
  assert.equal(data.success, false);
  assert.equal(data.error, 'calendar_error');

  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, 0);

  // The slot is genuinely free again: the same request now succeeds.
  calendarShouldFail = false;
  const retry = await postBooking(validBody());
  assert.equal(retry.data.success, true);
});

// --- client dedup -------------------------------------------------------------
test('same phone in different formats: one client, visits_count grows', async () => {
  const first = await postBooking(validBody({ client_phone: '+49 170 1234567' }));
  const second = await postBooking(validBody({
    client_phone: '0170 1234567',
    start_time: '14:00',
    client_name: 'Иван Тестов',
  }));
  assert.equal(first.data.success, true);
  assert.equal(second.data.success, true);

  const clients = db.prepare('SELECT * FROM clients').all();
  assert.equal(clients.length, 1);
  assert.equal(clients[0].phone, '+491701234567');
  assert.equal(clients[0].phone_raw, '+49 170 1234567'); // first input kept
  assert.equal(clients[0].visits_count, 2);
  assert.equal(clients[0].name, 'Иван Тестов'); // latest name wins
});
