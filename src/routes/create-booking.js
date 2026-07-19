import { Router } from 'express';
import { DateTime } from 'luxon';
import db from '../db/db.js';
import { normalizePhone } from '../utils/phone.js';
import { intervalsOverlap } from '../services/slotGenerator.js';
import { lockSlot, releaseSlot, confirmSlot } from '../services/bookingLock.js';
import { recordClientVisit } from '../services/clients.js';
import { createCalendarEvent, getBusyIntervals } from '../services/googleCalendar.js';

const ZONE = 'Europe/Berlin';

// Same contract as the other routes: frontend sends capitalized names,
// the DB stores lowercase keys.
const MASTER_KEY = { Antonina: 'antonina', Elena: 'elena' };

const selectService = db.prepare(`
  SELECT id, name_ru, duration_minutes, master, active, is_addon
  FROM services WHERE id = ?
`);
const selectSchedule = db.prepare(
  'SELECT work_start, work_end FROM schedule WHERE master = ? AND day_of_week = ?');

/**
 * Router factory: tests inject a mock calendar instead of the real
 * googleapis wrapper. server.js mounts the default export (real deps).
 */
export function createBookingRouter({
  createEvent = createCalendarEvent,
  getBusy = getBusyIntervals,
  lock = lockSlot,
} = {}) {
  const router = Router();

  router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const { master, service_id, date, start_time, client_name, client_phone } = body;
    const addonIds = body.addon_ids ?? [];

    const fail = message => res.status(400).json({ success: false, error: 'validation', message });

    // --- validation -----------------------------------------------------
    const masterKey = MASTER_KEY[master];
    if (!masterKey) return fail("Field 'master' must be 'Antonina' or 'Elena'");

    if (!service_id) return fail("Field 'service_id' is required");
    const service = selectService.get(service_id);
    if (!service || !service.active) return fail(`Unknown or inactive service '${service_id}'`);
    if (service.is_addon) return fail(`'${service_id}' is an add-on and cannot be booked on its own`);
    // New check the n8n version never had: the service must belong to the
    // requested master.
    if (service.master !== masterKey) {
      return fail(`Service '${service_id}' does not belong to master '${master}'`);
    }

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return fail("Field 'date' is required in YYYY-MM-DD format");
    }
    const day = DateTime.fromISO(date, { zone: ZONE });
    if (!day.isValid) return fail(`'${date}' is not a valid calendar date`);
    if (day < DateTime.now().setZone(ZONE).startOf('day')) {
      return fail("Field 'date' must be today or in the future");
    }

    if (!start_time || !/^\d{2}:\d{2}$/.test(start_time)) {
      return fail("Field 'start_time' is required in HH:mm format");
    }
    const startAt = DateTime.fromISO(`${date}T${start_time}`, { zone: ZONE });
    if (!startAt.isValid) return fail(`'${start_time}' is not a valid time`);

    if (typeof client_name !== 'string' || !client_name.trim()) {
      return fail("Field 'client_name' is required");
    }
    const name = client_name.trim();

    if (typeof client_phone !== 'string' || !client_phone.trim()) {
      return fail("Field 'client_phone' is required");
    }
    const phone = normalizePhone(client_phone);
    if (!phone) {
      // Deliberately no guessing and no client row with NULL phone.
      return fail('Could not recognize the phone number, please check the format');
    }

    if (!Array.isArray(addonIds)) return fail("Field 'addon_ids' must be an array");
    const addons = [];
    for (const addonId of addonIds) {
      const addon = selectService.get(addonId);
      if (!addon || !addon.active) return fail(`Unknown or inactive add-on '${addonId}'`);
      if (!addon.is_addon) return fail(`'${addonId}' is not an add-on`);
      // Universal rule, not hardcoded to Elena: add-ons must belong to the
      // same master as the base service.
      if (addon.master !== service.master) {
        return fail(`Add-on '${addonId}' does not belong to master '${master}'`);
      }
      addons.push(addon);
    }

    // --- totals & summary -------------------------------------------------
    const totalDuration = service.duration_minutes
      + addons.reduce((sum, a) => sum + a.duration_minutes, 0);
    const endAt = startAt.plus({ minutes: totalDuration });
    const endTime = endAt.toFormat('HH:mm');
    const serviceSummary = [service, ...addons].map(s => s.name_ru).join(' + ');

    // --- working hours (new check, closes old tech debt) -------------------
    const schedule = selectSchedule.get(masterKey, day.weekday);
    if (!schedule || !schedule.work_start || !schedule.work_end) {
      return fail(`${master} does not work on ${date}`);
    }
    const workStart = DateTime.fromISO(`${date}T${schedule.work_start}`, { zone: ZONE });
    const workEnd = DateTime.fromISO(`${date}T${schedule.work_end}`, { zone: ZONE });
    if (startAt < workStart || endAt > workEnd) {
      return fail(`The service does not fit into the working day (${schedule.work_start}-${schedule.work_end}, needs ${totalDuration} min from ${start_time})`);
    }

    // --- external Google Calendar events block slots too --------------------
    // Checked BEFORE lockSlot, so a conflict with a manual calendar event
    // never touches the local DB. Fail-open by design: if Google is down we
    // warn and proceed with the local-DB check only. In the rare window
    // where Google is unavailable AND a manual event was just added for
    // exactly this time, an overlapping booking can slip through — accepted
    // trade-off, better than halting all site bookings whenever a
    // third-party API hiccups.
    try {
      const externalBusy = await getBusy(masterKey, date);
      const blocked = externalBusy.some(b =>
        intervalsOverlap(start_time, endTime, b.start, b.end));
      if (blocked) {
        return res.json({
          success: false,
          error: 'slot_taken',
          message: 'This time slot has just been taken, please pick another one',
        });
      }
    } catch (err) {
      console.warn(`create-booking: Google Calendar freebusy failed for ${master} on ${date}, checking local bookings only: ${err.message}`);
    }

    // --- synchronous soft-lock (race-condition protection) -----------------
    const bookingId = lock({
      client_phone: phone,
      client_name: name,
      master: masterKey,
      service_id: service.id,
      addon_ids: addons.length ? JSON.stringify(addons.map(a => a.id)) : null,
      date,
      start_time,
      end_time: endTime,
    });
    if (bookingId === null) {
      // Business rejection, not an error — HTTP 200 with success:false,
      // same contract the frontend already branches on.
      return res.json({
        success: false,
        error: 'slot_taken',
        message: 'This time slot has just been taken, please pick another one',
      });
    }

    // --- slow async work happens only after the slot is locked -------------
    let eventId;
    try {
      eventId = await createEvent({
        masterKey,
        summary: `${name} — ${serviceSummary}`,
        description: `Телефон: ${phone}\nУслуга: ${serviceSummary} (${totalDuration} мин)`,
        date,
        startTime: start_time,
        endTime,
      });
    } catch (err) {
      console.error(`Google Calendar error for booking ${bookingId}:`, err.message);
      releaseSlot(bookingId); // free the slot again
      return res.json({
        success: false,
        error: 'calendar_error',
        message: 'Could not create the calendar event, the booking was not saved. Please try again.',
      });
    }

    recordClientVisit({ phone, phoneRaw: client_phone, name, master: masterKey, date });
    confirmSlot(bookingId, eventId);

    res.json({
      success: true,
      booking_id: bookingId,
      message: 'Booking confirmed',
      date,
      start_time,
      master,
    });
  });

  return router;
}

export default createBookingRouter();
