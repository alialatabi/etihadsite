/**
 * Query string of /admin/designs/phones: the search box and the notice a phone action leaves behind.
 * Pure (no I/O). Nothing in the URL is trusted: a bad value is dropped.
 */
import { normaliseDigits } from '@/lib/parse/digits';

export const PHONES_PATH = '/admin/designs/phones';
/** Most numbers listed on the page (the newest ones). */
export const PHONES_LIST_CAP = 200;
/** Most leads the phones page loads in one go (newest first); a notice shows when more exist. */
export const PHONES_LOAD_CAP = 5000;
/** Longest search text kept. */
export const MAX_PHONE_QUERY_LENGTH = 30;

/** `invalid` = a bad phone, `notReady` = the phone tables are missing, `failed` = the storage call failed. */
export type PhonesError = 'invalid' | 'notReady' | 'failed';
const ERRORS: readonly PhonesError[] = ['invalid', 'notReady', 'failed'];

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

export interface PhonesParams {
  /** The search as typed (cleaned), to put back in the box. */
  q: string;
  /**
   * What storage searches: the typed text with its digits normalised ('' = no search at all). The adapters turn it into
   * phone digits (3 or more; text that is not a phone, or too short, matches NOTHING). It is never dropped here: a search
   * that is too short must show an empty list, not every number.
   */
  search: string;
  error: PhonesError | null;
}

export function parsePhonesParams(sp: Raw): PhonesParams {
  const raw = (first(sp.q) ?? '').replace(/\s+/g, ' ').trim();
  const q = raw.length > MAX_PHONE_QUERY_LENGTH ? raw.slice(0, MAX_PHONE_QUERY_LENGTH).trim() : raw;
  const err = first(sp.error);
  return { q, search: normaliseDigits(q), error: ERRORS.find((e) => e === err) ?? null };
}

/** The phones page URL for a search and an optional notice. */
export function phonesHref(q: string, error?: PhonesError): string {
  const p = new URLSearchParams();
  const text = q.replace(/\s+/g, ' ').trim().slice(0, MAX_PHONE_QUERY_LENGTH);
  if (text) p.set('q', text);
  if (error) p.set('error', error);
  const s = p.toString();
  return s ? `${PHONES_PATH}?${s}` : PHONES_PATH;
}
