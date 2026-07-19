import { DateTime } from 'luxon';

const ZONE = 'Europe/Berlin';

/**
 * Next strictly-future occurrence of the given ISO weekday (1=Monday ..
 * 7=Sunday) as an ISO date, computed in the salon's timezone.
 *
 * Tests that go through the real "date must be today or in the future"
 * check need dates computed at run time — fixed strings rot the moment the
 * calendar passes them. Strictly future (never today) also keeps the
 * same-day 30-minute slot buffer out of the picture.
 */
export function nextWeekday(isoWeekday) {
  const today = DateTime.now().setZone(ZONE).startOf('day');
  const diff = ((isoWeekday - today.weekday + 7) % 7) || 7;
  return today.plus({ days: diff }).toISODate();
}
