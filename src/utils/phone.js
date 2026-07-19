// Phone normalization — the known tech-debt fix from the Airtable era, where
// '+49 170 1234567', '0170 1234567' and '01701234567' created three separate
// client records. Every phone must pass through normalizePhone() before it is
// stored in or matched against clients.phone.

const GERMAN_COUNTRY_CODE = '49';

/**
 * Normalize a user-typed phone number to E.164 ('+491701234567').
 *
 * Rules, in order:
 *   1. '+…'  — already international; kept as-is.
 *   2. '00…' — international dialing prefix; replaced with '+'.
 *   3. '0…'  — German national format; '0' replaced with '+49'.
 *   4. '49…' (11+ digits) — international number typed without '+'.
 *   5. '1…' (10-11 digits) — German mobile typed without the leading 0
 *      (e.g. '170 1234567'); prefixed with '+49'.
 * The '(0)' in '+49 (0) 170…' is dropped. All spaces, dashes, dots and
 * parentheses are ignored.
 *
 * Returns the E.164 string, or null when the input can't be interpreted as
 * a phone number — callers must decide how to handle null (never store a
 * guess as clients.phone).
 */
export function normalizePhone(raw) {
  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  if (!hasPlus) {
    if (digits.startsWith('00')) {
      digits = digits.slice(2);
    } else if (digits.startsWith('0')) {
      digits = GERMAN_COUNTRY_CODE + digits.slice(1);
    } else if (digits.startsWith(GERMAN_COUNTRY_CODE) && digits.length >= 11) {
      // '49 170 1234567' — international without '+'; keep as-is.
    } else if (digits.startsWith('1') && digits.length >= 10 && digits.length <= 11) {
      digits = GERMAN_COUNTRY_CODE + digits;
    } else {
      return null;
    }
  }

  // German convention '+49 (0) 170…' — the optional trunk zero after the
  // country code is not dialed and must not survive normalization.
  if (digits.startsWith(GERMAN_COUNTRY_CODE + '0')) {
    digits = GERMAN_COUNTRY_CODE + digits.slice(GERMAN_COUNTRY_CODE.length + 1);
  }

  const normalized = '+' + digits;
  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}
