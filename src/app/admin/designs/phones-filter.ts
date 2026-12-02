/**
 * Search and filters of /admin/designs/phones over the lists `heavy.ts` builds. Pure (no I/O).
 * These functions only FILTER: they never re-sort, because `buildPhoneEntries` / `buildIpEntries` already give the
 * order the page needs (heavy first, then blocked heavy, then the rest by last activity).
 *
 * One search box, two kinds of text. Invisible direction marks are dropped first and typographic hyphens read as `-`
 * (a number pasted from WhatsApp carries them):
 * - an IP needle: lower-cased hex digits, dots and colons, 3 characters or more (5.62, 2001:db8, ::1, and a bare
 *   192 / db8 / fe80, the first octet or group of an IP). It is searched in IP texts. A text with a dot or a colon
 *   is IP ONLY, never phone digits (5.62 must not find every number that holds 562), so a phone written with dots
 *   (0770.123.4567) is an IP-looking text: write it with spaces or dashes. A bare run of digits is searched as both,
 *   except one that starts with 0 or 964 (that is a phone, never an IP);
 * - a PHONE needle: only digits (any script) and the separators space + - ( ); the country code and one leading zero
 *   are dropped, so 0770..., 964..., +964... and Arabic digits all search the same digits. The typed digits count
 *   (3 or more), so a short result still searches: 077 / 96477 find numbers that START with 77, and the typed digits
 *   (077, 039, 9645) are also looked for as typed inside the number, but never the 2-digit 77 alone as a substring.
 *   Bare «0», «964», «0964» and «000» are no search.
 * Text of neither kind matches nothing (never everything).
 */
import { normaliseDigits } from '@/lib/parse/digits';
import type { IpEntry, PhoneEntry } from './heavy';
import { stripMarks, type PhonesEcho } from './phones-params';

/** Fewest typed digits that make a phone search. */
const MIN_PHONE_DIGITS = 3;
/** Fewest characters that make an IP search. */
const MIN_IP_CHARS = 3;
/** Fewest digits a short prefix (077 -> 77) may keep to be searched from the start of the number. */
const MIN_PREFIX_DIGITS = 2;
/** Iraq's country code: alone it is no search (every number starts with it). */
const COUNTRY_CODE = '964';

const PHONE_TEXT = /^[\d\s+\-()]+$/;
const IP_TEXT = /^[0-9a-f.:]+$/;
/** Typographic hyphens (non-breaking, figure dash, en / em dash, minus) people paste inside a number. */
const DASHES_RE = /[\u{2010}-\u{2015}\u{2212}]/gu;

export interface SearchNeedle {
  /** Digits to find inside a phone without its country code ('' = not a phone search). */
  phone: string;
  /** Lower-case text to find inside an IP text ('' = not an IP search). */
  ip: string;
  /** Digits the phone (without its country code) must START with: a short prefix such as 077 (absent = none). */
  phoneStart?: string;
  /** The typed digits (039, 9645) to find inside the phone without its country code, when too few were left after the 0 / 964 (absent = none). */
  phoneAlt?: string;
}

export function searchNeedle(q: string): SearchNeedle {
  const text = stripMarks(normaliseDigits(q)).replace(DASHES_RE, '-').trim();
  const lower = text.toLowerCase();
  const out: SearchNeedle = { phone: '', ip: '' };
  if (text === '') return out;

  const bareDigits = /^\d+$/.test(text);
  if (lower.length >= MIN_IP_CHARS && IP_TEXT.test(lower) && /[0-9a-f]/.test(lower) && !(bareDigits && /^(0|964)/.test(lower))) {
    out.ip = lower;
  }

  const typed = text.replace(/\D/g, '');
  if (PHONE_TEXT.test(text) && typed.length >= MIN_PHONE_DIGITS && !/^0+$/.test(typed) && !['964', '0964', '00964'].includes(typed)) {
    let d = typed;
    if (d.startsWith('00964')) d = d.slice(5);
    else if (d.startsWith(COUNTRY_CODE)) d = d.slice(3);
    else if (d.startsWith('0')) d = d.slice(1);
    if (d.length >= MIN_PHONE_DIGITS) out.phone = d;
    else if (d !== typed) {
      // Too few digits left after the 0 / 964: it is either the start of the number (077 -> 77) or the digits as
      // typed inside it (039, 9645); the typed digits are never searched as the shorter 2-digit text alone.
      if (d.length >= MIN_PREFIX_DIGITS) out.phoneStart = d;
      out.phoneAlt = typed.replace(/^00/, '');
    }
  }
  return out;
}

/** What the page applies to a list. */
export interface PhonesFilter {
  echo: PhonesEcho;
  /** Start of `from` / start of the day after `to` (shop days, as instants); null = not set. */
  sinceIso: string | null;
  untilIso: string | null;
  /** False when the day counts of this view could not be loaded: the usage filter is then ignored. */
  usageKnown: boolean;
  /** False when the leads could not be read: an IP's phone list is then unknown, so the links filter is ignored. Default true. */
  phonesKnown?: boolean;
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

/** Does `phone` (964 + 10 digits) answer a phone needle: the digits anywhere, or a short prefix at its start? */
function phoneHas(phone: string, n: SearchNeedle): boolean {
  const local = phone.startsWith(COUNTRY_CODE) ? phone.slice(3) : phone;
  return (
    (n.phone !== '' && local.includes(n.phone)) ||
    (n.phoneStart !== undefined && local.startsWith(n.phoneStart)) ||
    (n.phoneAlt !== undefined && local.includes(n.phoneAlt))
  );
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
      const byPhone = phoneHas(e.phone, needle);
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
      const byPhone = e.phones.some((p) => phoneHas(p.phone, needle));
      if (!byIp && !byPhone) return false;
    }
    if (f.phonesKnown !== false) {
      if (echo.links === 'multi' && e.phones.length < 2) return false;
      if (echo.links === 'none' && e.phones.length > 0) return false;
    }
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
