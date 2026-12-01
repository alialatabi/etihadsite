/**
 * Search and filters of /admin/designs/phones over the lists `heavy.ts` builds. Pure (no I/O).
 * These functions only FILTER: they never re-sort, because `buildPhoneEntries` / `buildIpEntries` already give the
 * order the page needs (heavy first, then blocked heavy, then the rest by last activity).
 *
 * One search box, two kinds of text; a text is ONE kind (an IP wins):
 * - an IP needle: lower-cased hex digits, dots and colons with at least one dot or colon and 3 characters or more
 *   (5.62, 2001:db8, ::1). It is searched in IP texts ONLY, never as phone digits (5.62 must not find every number that
 *   holds 562). A phone written with dots (0770.123.4567) is therefore an IP-looking text: write it with spaces or dashes;
 * - a PHONE needle: only digits (any script) and the separators space + - ( ) ; the country code and one leading zero
 *   are dropped, so 0770…, 964…, +964… and Arabic digits all search the same digits; fewer than 3 digits is no needle
 *   («0», «964», «77» are not searches). A bare number like 192 is a phone needle only.
 * Text of neither kind matches nothing (never everything).
 */
import { normaliseDigits } from '@/lib/parse/digits';
import type { IpEntry, PhoneEntry } from './heavy';
import type { PhonesEcho } from './phones-params';

/** Fewest digits that make a phone search. */
const MIN_PHONE_DIGITS = 3;
/** Fewest characters that make an IP search. */
const MIN_IP_CHARS = 3;
/** Iraq's country code: alone it is no search (every number starts with it). */
const COUNTRY_CODE = '964';

const PHONE_TEXT = /^[\d\s+\-()]+$/;
const IP_TEXT = /^[0-9a-f.:]+$/;

export interface SearchNeedle {
  /** Digits to find inside a phone without its country code ('' = not a phone search). */
  phone: string;
  /** Lower-case text to find inside an IP text ('' = not an IP search). */
  ip: string;
}

export function searchNeedle(q: string): SearchNeedle {
  const text = normaliseDigits(q).trim();
  const lower = text.toLowerCase();
  const ip = lower.length >= MIN_IP_CHARS && IP_TEXT.test(lower) && /[.:]/.test(lower) ? lower : '';
  let phone = '';
  if (ip === '' && text !== '' && PHONE_TEXT.test(text)) {
    let d = text.replace(/\D/g, '');
    if (d.startsWith('00964')) d = d.slice(5);
    else if (d.startsWith(COUNTRY_CODE)) d = d.slice(3);
    else if (d.startsWith('0')) d = d.slice(1);
    if (d === COUNTRY_CODE) d = '';
    phone = d.length >= MIN_PHONE_DIGITS ? d : '';
  }
  return { phone, ip };
}

/** What the page applies to a list. */
export interface PhonesFilter {
  echo: PhonesEcho;
  /** Start of `from` / start of the day after `to` (shop days, as instants); null = not set. */
  sinceIso: string | null;
  untilIso: string | null;
  /** False when the day counts of this view could not be loaded: the usage filter is then ignored. */
  usageKnown: boolean;
}

const at = (iso: string): number => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

function inRange(lastAt: string, f: PhonesFilter): boolean {
  if (f.sinceIso === null && f.untilIso === null) return true;
  const t = at(lastAt);
  if (f.sinceIso !== null && t < at(f.sinceIso)) return false;
  if (f.untilIso !== null && t >= at(f.untilIso)) return false;
  return true;
}

/** Does `phone` (964 + 10 digits) hold the digits of a phone needle? */
function phoneHas(phone: string, digits: string): boolean {
  return digits !== '' && (phone.startsWith(COUNTRY_CODE) ? phone.slice(3) : phone).includes(digits);
}

const textHas = (texts: readonly string[], needle: string): boolean => needle !== '' && texts.some((t) => t.toLowerCase().includes(needle));

/** Every stored text of each IP key, from the IP list (the phone rows hold one text each, the key may have more). */
function textsByKey(ips: readonly IpEntry[]): Map<string, string[]> {
  return new Map(ips.map((i) => [i.ipKey, i.ips]));
}

/**
 * The phone view's list after the search, the links filter, the date range and the exact IP / phone filters.
 * State and usage come after ({@link stateAndUsage}) so the chip counts can be taken in between.
 */
export function matchPhones(phones: readonly PhoneEntry[], ips: readonly IpEntry[], f: PhonesFilter): PhoneEntry[] {
  const { echo } = f;
  const needle = searchNeedle(echo.q);
  const searching = echo.q !== '';
  const texts = textsByKey(ips);
  return phones.filter((e) => {
    if (searching) {
      const byPhone = phoneHas(e.phone, needle.phone);
      const byIp =
        needle.ip !== '' && e.ips.some((l) => textHas([l.ip, ...(texts.get(l.ipKey) ?? [])], needle.ip));
      if (!byPhone && !byIp) return false;
    }
    if (echo.links === 'multi' && e.ips.length < 2) return false;
    if (echo.ip && !e.ips.some((l) => l.ipKey === echo.ip)) return false;
    if (echo.phone && e.phone !== echo.phone) return false;
    return inRange(e.lastAt, f);
  });
}

/** The IP view's list after the same steps: the search matches an IP text or any linked phone. */
export function matchIps(ips: readonly IpEntry[], f: PhonesFilter): IpEntry[] {
  const { echo } = f;
  const needle = searchNeedle(echo.q);
  const searching = echo.q !== '';
  return ips.filter((e) => {
    if (searching) {
      const byIp = textHas(e.ips, needle.ip);
      const byPhone = needle.phone !== '' && e.phones.some((p) => phoneHas(p.phone, needle.phone));
      if (!byIp && !byPhone) return false;
    }
    if (echo.links === 'multi' && e.phones.length < 2) return false;
    if (echo.links === 'none' && e.phones.length > 0) return false;
    if (echo.ip && e.ipKey !== echo.ip) return false;
    if (echo.phone && !e.phones.some((p) => p.phone === echo.phone)) return false;
    return inRange(e.lastAt, f);
  });
}

interface Stateful {
  blocked: boolean;
  heavy: unknown;
  usage: { today: number } | null;
}

/** The state and usage filters. A usage that could not be loaded is ignored (it would otherwise hide everything). */
export function stateAndUsage<T extends Stateful>(list: readonly T[], f: PhonesFilter): T[] {
  const { state, usage } = f.echo;
  return list.filter((e) => {
    if (state === 'blocked' && !e.blocked) return false;
    if (state === 'active' && e.blocked) return false;
    if (!f.usageKnown) return true;
    if (usage === 'heavy' && e.heavy === null) return false;
    if (usage === 'today' && (e.usage?.today ?? 0) < 1) return false;
    return true;
  });
}

/** The three chips: everything, heavy (blocked ones too) and blocked, of the list the OTHER filters leave. */
export function chipCounts(list: readonly Stateful[]): { all: number; heavy: number; blocked: number } {
  return {
    all: list.length,
    heavy: list.filter((e) => e.heavy !== null).length,
    blocked: list.filter((e) => e.blocked).length,
  };
}
