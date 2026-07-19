import crypto from 'node:crypto';
import { Router } from 'express';
import session from 'express-session';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { DateTime } from 'luxon';
import db from '../db/db.js';
import { createRateLimiter, ADMIN_LOGIN_RATE_LIMIT } from '../middleware/rateLimits.js';
import { processAndSaveImage, deleteImage, ALLOWED_UPLOAD_MIME } from '../services/portfolioStorage.js';

const ZONE = 'Europe/Berlin';
const MASTERS = new Set(['antonina', 'elena']);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // one working day is enough
const FAILED_LOGIN_LOG_SIZE = 20;

// --- services helpers -------------------------------------------------

const selectAllServices = db.prepare(
  'SELECT * FROM services ORDER BY master, sort_order, id');
const selectServiceById = db.prepare('SELECT * FROM services WHERE id = ?');

/**
 * Generated ids follow the seed convention: 'ant-027' / 'elena-017'.
 * The masters should not have to invent slugs by hand.
 */
function nextServiceId(masterKey) {
  const prefix = masterKey === 'elena' ? 'elena-' : 'ant-';
  let max = 0;
  for (const { id } of db.prepare('SELECT id FROM services WHERE id LIKE ?').all(`${prefix}%`)) {
    const n = Number(id.slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

/**
 * Validate + normalize a service payload from the admin form (create and
 * full update share the same shape). Returns { errors } or { values }.
 * DE/UA names and categories fall back to the RU value — the columns are
 * NOT NULL, and the frontend already falls back to DE for EN anyway.
 */
function parseServicePayload(body) {
  const errors = [];
  const src = body ?? {};

  const master = String(src.master ?? '').toLowerCase();
  if (!MASTERS.has(master)) errors.push("Field 'master' must be 'antonina' or 'elena'");

  const nameRu = String(src.name_ru ?? '').trim();
  if (!nameRu) errors.push("Field 'name_ru' is required");
  const categoryRu = String(src.category_ru ?? '').trim();
  if (!categoryRu) errors.push("Field 'category_ru' is required");

  const duration = Number(src.duration_minutes ?? 0);
  if (!Number.isInteger(duration) || duration < 0) {
    errors.push("Field 'duration_minutes' must be a non-negative integer");
  }
  const sortOrder = Number(src.sort_order ?? 0);
  if (!Number.isInteger(sortOrder)) errors.push("Field 'sort_order' must be an integer");

  const parsePrice = (value, field) => {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
      errors.push(`Field '${field}' must be a non-negative number or empty`);
      return null;
    }
    return n;
  };
  const priceFrom = parsePrice(src.price_from, 'price_from');
  const priceTo = parsePrice(src.price_to, 'price_to');

  if (errors.length) return { errors };
  return {
    values: {
      category_ru: categoryRu,
      category_de: String(src.category_de ?? '').trim() || categoryRu,
      category_ua: String(src.category_ua ?? '').trim() || categoryRu,
      name_ru: nameRu,
      name_de: String(src.name_de ?? '').trim() || nameRu,
      name_ua: String(src.name_ua ?? '').trim() || nameRu,
      price_from: priceFrom,
      price_to: priceTo,
      duration_minutes: duration,
      master,
      sort_order: sortOrder,
      active: src.active ? 1 : 0,
      is_addon: src.is_addon ? 1 : 0,
    },
  };
}

// --- router factory ----------------------------------------------------

/**
 * Everything under /admin: session auth + the admin JSON API. Same factory
 * pattern as the other routers — server.js mounts the .env defaults, tests
 * inject a known password hash and a tiny login rate limit.
 */
export function createAdminRouter({
  passwordHash = process.env.ADMIN_PASSWORD_HASH,
  sessionSecret = process.env.SESSION_SECRET,
  loginRateLimit = ADMIN_LOGIN_RATE_LIMIT,
  secureCookies = process.env.FORCE_SECURE_COOKIES === 'true',
} = {}) {
  if (!passwordHash) {
    console.warn('ADMIN_PASSWORD_HASH is not set (.env) — admin login is disabled');
  }
  if (!sessionSecret) {
    // Random fallback keeps the server bootable, but every restart logs
    // everyone out — fine for dev, set SESSION_SECRET for real use.
    console.warn('SESSION_SECRET is not set (.env) — using a random one-off secret');
    sessionSecret = crypto.randomBytes(32).toString('hex');
  }

  const router = Router();

  // Default MemoryStore: sessions die on restart and live in RAM. For an
  // internal tool with two users that is an accepted trade-off, not an
  // oversight.
  //
  // cookie.secure is conditional on purpose: with secure=true the browser
  // only accepts the cookie over HTTPS, so hardcoding it would silently
  // break login on plain-http local dev (the server would answer 200 but
  // no session cookie would ever be stored). At the VPS deploy set
  // FORCE_SECURE_COOKIES=true in .env — and since HTTPS will terminate at
  // nginx, ALSO set app.set('trust proxy', 1) in app.js, otherwise
  // express-session considers the proxied connection insecure and refuses
  // to send the cookie at all.
  router.use(session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookies,
      path: '/admin',
      maxAge: SESSION_MAX_AGE_MS,
    },
  }));

  function requireAdminAuth(req, res, next) {
    if (req.session?.isAdmin === true) return next();
    res.status(401).json({ error: 'unauthorized' });
  }

  // --- auth (public) ----------------------------------------------------

  const loginLimiter = createRateLimiter({
    ...loginRateLimit,
    message: 'Too many login attempts, please try again later.',
  });

  // Last FAILED_LOGIN_LOG_SIZE failed login attempts, newest last. In-memory
  // circular buffer on purpose: this is visibility for the dashboard, not a
  // ledger — losing it on restart is an accepted simplicity trade-off, not
  // a bug. Never log the submitted password: the log itself must not become
  // a credentials leak. Attempts cut off by the rate limiter (429) never
  // reach the handler and are not recorded — the limiter already reports
  // those loudly to the caller.
  const failedLogins = [];

  router.post('/login', loginLimiter, async (req, res) => {
    const password = req.body?.password;
    const ok = typeof password === 'string'
      && !!passwordHash
      && await bcrypt.compare(password, passwordHash);
    if (!ok) {
      failedLogins.push({ timestamp: new Date().toISOString(), ip: req.ip });
      if (failedLogins.length > FAILED_LOGIN_LOG_SIZE) failedLogins.shift();
      return res.status(401).json({ success: false, error: 'invalid_password' });
    }
    req.session.isAdmin = true;
    res.json({ success: true });
  });

  router.post('/logout', (req, res) => {
    req.session.destroy(() => res.json({ success: true }));
  });

  // --- protected API ------------------------------------------------------

  const api = Router();
  router.use('/api', requireAdminAuth, api);

  api.get('/session', (_req, res) => res.json({ authenticated: true }));

  // Newest attempts first — that is what a dashboard will want to show.
  api.get('/security/failed-logins', (_req, res) => {
    res.json({ failed_logins: [...failedLogins].reverse() });
  });

  // -- services: full CRUD; unlike public /services this returns inactive
  //    rows too and keeps the raw DB shape (lowercase master, 0/1 flags).

  api.get('/services', (_req, res) => {
    res.json({ services: selectAllServices.all() });
  });

  api.post('/services', (req, res) => {
    const { errors, values } = parseServicePayload(req.body);
    if (errors) return res.status(400).json({ error: 'validation', messages: errors });

    const requestedId = String(req.body?.id ?? '').trim();
    if (requestedId && selectServiceById.get(requestedId)) {
      return res.status(409).json({ error: 'id_taken', message: `Service '${requestedId}' already exists` });
    }
    const id = requestedId || nextServiceId(values.master);
    db.prepare(`
      INSERT INTO services (id, category_ru, category_de, category_ua, name_ru, name_de, name_ua,
                            price_from, price_to, duration_minutes, master, sort_order, active, is_addon)
      VALUES (@id, @category_ru, @category_de, @category_ua, @name_ru, @name_de, @name_ua,
              @price_from, @price_to, @duration_minutes, @master, @sort_order, @active, @is_addon)
    `).run({ id, ...values });
    res.status(201).json({ service: selectServiceById.get(id) });
  });

  api.put('/services/:id', (req, res) => {
    if (!selectServiceById.get(req.params.id)) {
      return res.status(404).json({ error: 'not_found' });
    }
    const { errors, values } = parseServicePayload(req.body);
    if (errors) return res.status(400).json({ error: 'validation', messages: errors });

    db.prepare(`
      UPDATE services SET
        category_ru = @category_ru, category_de = @category_de, category_ua = @category_ua,
        name_ru = @name_ru, name_de = @name_de, name_ua = @name_ua,
        price_from = @price_from, price_to = @price_to,
        duration_minutes = @duration_minutes, master = @master,
        sort_order = @sort_order, active = @active, is_addon = @is_addon
      WHERE id = @id
    `).run({ id: req.params.id, ...values });
    res.json({ service: selectServiceById.get(req.params.id) });
  });

  api.delete('/services/:id', (req, res) => {
    if (!selectServiceById.get(req.params.id)) {
      return res.status(404).json({ error: 'not_found' });
    }
    try {
      db.prepare('DELETE FROM services WHERE id = ?').run(req.params.id);
    } catch (err) {
      // bookings.service_id references services(id): a service with booking
      // history cannot be hard-deleted — deactivate it instead.
      if (String(err.code).startsWith('SQLITE_CONSTRAINT')) {
        return res.status(409).json({
          error: 'service_in_use',
          message: 'Service has bookings and cannot be deleted; set it inactive instead',
        });
      }
      throw err;
    }
    res.json({ success: true });
  });

  // -- schedule: the UI sends the full 7×2 grid; a day marked off means
  //    "delete the row" (missing row = closed day, fixed schema semantics).

  const selectSchedule = db.prepare('SELECT * FROM schedule ORDER BY master, day_of_week');

  api.get('/schedule', (_req, res) => {
    res.json({ schedule: selectSchedule.all() });
  });

  const deleteScheduleDay = db.prepare(
    'DELETE FROM schedule WHERE master = ? AND day_of_week = ?');
  const upsertScheduleDay = db.prepare(`
    INSERT INTO schedule (master, day_of_week, work_start, work_end)
    VALUES (@master, @day_of_week, @work_start, @work_end)
    ON CONFLICT (master, day_of_week)
    DO UPDATE SET work_start = @work_start, work_end = @work_end
  `);

  api.put('/schedule', (req, res) => {
    const entries = req.body?.schedule ?? req.body;
    if (!Array.isArray(entries)) {
      return res.status(400).json({ error: 'validation', messages: ["Body must be an array of schedule entries (or { schedule: [...] })"] });
    }

    const errors = [];
    const normalized = entries.map((entry, i) => {
      const master = String(entry?.master ?? '').toLowerCase();
      const day = Number(entry?.day_of_week);
      const label = `entry #${i + 1} (${master || '?'} / day ${entry?.day_of_week ?? '?'})`;
      if (!MASTERS.has(master)) errors.push(`${label}: master must be 'antonina' or 'elena'`);
      if (!Number.isInteger(day) || day < 1 || day > 7) errors.push(`${label}: day_of_week must be 1-7`);
      if (entry?.off) return { master, day_of_week: day, off: true };

      const workStart = String(entry?.work_start ?? '');
      const workEnd = String(entry?.work_end ?? '');
      if (!TIME_RE.test(workStart) || !TIME_RE.test(workEnd)) {
        errors.push(`${label}: work_start/work_end must be HH:mm (or mark the day off)`);
      } else if (workStart >= workEnd) {
        errors.push(`${label}: work_start must be before work_end`);
      }
      return { master, day_of_week: day, off: false, work_start: workStart, work_end: workEnd };
    });
    if (errors.length) return res.status(400).json({ error: 'validation', messages: errors });

    // All-or-nothing: a half-applied grid would silently close random days.
    db.transaction(() => {
      for (const entry of normalized) {
        if (entry.off) deleteScheduleDay.run(entry.master, entry.day_of_week);
        else upsertScheduleDay.run(entry);
      }
    })();
    res.json({ schedule: selectSchedule.all() });
  });

  // -- portfolio: photo upload/metadata. Files never keep their original
  //    name (uuid.webp from portfolioStorage); PUT deliberately updates
  //    metadata only — to replace a photo, delete and re-upload.

  const selectAllPortfolio = db.prepare(
    'SELECT * FROM portfolio ORDER BY master, sort_order, id');
  const selectPortfolioById = db.prepare('SELECT * FROM portfolio WHERE id = ?');

  // In-memory upload: the buffer goes straight to sharp, no temp files to
  // clean up. 10MB input cap (before recompression), single file per request.
  const uploadImage = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_UPLOAD_MIME.has(file.mimetype)) return cb(null, true);
      const err = new Error('Only JPEG, PNG or WebP images are allowed');
      err.code = 'UNSUPPORTED_MEDIA_TYPE';
      cb(err);
    },
  }).single('image');

  api.get('/portfolio', (_req, res) => {
    res.json({ portfolio: selectAllPortfolio.all() });
  });

  api.post('/portfolio', (req, res) => {
    uploadImage(req, res, async err => {
      if (err) {
        // Multer's size limit gets the proper 413; everything else it
        // rejects (wrong MIME, extra files) is a 400.
        const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        return res.status(status).json({ error: 'upload_rejected', message: err.message });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'validation', messages: ["A file field named 'image' is required"] });
      }
      const master = String(req.body?.master ?? '').toLowerCase();
      if (!MASTERS.has(master)) {
        return res.status(400).json({ error: 'validation', messages: ["Field 'master' must be 'antonina' or 'elena'"] });
      }
      const sortOrder = Number(req.body?.sort_order ?? 0);
      if (!Number.isInteger(sortOrder)) {
        return res.status(400).json({ error: 'validation', messages: ["Field 'sort_order' must be an integer"] });
      }
      const caption = String(req.body?.caption ?? '').trim();

      let filename;
      try {
        filename = await processAndSaveImage(req.file.buffer);
      } catch {
        // sharp could not decode the buffer — the MIME header lied.
        return res.status(400).json({ error: 'upload_rejected', message: 'The file is not a decodable image' });
      }
      const { lastInsertRowid } = db.prepare(`
        INSERT INTO portfolio (master, image_filename, caption, sort_order, active)
        VALUES (@master, @filename, @caption, @sortOrder, 1)
      `).run({ master, filename, caption, sortOrder });
      res.status(201).json({ item: selectPortfolioById.get(lastInsertRowid) });
    });
  });

  api.put('/portfolio/:id', (req, res) => {
    const item = selectPortfolioById.get(req.params.id);
    if (!item) return res.status(404).json({ error: 'not_found' });

    const src = req.body ?? {};
    const caption = src.caption !== undefined ? String(src.caption).trim() : item.caption;
    const active = src.active !== undefined ? (src.active ? 1 : 0) : item.active;
    let sortOrder = item.sort_order;
    if (src.sort_order !== undefined) {
      sortOrder = Number(src.sort_order);
      if (!Number.isInteger(sortOrder)) {
        return res.status(400).json({ error: 'validation', messages: ["Field 'sort_order' must be an integer"] });
      }
    }
    db.prepare('UPDATE portfolio SET caption = ?, sort_order = ?, active = ? WHERE id = ?')
      .run(caption, sortOrder, active, item.id);
    res.json({ item: selectPortfolioById.get(item.id) });
  });

  api.delete('/portfolio/:id', async (req, res) => {
    const item = selectPortfolioById.get(req.params.id);
    if (!item) return res.status(404).json({ error: 'not_found' });
    db.prepare('DELETE FROM portfolio WHERE id = ?').run(item.id);
    // Row first, file second: a stray file on disk is harmless, a DB row
    // pointing at a deleted file would 404 on the public site.
    await deleteImage(item.image_filename);
    res.json({ success: true });
  });

  // -- clients & bookings: read-only by design, no mutating routes exist.

  api.get('/clients', (req, res) => {
    const search = String(req.query.search ?? '').trim();
    const rows = search
      ? db.prepare(`
          SELECT * FROM clients
          WHERE name LIKE @like OR phone LIKE @like OR phone_raw LIKE @like
          ORDER BY (last_visit_date IS NULL), last_visit_date DESC, name
        `).all({ like: `%${search}%` })
      : db.prepare(`
          SELECT * FROM clients
          ORDER BY (last_visit_date IS NULL), last_visit_date DESC, name
        `).all();
    res.json({ clients: rows });
  });

  api.get('/bookings', (req, res) => {
    const master = String(req.query.master ?? '').toLowerCase() || null;
    if (master && !MASTERS.has(master)) {
      return res.status(400).json({ error: 'validation', messages: ["Parameter 'master' must be 'antonina' or 'elena'"] });
    }
    const date = String(req.query.date ?? '') || null;
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'validation', messages: ["Parameter 'date' must be YYYY-MM-DD"] });
    }
    // Upcoming bookings first (soonest on top), then the past (most recent
    // on top) — the masters mostly care about what is ahead.
    const today = DateTime.now().setZone(ZONE).toISODate();
    const rows = db.prepare(`
      SELECT * FROM bookings
      WHERE (@master IS NULL OR master = @master)
        AND (@date IS NULL OR date = @date)
      ORDER BY (date >= @today) DESC,
               CASE WHEN date >= @today THEN date || 'T' || start_time END ASC,
               CASE WHEN date <  @today THEN date || 'T' || start_time END DESC
    `).all({ master, date, today });
    res.json({ bookings: rows });
  });

  return router;
}

export default createAdminRouter;
