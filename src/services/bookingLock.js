// Race-condition protection for create-booking, deliberately NOT the n8n
// pattern (create event, then re-check). lockSlot runs the availability
// check and the 'pending' insert in one synchronous better-sqlite3
// transaction — no await inside, so Node cannot interleave another request
// while it executes. A 'pending' row blocks the slot exactly like a
// 'confirmed' one ("someone is booking this right now"); the caller then
// does the slow async work (Google Calendar) and either confirms the row
// or releases it.
//
// If the process dies between lockSlot and confirmSlot/releaseSlot, a
// 'pending' row without google_event_id stays behind and keeps the slot
// blocked — deliberately the safer failure mode than the old version's
// orphaned calendar event.
// TODO: a cleanup job for stale 'pending' rows (e.g. pending older than a
// few minutes → delete or retry) is a separate future task, out of scope
// here by agreement.
import db from '../db/db.js';
import { intervalsOverlap } from './slotGenerator.js';

const selectBlocking = db.prepare(`
  SELECT start_time, end_time FROM bookings
  WHERE master = ? AND date = ? AND status IN ('confirmed', 'pending')
`);

const insertPending = db.prepare(`
  INSERT INTO bookings (client_phone, client_name, master, service_id, addon_ids,
                        date, start_time, end_time, status)
  VALUES (@client_phone, @client_name, @master, @service_id, @addon_ids,
          @date, @start_time, @end_time, 'pending')
`);

const deleteById = db.prepare('DELETE FROM bookings WHERE id = ?');

const confirmById = db.prepare(`
  UPDATE bookings SET status = 'confirmed', google_event_id = ? WHERE id = ?
`);

/**
 * Check the slot and soft-lock it in one synchronous transaction.
 *
 * @param {object} booking — master (lowercase key), date 'YYYY-MM-DD',
 *   start_time/end_time 'HH:mm', client_phone (E.164), client_name,
 *   service_id, addon_ids (JSON string or null)
 * @returns {number|null} new booking id, or null when the slot is taken
 */
export const lockSlot = db.transaction(booking => {
  const blocking = selectBlocking.all(booking.master, booking.date);
  const taken = blocking.some(b =>
    intervalsOverlap(booking.start_time, booking.end_time, b.start_time, b.end_time));
  if (taken) return null;
  return Number(insertPending.run(booking).lastInsertRowid);
});

/** Free the slot again — removes the pending row after a downstream failure. */
export function releaseSlot(bookingId) {
  deleteById.run(bookingId);
}

/** Finalize the booking once the calendar event exists. */
export function confirmSlot(bookingId, googleEventId) {
  confirmById.run(googleEventId, bookingId);
}
