(() => {
  'use strict';

  const CONFIG = window.FREYLIN_CONFIG;
  const CACHE_KEY = 'freylin_services_cache_v1';

  /* ---------------------------------------
     Services catalog — maps the backend /services response into the
     normalized shape used by the UI. The backend row mirrors the services
     DB table: nested category/name objects (ru/de/ua), price_from,
     price_to, duration_minutes, master, sort_order. Optional en strings
     are picked up automatically if the backend ever adds them; until then
     the UI falls back to de → ru for the EN locale.
  --------------------------------------- */
  function normalizeRecord(raw) {
    return {
      id: raw.id,
      // name_en / category_en do not exist in the backend services table by
      // design — they land here as undefined and the UI falls back to the
      // DE strings for the EN locale. Deliberate trade-off, not a bug. If a
      // real English translation is ever needed, add _en columns to the
      // services table and to the /services response mapping; this code
      // will pick them up automatically.
      category: raw.category || { ru: raw.category_ru, de: raw.category_de, ua: raw.category_ua, en: raw.category_en },
      name: raw.name || { ru: raw.name_ru, de: raw.name_de, ua: raw.name_ua, en: raw.name_en },
      priceFrom: raw.priceFrom ?? raw.price_from,
      priceTo: raw.priceTo ?? raw.price_to ?? null,
      durationMinutes: raw.durationMinutes ?? raw.duration_minutes,
      master: raw.master,
      sortOrder: raw.sortOrder ?? raw.sort_order ?? 0,
      active: raw.active !== undefined ? raw.active : true,
    };
  }

  async function fetchServicesRemote() {
    const response = await fetch(CONFIG.SERVICES_URL, {
      signal: AbortSignal.timeout(CONFIG.FETCH_TIMEOUT_MS || 12000),
    });
    if (!response.ok) throw new Error(`Services request failed with status ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error('Services response is not an array');
    return data.map(normalizeRecord).filter(record => record.active === true);
  }

  // KNOWN LIMITATION (backend /available-slots): this endpoint doesn't
  // accept addon_ids, so slots are computed from the BASE service duration
  // only — chosen Elena modifiers don't extend the blocked interval.
  // Harmless today (both live modifiers add 0 minutes); the backend route
  // carries the matching TODO. If a modifier with real duration appears,
  // the backend must decide: either accept a total duration here, or rely
  // on create-booking's final conflict check — do not silently assume
  // either way.
  async function fetchAvailabilityRemote({ master, serviceId, date }) {
    const url = new URL(CONFIG.AVAILABILITY_URL);
    url.searchParams.set('date', date);
    url.searchParams.set('master', master);
    url.searchParams.set('service_id', serviceId);

    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(CONFIG.FETCH_TIMEOUT_MS || 12000),
    });
    if (!response.ok) throw new Error(`Availability request failed with status ${response.status}`);

    // Closed days return proper JSON: {available_slots: [], closed: true}.
    // An empty 200 body is kept as a defensive fallback meaning "no slots",
    // so a backend regression degrades gracefully instead of throwing.
    const text = await response.text();
    if (!text.trim()) return [];

    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.available_slots)) {
      throw new Error('Availability response has no available_slots array');
    }
    return data.available_slots;
  }

  /* ---------------------------------------
     Client-side cache (localStorage, TTL-based)
  --------------------------------------- */
  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const { timestamp, records } = JSON.parse(raw);
      if (Date.now() - timestamp > CONFIG.SERVICES_CACHE_TTL_MS) return null;
      return records;
    } catch {
      return null;
    }
  }

  function writeCache(records) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), records }));
    } catch {
      // Storage unavailable (private mode, quota) — cache is best-effort.
    }
  }

  function clearServicesCache() {
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch {
      // no-op
    }
  }

  async function fetchServices({ forceRefresh = false } = {}) {
    if (!forceRefresh) {
      const cached = readCache();
      if (cached) return cached;
    }

    const records = await fetchServicesRemote();
    writeCache(records);
    return records;
  }

  // Create the booking. Deliberately no retry and no in-flight dedupe at
  // this layer — the backend has NO request idempotency, so a repeated POST
  // creates a second real booking. The only safe double-submit protection
  // is upstream: the submit button locks synchronously before this is
  // called and stays locked until an error comes back.
  async function createBooking(payload) {
    const response = await fetch(CONFIG.BOOKING_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(CONFIG.FETCH_TIMEOUT_MS || 12000),
    });
    if (!response.ok) throw new Error(`Booking request failed with status ${response.status}`);

    const data = await response.json();
    // Business rejections (e.g. slot_taken) arrive as HTTP 200 with
    // success:false and are VALID responses the caller must branch on —
    // only a body without a boolean success flag is malformed and throws.
    if (!data || typeof data.success !== 'boolean') {
      throw new Error('Booking response has no success flag');
    }
    return data;
  }

  // Availability is deliberately NOT cached, unlike the services catalog:
  // slots can be taken by another client at any moment, and a stale list
  // would let the user pick a time that create-booking then has to reject.
  // One lightweight GET per date selection buys always-fresh data.
  function fetchAvailability(params) {
    return fetchAvailabilityRemote(params);
  }

  /* ---------------------------------------
     Filtering / grouping helpers
  --------------------------------------- */
  function getServicesForMaster(records, master) {
    return records
      .filter(r => r.master === master)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  function groupByCategory(records, lang) {
    const groups = new Map();

    [...records]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .forEach(record => {
        const categoryName = record.category[lang] || record.category.de || record.category.ru;
        if (!groups.has(categoryName)) groups.set(categoryName, []);
        groups.get(categoryName).push(record);
      });

    return [...groups.entries()].map(([category, items]) => ({ category, items }));
  }

  window.Services = {
    fetchServices,
    fetchAvailability,
    createBooking,
    getServicesForMaster,
    groupByCategory,
    clearServicesCache,
  };
})();
