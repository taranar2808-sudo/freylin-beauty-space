import { Router } from 'express';
import { DateTime } from 'luxon';
import db from '../db/db.js';
import { generateSlots, filterSlotsForToday } from '../services/slotGenerator.js';
import { getBusyIntervals } from '../services/googleCalendar.js';

const ZONE = 'Europe/Berlin';

// The frontend sends the capitalized master names (script.js
// MASTER_API_NAME); the DB stores lowercase keys. 'Both' no longer
// exists anywhere and is rejected like any other unknown value.
const MASTER_KEY = { Antonina: 'antonina', Elena: 'elena' };

const selectService = db.prepare('SELECT id, duration_minutes, active FROM services WHERE id = ?');
const selectSchedule = db.prepare('SELECT work_start, work_end FROM schedule WHERE master = ? AND day_of_week = ?');
const selectBookings = db.prepare(`
  SELECT start_time, end_time FROM bookings
  WHERE master = ? AND date = ? AND status = 'confirmed'
`);

/**
 * Router factory: tests inject a mock busy-intervals source instead of the
 * real Google Calendar wrapper. server.js mounts the default export.
 */
export function availableSlotsRouter({ getBusy = getBusyIntervals } = {}) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { date, master, service_id } = req.query;

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: "Parameter 'date' is required in YYYY-MM-DD format" });
    }
    const day = DateTime.fromISO(date, { zone: ZONE });
    if (!day.isValid) {
      return res.status(400).json({ error: `'${date}' is not a valid calendar date` });
    }
    const now = DateTime.now().setZone(ZONE);
    if (day < now.startOf('day')) {
      return res.status(400).json({ error: "Parameter 'date' must be today or in the future" });
    }

    const masterKey = MASTER_KEY[master];
    if (!masterKey) {
      return res.status(400).json({ error: "Parameter 'master' must be 'Antonina' or 'Elena'" });
    }

    if (!service_id) {
      return res.status(400).json({ error: "Parameter 'service_id' is required" });
    }
    const service = selectService.get(service_id);
    if (!service || !service.active) {
      return res.status(400).json({ error: `Unknown or inactive service '${service_id}'` });
    }

    // Closed day — explicit branch, never falls through to slot generation.
    // (In the old n8n version the missing explicit branch was exactly what
    // crashed the Google Calendar call on non-working dates.)
    const schedule = selectSchedule.get(masterKey, day.weekday); // Luxon weekday is ISO 1-7
    if (!schedule || !schedule.work_start || !schedule.work_end) {
      return res.json({ available_slots: [], closed: true });
    }

    // TODO: addon durations are deliberately ignored — this endpoint receives
    // only service_id, no addon_ids (same known limitation as n8n Workflow 2,
    // see the frontend comment in services.js fetchAvailabilityRemote).
    // Harmless while all live modifiers are 0 minutes; if a modifier with a
    // real duration appears, either accept a total duration here or rely on
    // the create-booking conflict re-check — decide explicitly then.
    const bookings = selectBookings.all(masterKey, date)
      .map(b => ({ start: b.start_time, end: b.end_time }));

    // Manual events in the master's Google Calendar block slots exactly like
    // local bookings. Fail-open: if Google is unreachable, warn and continue
    // with local bookings only — a temporarily missing manual block is
    // better than taking the whole booking flow down with it.
    let externalBusy = [];
    try {
      externalBusy = await getBusy(masterKey, date);
    } catch (err) {
      console.warn(`available-slots: Google Calendar freebusy failed for ${master} on ${date}, using local bookings only: ${err.message}`);
    }

    // generateSlots doesn't care where an interval came from.
    const slots = generateSlots({
      workStart: schedule.work_start,
      workEnd: schedule.work_end,
      durationMinutes: service.duration_minutes,
      existingBookings: [...bookings, ...externalBusy],
    });

    // Same-day requests hide slots inside the 30-minute preparation buffer.
    // May legitimately leave an empty array late in the day — that is still
    // closed: false (the day is working, the time just ran out).
    const availableSlots = filterSlotsForToday({ slots, date, now });

    res.json({ available_slots: availableSlots, closed: false });
  });

  return router;
}

export default availableSlotsRouter();
