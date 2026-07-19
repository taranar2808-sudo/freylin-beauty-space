/* ---------------------------------------
   FREYLIN BEAUTY SPACE — runtime config
   Endpoint URLs of the Freylin backend (Express + SQLite, this repo).
   No secrets here — same trust level as a public form action.
--------------------------------------- */
const API_BASE_URL = 'http://localhost:3000'; // поменять на прод-домен позже

window.FREYLIN_CONFIG = {
  API_BASE_URL,
  SERVICES_URL: `${API_BASE_URL}/services`,
  AVAILABILITY_URL: `${API_BASE_URL}/available-slots`,
  BOOKING_URL: `${API_BASE_URL}/create-booking`,
  PORTFOLIO_URL: `${API_BASE_URL}/portfolio`,

  // Canonical (Russian) name of the services category whose rows are
  // price add-ons rather than standalone services. Hidden from the public
  // price list and the booking category tiles; offered as optional
  // checkboxes after a main service is picked. Must match the category_ru
  // value in the backend services table exactly.
  ADDONS_CATEGORY_RU: 'Модификаторы',

  // Client-side cache lifetime for the services catalog.
  SERVICES_CACHE_TTL_MS: 8 * 60 * 1000,

  // Abort backend GET requests (services and availability alike) that don't
  // answer within this window, so the widget falls into its error state
  // instead of hanging on the loading indicator.
  FETCH_TIMEOUT_MS: 12 * 1000,
};
