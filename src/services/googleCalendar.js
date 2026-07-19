// Thin wrapper around googleapis — the only place that talks to Google.
// Kept separate so route tests can inject a mock instead of this module.
import 'dotenv/config';
import { google } from 'googleapis';
import { DateTime } from 'luxon';
import path from 'path';

const ZONE = 'Europe/Berlin';

// Both masters' calendars are shared with one Service Account ("Make changes
// to events"), so a single client serves both calendar ids. Service Account
// access is a direct resource grant — unlike the previous OAuth consent flow,
// it is not subject to Google's 7-day refresh-token expiry for unverified
// apps.
const CALENDAR_IDS = {
  antonina: process.env.ANTONINA_CALENDAR_ID,
  elena: process.env.ELENA_CALENDAR_ID,
};

let calendarClient = null;

function getCalendar() {
  if (!calendarClient) {
    // Relative paths are resolved against the directory you run npm scripts
    // from (the project root), same as DB_PATH.
    const keyFile = path.resolve(
      process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH ?? './credentials/service-account-key.json',
    );
    const auth = new google.auth.GoogleAuth({
      keyFile,
      scopes: ['https://www.googleapis.com/auth/calendar'],
    });
    calendarClient = google.calendar({ version: 'v3', auth });
  }
  return calendarClient;
}

/**
 * Create the booking event in the master's calendar.
 *
 * @param {object} args
 * @param {string} args.masterKey — lowercase 'antonina' | 'elena'
 * @param {string} args.summary — e.g. 'Иван Иванов — Объём 3D + Изгиб M / L'
 * @param {string} [args.description]
 * @param {string} args.date — 'YYYY-MM-DD'
 * @param {string} args.startTime — 'HH:mm'
 * @param {string} args.endTime — 'HH:mm'
 * @returns {Promise<string>} the Google Calendar event id
 */
export async function createCalendarEvent({ masterKey, summary, description, date, startTime, endTime }) {
  const calendarId = CALENDAR_IDS[masterKey];
  if (!calendarId) {
    throw new Error(`No calendar id configured for master '${masterKey}' (.env)`);
  }

  const response = await getCalendar().events.insert({
    calendarId,
    requestBody: {
      summary,
      description,
      start: { dateTime: `${date}T${startTime}:00`, timeZone: ZONE },
      end: { dateTime: `${date}T${endTime}:00`, timeZone: ZONE },
    },
  });
  return response.data.id;
}

/**
 * Busy intervals of the master's calendar for one day — manual events
 * (vacation, personal appointments) block site slots exactly like local
 * bookings do.
 *
 * Uses freebusy.query over the whole Berlin day. Google returns busy
 * periods as concrete dateTime ranges already clipped to the query window;
 * all-day events arrive as a range covering the full day — but ONLY if the
 * event is marked "Busy": Google's all-day events default to "Free" and
 * are then invisible to freebusy. The masters must mark blocking all-day
 * events as busy.
 *
 * @param {string} masterKey — lowercase 'antonina' | 'elena'
 * @param {string} date — 'YYYY-MM-DD'
 * @returns {Promise<Array<{start: string, end: string}>>} 'HH:mm' pairs,
 *   clamped to 00:00 / 23:59 of the requested day
 */
export async function getBusyIntervals(masterKey, date) {
  const calendarId = CALENDAR_IDS[masterKey];
  if (!calendarId) {
    throw new Error(`No calendar id configured for master '${masterKey}' (.env)`);
  }

  const dayStart = DateTime.fromISO(date, { zone: ZONE }).startOf('day');
  const dayEnd = dayStart.endOf('day');

  const { data } = await getCalendar().freebusy.query({
    requestBody: {
      timeMin: dayStart.toISO(),
      timeMax: dayEnd.toISO(),
      timeZone: ZONE,
      items: [{ id: calendarId }],
    },
  });

  const busy = data.calendars?.[calendarId]?.busy ?? [];
  return busy.map(({ start, end }) => {
    const startAt = DateTime.fromISO(start).setZone(ZONE);
    const endAt = DateTime.fromISO(end).setZone(ZONE);
    // Belt and braces: events reaching into the previous/next day are
    // clamped to this day's bounds even though Google already clips them.
    return {
      start: startAt < dayStart ? '00:00' : startAt.toFormat('HH:mm'),
      end: endAt > dayEnd ? '23:59' : endAt.toFormat('HH:mm'),
    };
  });
}
