-- Freylin Beauty Space — SQLite schema.
--
-- Conventions (fixed, do not change without migrating data):
--   * Booleans are INTEGER 0/1.
--   * Dates are TEXT ISO 'YYYY-MM-DD'; datetimes are ISO 8601 UTC; times of
--     day are TEXT 'HH:mm'.
--   * schedule.day_of_week uses ISO numbering: 1=Monday .. 7=Sunday.
--     A missing (master, day_of_week) row means the day is closed —
--     same semantics as the Airtable version.
--   * services.master / bookings.master store the canonical lowercase key
--     ('antonina' | 'elena'). The public API maps these to the capitalized
--     labels the frontend expects ('Antonina' / 'Elena'). Every service
--     belongs to exactly one master — there are no shared services.
--   * clients.phone is E.164 (see src/utils/phone.js normalizePhone);
--     clients.phone_raw keeps the client's original input.
--
-- No name_en/category_en columns by design: the frontend falls back to DE
-- for the EN locale.

CREATE TABLE IF NOT EXISTS services (
  id               TEXT PRIMARY KEY,          -- stable slug, e.g. 'ant-manicure-classic'
  category_ru      TEXT NOT NULL,
  category_de      TEXT NOT NULL,
  category_ua      TEXT NOT NULL,
  name_ru          TEXT NOT NULL,
  name_de          TEXT NOT NULL,
  name_ua          TEXT NOT NULL,
  price_from       REAL,
  price_to         REAL,                      -- NULL when the price is fixed
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  master           TEXT NOT NULL CHECK (master IN ('antonina', 'elena')),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  active           INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  is_addon         INTEGER NOT NULL DEFAULT 0 CHECK (is_addon IN (0, 1))
);

CREATE TABLE IF NOT EXISTS schedule (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  master      TEXT NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  work_start  TEXT,                           -- 'HH:mm', NULL = day off
  work_end    TEXT,                           -- 'HH:mm', NULL = day off
  UNIQUE (master, day_of_week)
);

CREATE TABLE IF NOT EXISTS clients (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  phone           TEXT UNIQUE,                -- normalized E.164, e.g. '+491701234567'
  phone_raw       TEXT,                       -- as typed by the client
  name            TEXT,
  master          TEXT,                       -- last master the client visited
  visits_count    INTEGER NOT NULL DEFAULT 0,
  last_visit_date TEXT,                       -- ISO date
  notes           TEXT
);

CREATE TABLE IF NOT EXISTS bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  client_phone    TEXT,                       -- normalized E.164
  client_name     TEXT,
  master          TEXT NOT NULL,
  service_id      TEXT REFERENCES services(id),
  addon_ids       TEXT,                       -- JSON array of services.id, NULL if none
  date            TEXT NOT NULL,              -- ISO date
  start_time      TEXT NOT NULL,              -- 'HH:mm'
  end_time        TEXT NOT NULL,              -- 'HH:mm'
  status          TEXT NOT NULL DEFAULT 'confirmed',
  google_event_id TEXT,
  created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Portfolio photos uploaded through the admin panel. image_filename is the
-- bare processed-file name (uuid.webp) inside the uploads/portfolio dir —
-- never a path, never the client's original name.
CREATE TABLE IF NOT EXISTS portfolio (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  master         TEXT NOT NULL CHECK (master IN ('antonina', 'elena')),
  image_filename TEXT NOT NULL,
  caption        TEXT,                        -- may be empty
  sort_order     INTEGER NOT NULL DEFAULT 0,
  active         INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_services_active       ON services (active, master, sort_order);
CREATE INDEX IF NOT EXISTS idx_portfolio_active      ON portfolio (active, master, sort_order);
CREATE INDEX IF NOT EXISTS idx_bookings_master_date  ON bookings (master, date);
CREATE INDEX IF NOT EXISTS idx_clients_phone         ON clients (phone);
