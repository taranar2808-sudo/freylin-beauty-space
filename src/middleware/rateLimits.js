import { rateLimit } from 'express-rate-limit';

// Rate-limit policy for the public API (per client IP). The booking
// endpoint writes to the DB and calls Google Calendar, so it gets a much
// tighter budget than the read-only catalog/slots endpoints. The read
// limit is shared between /services and /available-slots (one counter per
// IP for both) — 60/min still comfortably covers a user flipping through
// dates.
export const BOOKING_RATE_LIMIT = { windowMs: 15 * 60 * 1000, limit: 5 };
export const READ_RATE_LIMIT = { windowMs: 60 * 1000, limit: 60 };
// Password brute-force protection on POST /admin/login.
export const ADMIN_LOGIN_RATE_LIMIT = { windowMs: 15 * 60 * 1000, limit: 5 };

/**
 * Rate limiter factory: same express-rate-limit setup everywhere, only the
 * budget and the human-readable message differ. Tests inject tiny limits
 * instead of firing 60 real requests.
 *
 * @param {object} args
 * @param {number} args.windowMs
 * @param {number} args.limit — max requests per window per IP
 * @param {string} args.message — human-readable part of the 429 body
 */
export function createRateLimiter({ windowMs, limit, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true, // RateLimit-* response headers
    legacyHeaders: false, // no X-RateLimit-*
    // Default handler answers with plain text; the frontend expects JSON.
    handler: (_req, res) => res.status(429).json({ error: 'rate_limited', message }),
  });
}
