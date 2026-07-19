import test from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { filterSlotsForToday, SLOT_BUFFER_MINUTES } from '../src/services/slotGenerator.js';

const ZONE = 'Europe/Berlin';
const at = iso => DateTime.fromISO(iso, { zone: ZONE });

const DAY_SLOTS = ['09:00', '09:15', '09:30', '12:00', '12:15', '12:30', '12:45', '18:30', '18:45'];

test('buffer constant is 30 minutes', () => {
  assert.equal(SLOT_BUFFER_MINUTES, 30);
});

test('today, mid working day: slots before now+buffer are gone, later ones stay', () => {
  const slots = filterSlotsForToday({
    slots: DAY_SLOTS,
    date: '2026-07-20',
    now: at('2026-07-20T12:00'),
  });
  // cutoff 12:30 → morning and 12:00/12:15 dropped, 12:30 (boundary) kept.
  assert.deepEqual(slots, ['12:30', '12:45', '18:30', '18:45']);
});

test('today, non-grid current time: nearest slot is 30+ minutes away', () => {
  const slots = filterSlotsForToday({
    slots: ['14:45', '15:00', '15:15', '15:30'],
    date: '2026-07-20',
    now: at('2026-07-20T14:32'),
  });
  // cutoff 15:02 → 15:00 is only 28 minutes away and must be dropped.
  assert.deepEqual(slots, ['15:15', '15:30']);
});

test('today, shortly before closing: nothing left (caller keeps closed: false)', () => {
  const slots = filterSlotsForToday({
    slots: DAY_SLOTS,
    date: '2026-07-20',
    now: at('2026-07-20T18:40'),
  });
  assert.deepEqual(slots, []);
});

test('future date: buffer does not apply at all', () => {
  const slots = filterSlotsForToday({
    slots: DAY_SLOTS,
    date: '2026-07-21',
    now: at('2026-07-20T18:40'),
  });
  assert.deepEqual(slots, DAY_SLOTS);
});

test('boundary: slot starting exactly on the cutoff is included (>=, not >)', () => {
  const slots = filterSlotsForToday({
    slots: ['14:45', '15:00', '15:15'],
    date: '2026-07-20',
    now: at('2026-07-20T14:30'),
  });
  // cutoff is exactly 15:00 → that slot must survive.
  assert.deepEqual(slots, ['15:00', '15:15']);
});

test('now in another zone is still compared in Berlin time', () => {
  // 13:00 UTC in July = 15:00 Berlin (CEST) → cutoff 15:30.
  const slots = filterSlotsForToday({
    slots: ['15:15', '15:30', '15:45'],
    date: '2026-07-20',
    now: DateTime.fromISO('2026-07-20T13:00', { zone: 'utc' }),
  });
  assert.deepEqual(slots, ['15:30', '15:45']);
});

test('custom bufferMinutes is respected', () => {
  const slots = filterSlotsForToday({
    slots: ['12:00', '12:15', '12:30'],
    date: '2026-07-20',
    now: at('2026-07-20T12:00'),
    bufferMinutes: 0,
  });
  assert.deepEqual(slots, ['12:00', '12:15', '12:30']);
});
