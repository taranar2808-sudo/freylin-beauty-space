import { DateTime } from 'luxon';

// Slot grid step. All possible start times are multiples of this from
// work_start; change here if the salon ever wants a coarser/finer grid.
export const SLOT_STEP_MINUTES = 15;

// Same-day requests only: slots closer than this to the current moment are
// hidden, so the master always has time to notice a fresh booking and
// prepare. Does not affect future dates.
export const SLOT_BUFFER_MINUTES = 30;

const ZONE = 'Europe/Berlin';

const toTime = hhmm => DateTime.fromFormat(hhmm, 'HH:mm', { zone: ZONE });

/**
 * Strict interval overlap: touching intervals (one ends exactly when the
 * other starts) do NOT conflict. Works on any consistently comparable
 * values — Luxon DateTimes here, 'HH:mm' strings in the booking lock
 * (fixed-width, so lexicographic order equals time order).
 */
export function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Pure slot generator — no DB, no clock, no side effects, so it is unit
 * testable and reusable for the stage-3 race-condition re-check right
 * before a booking is inserted.
 *
 * @param {object} args
 * @param {string} args.workStart 'HH:mm' — start of the working day
 * @param {string} args.workEnd 'HH:mm' — end of the working day
 * @param {number} args.durationMinutes — total duration the slot must fit
 * @param {Array<{start: string, end: string}>} [args.existingBookings]
 *   occupied intervals as 'HH:mm' pairs
 * @param {number} [args.step] — grid step in minutes
 * @returns {string[]} available start times as 'HH:mm'
 */
export function generateSlots({ workStart, workEnd, durationMinutes, existingBookings = [], step = SLOT_STEP_MINUTES }) {
  const dayEnd = toTime(workEnd);
  const bookings = existingBookings.map(b => ({ start: toTime(b.start), end: toTime(b.end) }));

  const slots = [];
  for (let start = toTime(workStart); ; start = start.plus({ minutes: step })) {
    const end = start.plus({ minutes: durationMinutes });
    if (end > dayEnd) break; // last possible start is work_end - duration

    const overlaps = bookings.some(b => intervalsOverlap(start, end, b.start, b.end));
    if (!overlaps) slots.push(start.toFormat('HH:mm'));
  }
  return slots;
}

/**
 * Post-filter for same-day requests: drops slots that start earlier than
 * `bufferMinutes` from now. Any other date is returned untouched. Pure like
 * generateSlots — "now" is injected (a Luxon DateTime), so tests pass a
 * fixed moment instead of mocking the clock.
 *
 * A slot starting exactly on the cutoff is kept (>=, not >).
 *
 * @param {object} args
 * @param {string[]} args.slots — 'HH:mm' start times from generateSlots
 * @param {string} args.date — requested date 'YYYY-MM-DD'
 * @param {DateTime} args.now — current moment (any zone; compared in Berlin)
 * @param {number} [args.bufferMinutes]
 * @returns {string[]}
 */
export function filterSlotsForToday({ slots, date, now, bufferMinutes = SLOT_BUFFER_MINUTES }) {
  const nowBerlin = now.setZone(ZONE);
  if (date !== nowBerlin.toISODate()) return slots;

  const cutoff = nowBerlin.plus({ minutes: bufferMinutes });
  return slots.filter(slot => DateTime.fromISO(`${date}T${slot}`, { zone: ZONE }) >= cutoff);
}
