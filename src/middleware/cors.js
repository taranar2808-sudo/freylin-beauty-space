// Hand-rolled CORS check against an explicit origin allowlist — replaces the
// old blanket `Access-Control-Allow-Origin: *`.

/**
 * Parse the ALLOWED_ORIGINS .env value (comma-separated) into a clean list.
 *
 * @param {string} [value]
 * @returns {string[]}
 */
export function parseAllowedOrigins(value) {
  return (value ?? '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
}

/**
 * CORS middleware factory.
 *
 * Requests whose Origin is in the allowlist get that origin echoed back in
 * Access-Control-Allow-Origin; unknown origins get no CORS headers at all,
 * so the browser blocks the response on its side. Requests WITHOUT an
 * Origin header (curl, monitoring probes) pass through untouched on
 * purpose — the real abuse protection is rate limiting, and forcing an
 * Origin header would only break legitimate debugging tools.
 *
 * @param {string[]} allowedOrigins
 */
export function corsMiddleware(allowedOrigins) {
  const allowed = new Set(allowedOrigins);

  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowed.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      // The response now differs per Origin, so caches must key on it.
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  };
}
