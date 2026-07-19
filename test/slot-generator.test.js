import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSlots, SLOT_STEP_MINUTES } from '../src/services/slotGenerator.js';

test('slot step constant is 15 minutes', () => {
  assert.equal(SLOT_STEP_MINUTES, 15);
});

test('empty day: slots cover the whole working day on the 15-minute grid', () => {
  const slots = generateSlots({ workStart: '09:00', workEnd: '11:00', durationMinutes: 60 });
  assert.deepEqual(slots, ['09:00', '09:15', '09:30', '09:45', '10:00']);
});

test('full working day without bookings has the expected slot count', () => {
  // 09:00-19:00 = 600 min; 90-min service → last start 17:30 → (510/15)+1
  const slots = generateSlots({ workStart: '09:00', workEnd: '19:00', durationMinutes: 90 });
  assert.equal(slots.length, 35);
  assert.equal(slots[0], '09:00');
  assert.equal(slots.at(-1), '17:30');
});

test('one mid-day booking: slots exist around it but never overlap it', () => {
  const slots = generateSlots({
    workStart: '09:00',
    workEnd: '12:00',
    durationMinutes: 30,
    existingBookings: [{ start: '10:00', end: '10:30' }],
  });
  assert.deepEqual(slots, ['09:00', '09:15', '09:30', '10:30', '10:45', '11:00', '11:15', '11:30']);
});

test('boundary: a slot ending exactly at a booking start is available (touching is not overlap)', () => {
  const slots = generateSlots({
    workStart: '09:00',
    workEnd: '12:00',
    durationMinutes: 60,
    existingBookings: [{ start: '10:00', end: '11:00' }],
  });
  assert.ok(slots.includes('09:00'), 'slot 09:00-10:00 touches the booking start and must be available');
  assert.ok(slots.includes('11:00'), 'slot 11:00-12:00 starts exactly at the booking end and must be available');
  assert.ok(!slots.includes('09:15'), '09:15-10:15 overlaps and must be excluded');
  assert.ok(!slots.includes('10:45'), '10:45-11:45 overlaps and must be excluded');
});

test('booking covering the whole day: no slots at all', () => {
  const slots = generateSlots({
    workStart: '09:00',
    workEnd: '19:00',
    durationMinutes: 30,
    existingBookings: [{ start: '09:00', end: '19:00' }],
  });
  assert.deepEqual(slots, []);
});

test('duration longer than the remaining time is never offered', () => {
  // Last possible start is work_end - duration.
  const slots = generateSlots({ workStart: '09:00', workEnd: '12:00', durationMinutes: 90 });
  assert.equal(slots.at(-1), '10:30');
  assert.ok(!slots.includes('10:45'), '10:45 + 90 min would run past work_end');
});

test('duration longer than the whole day: empty array', () => {
  const slots = generateSlots({ workStart: '09:00', workEnd: '10:00', durationMinutes: 120 });
  assert.deepEqual(slots, []);
});

test('multiple bookings leave only the gaps that fit the duration', () => {
  const slots = generateSlots({
    workStart: '09:00',
    workEnd: '13:00',
    durationMinutes: 60,
    existingBookings: [
      { start: '09:30', end: '10:30' },
      { start: '11:00', end: '12:00' },
    ],
  });
  // 09:00 overlaps first; 10:30-11:00 gap (30 min) too short; only after 12:00.
  assert.deepEqual(slots, ['12:00']);
});
