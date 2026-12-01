/**
 * The phone the customer gave at the phone gate (after the first AI design), kept in localStorage so the gate is
 * asked once per device and the phone is prefilled at checkout. This is a deliberate exception to "no phone in
 * localStorage" (owner decision 2026-12-01; the draft store still never keeps personal fields).
 *
 * Shape: { v: 1, phone: '9647701234567', savedAt }. Every call is best effort and SSR-safe: with no `window`, or a
 * blocked / full storage, `loadLead` answers null and `saveLead` does not throw. A stored value that is not a valid
 * normalised Iraqi phone is ignored and removed.
 */
import { normalisePhone } from '@/lib/parse/phone';

export const LEAD_KEY = 'ub:lead:v1';

/** The stored phone in normalised form (964 + 10 digits), or null when there is none or it is not valid. */
export function loadLead(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(LEAD_KEY);
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    if (v && typeof v === 'object' && (v as { v?: unknown }).v === 1) {
      const phone = (v as { phone?: unknown }).phone;
      if (typeof phone === 'string' && /^964\d{10}$/.test(phone) && normalisePhone(phone) === phone) return phone;
    }
    window.localStorage.removeItem(LEAD_KEY); // junk or an old shape: forget it, the gate asks again
  } catch {
    try {
      window.localStorage.removeItem(LEAD_KEY); // not JSON
    } catch {
      /* storage blocked: no stored lead */
    }
  }
  return null;
}

/**
 * Normalises `phone` and stores it. Returns the normalised phone (964…), or null when `phone` is not a valid Iraqi
 * mobile number (nothing is stored then). A storage failure is silent: the normalised phone is still returned.
 */
export function saveLead(phone: string, now: number = Date.now()): string | null {
  const normalised = normalisePhone(phone);
  if (!normalised) return null;
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(LEAD_KEY, JSON.stringify({ v: 1, phone: normalised, savedAt: now }));
  } catch {
    /* blocked or full: the gate will ask again next time */
  }
  return normalised;
}

/**
 * The phone another tab of this device just stored: a `storage` event for the lead key (or a whole-storage clear, key
 * null) re-reads the store. Null for any other key, and null when nothing valid is stored, so a removed lead never
 * re-opens the gate of a tab that already passed it.
 */
export function leadFromStorageEvent(e: { key: string | null }): string | null {
  if (e.key !== null && e.key !== LEAD_KEY) return null;
  return loadLead();
}
