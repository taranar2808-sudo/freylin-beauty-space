// Client dedup by normalized phone — the whole point of normalizePhone():
// every input format of the same number lands on the same clients row.
import db from '../db/db.js';

const selectByPhone = db.prepare('SELECT id, visits_count FROM clients WHERE phone = ?');

const insertClient = db.prepare(`
  INSERT INTO clients (phone, phone_raw, name, master, visits_count, last_visit_date)
  VALUES (@phone, @phone_raw, @name, @master, 1, @date)
`);

const updateClient = db.prepare(`
  UPDATE clients
  SET visits_count = visits_count + 1, last_visit_date = @date,
      master = @master, name = @name
  WHERE id = @id
`);

/**
 * Record a visit: update the existing client (found by normalized phone) or
 * create a new one. `master` and `name` are overwritten with the latest
 * values; `phone_raw` keeps the very first input format for history.
 *
 * @param {object} args — phone (E.164, never null), phoneRaw (as typed),
 *   name, master (lowercase key), date 'YYYY-MM-DD'
 * @returns {number} the client id
 */
export function recordClientVisit({ phone, phoneRaw, name, master, date }) {
  const existing = selectByPhone.get(phone);
  if (existing) {
    updateClient.run({ id: existing.id, date, master, name });
    return existing.id;
  }
  return Number(insertClient.run({ phone, phone_raw: phoneRaw, name, master, date }).lastInsertRowid);
}
