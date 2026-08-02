import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import servicesRouter from './routes/services.js';
import availableSlotsRouter from './routes/available-slots.js';
import createBookingRouter from './routes/create-booking.js';
import portfolioRouter from './routes/portfolio.js';
import { createAdminRouter } from './routes/admin.js';
import { corsMiddleware, parseAllowedOrigins } from './middleware/cors.js';
import { createRateLimiter, BOOKING_RATE_LIMIT, READ_RATE_LIMIT } from './middleware/rateLimits.js';
import { PORTFOLIO_UPLOADS_DIR } from './services/portfolioStorage.js';

// Static admin frontend (login + dashboard) lives outside src/. Serving the
// HTML needs no auth on purpose: the data is protected at the API level
// (requireAdminAuth inside the admin router), not by hiding pages.
const ADMIN_STATIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../admin');
const PUBLIC_STATIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../');
// create-booking carries only short text fields — anything bigger than this
// is garbage, so body-parser rejects it with 413 before it eats memory.
export const JSON_BODY_LIMIT = '10kb';

/**
 * App factory, same pattern as the router factories: server.js mounts the
 * defaults, tests inject tiny rate limits / stub routers.
 */
export function createApp({
  allowedOrigins = parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
  bookingRateLimit = BOOKING_RATE_LIMIT,
  readRateLimit = READ_RATE_LIMIT,
  jsonBodyLimit = JSON_BODY_LIMIT,
  services = servicesRouter,
  availableSlots = availableSlotsRouter,
  createBooking = createBookingRouter,
  admin = {},
} = {}) {
  const app = express();

  // NOTE for the VPS deploy: behind a reverse proxy (nginx) add
  // `app.set('trust proxy', 1)` here, otherwise every client shares the
  // proxy's IP and the per-IP rate limits throttle everyone together.
  // Helmet defaults, except Cross-Origin-Resource-Policy: its same-origin
  // default would make browsers refuse to render /uploads/portfolio images
  // inside the public site, which is served from a different origin. This
  // API exists to be consumed cross-origin, so cross-origin embedding of
  // its responses is the intended behavior, not a leak.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(corsMiddleware(allowedOrigins));
  app.use(express.json({ limit: jsonBodyLimit }));

  const readLimiter = createRateLimiter({
    ...readRateLimit,
    message: 'Too many requests, please slow down.',
  });
  const bookingLimiter = createRateLimiter({
    ...bookingRateLimit,
    message: 'Too many booking attempts from this address, please try again later.',
  });

  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.use('/services', readLimiter, services);
  app.use('/available-slots', readLimiter, availableSlots);
  app.use('/portfolio', readLimiter, portfolioRouter);
  // Uploaded portfolio photos (user content, gitignored). Filenames are
  // content-unique uuids, so a week of caching is safe.
  app.use('/uploads/portfolio', express.static(PORTFOLIO_UPLOADS_DIR, { maxAge: '7d' }));
  app.use('/create-booking', bookingLimiter, createBooking);
  // Admin panel: JSON API + session auth first, static login/dashboard
  // pages after (so /admin/api/* never falls through to the filesystem).
  app.use('/admin', createAdminRouter(admin), express.static(ADMIN_STATIC_DIR));
  app.use(express.static(PUBLIC_STATIC_DIR));
  // Both busy-time sources are honored everywhere: local bookings AND manual
  // Google Calendar events (freebusy) block slots in /available-slots and are
  // re-checked in /create-booking, fail-open on Google outages.

  // Body-parser rejections arrive here carrying their own status (413
  // oversized, 400 malformed JSON) — pass those through as JSON instead of
  // masking them as 500s. Anything without a status is a genuine bug.
  app.use((err, _req, res, _next) => {
    const status = err.status ?? err.statusCode ?? 500;
    if (status >= 500) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    res.status(status).json({ error: err.type ?? 'request_error', message: err.message });
  });

  return app;
}
