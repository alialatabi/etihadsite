/**
 * Filter of the admin orders list (OrderListFilter), shared by both adapters. Pure, relative imports only
 * (scripts load it through storage/local.ts under tsx). Modelled on generation-filter.ts, whose phone and date
 * helpers it reuses.
 *
 * `resolveOrderFilter` validates every value; an invalid value gives null = "no rows" (the adapters then answer an
 * empty page without a request). The Supabase adapter turns the resolved filter into PostgREST parameters
 * (`orderFilterQuery`), the local one tests rows in memory (`matchesOrderFilter`).
 *
 * The text search is ONE regular expression (`searchPattern`) used by both: Postgres `imatch` on the Supabase side,
 * a case-insensitive RegExp locally. It is built character by character from a fixed alphabet, so no metacharacter,
 * quote, comma, parenthesis or backslash of the customer's text can ever reach PostgREST or Postgres. The only
 * repetition in it is the one fixed `MARKS` class (`[...]*`, no user text), which makes tashkeel and tatweel optional
 * in the STORED name.
 */
import { governorates } from "../../content/ar/governorates";
import { MATERIALS, ORDER_STATUSES } from "../types";
import type { Material, OrderListFilter, OrderRecord, OrderStatus } from "../types";
import { cleanSearchText, parseDate, phoneDigitsOf } from "./generation-filter";

/** Fewest digits (after the country prefix and the leading 0 are removed) that make a phone search: "0770" -> "770". */
export const ORDER_SEARCH_PHONE_MIN_DIGITS = 3;

const TELEGRAM_VALUES: readonly string[] = ["sent", "unsent"];

/**
 * Letters people write one way or the other: a query letter matches every member of its class. The yeh class also
 * holds the Persian/Kurdish yeh (U+06CC) and a kaf class holds the Persian/Kurdish keheh (U+06A9), which the Erbil,
 * Sulaymaniyah and Duhok keyboards produce.
 */
const LETTER_CLASSES: readonly string[] = ["اأإآٱ", "هة", "يىئی", "وؤ", "كک"];
const CLASS_OF = new Map<string, string>(LETTER_CLASSES.flatMap((set) => [...set].map((ch) => [ch, `[${set}]`] as const)));

/** Tatweel, tashkeel (U+064B-065F) and the superscript alef: dropped from the query. */
const DROPPED_RE = /[ـً-ٰٟ]/u;
/**
 * The same marks as an optional run after every Arabic letter of the pattern, so a name stored with tashkeel or
 * tatweel («مُحمّد») is found by «محمد» and by its own exact text. A fixed string, no user text.
 */
const MARKS = "[ـً-ٰٟ]*";
/** Most characters of the text that make the pattern (MARKS follow every Arabic letter: this keeps the request line under 8 kB). */
const SEARCH_TOKENS_MAX = 50;
/** Invisible direction and zero-width marks a pasted phone, order number or name carries. Not ZWNJ/ZWJ: they are part of Kurdish and Persian names. */
const INVISIBLE_MARKS_RE = /[\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;
/** Other separators people write inside a phone number; read as `-` for the phone clause only. */
const PHONE_SEPARATORS_RE = /[./\u2010-\u2015\u2212]/g;
const ARABIC_RE = /^\p{Script=Arabic}$/u;
const DIGIT_RE = /^[0-9٠-٩۰-۹]$/u;
const ALNUM_RE = /^[\p{L}\p{N}]$/u;
const SPACE_RE = /^\s$/u;

/**
 * The regular-expression source for a search text, or '' when the text can match nothing (empty, or without a
 * single letter or digit: punctuation alone would otherwise be a run of wildcards that matches every order).
 *
 *  - letters of [اأإآٱ] [هة] [يىئ] [وؤ] become their class, so «احمد» finds «أحمد»;
 *  - every digit becomes a class of its three scripts ([0٠۰]), so an order number matches whichever digits were typed;
 *  - tatweel and tashkeel are dropped from the query, and every Arabic letter of the pattern is followed by the
 *    optional `MARKS` run, so the same marks may sit in the stored text;
 *  - other letters and digits, and `-`, stay as they are; a run of spaces becomes ` +`;
 *  - every other character (one code point each) becomes `.`, the one-character wildcard, except at the start and
 *    the end of the text, where it is dropped (a pasted number with a mark or a trailing dot must not demand a
 *    character there);
 *  - invisible direction marks are removed first (see `cleanOrderSearchText`);
 *  - at most `SEARCH_TOKENS_MAX` characters count; a longer text is a prefix search.
 *
 * The result only ever holds letters, digits, `-`, `.`, ` +`, `[...]` classes of plain letters or digits, and the
 * one fixed `MARKS` class with its `*`.
 */
export function searchPattern(text: unknown): string {
  type Token = { kind: "space" | "wild" | "lit"; src: string };
  const tokens: Token[] = [];
  let anchored = false; // at least one letter or digit
  for (const ch of cleanOrderSearchText(text)) {
    if (tokens.length >= SEARCH_TOKENS_MAX) break;
    if (DROPPED_RE.test(ch)) continue;
    if (SPACE_RE.test(ch)) {
      if (tokens.length > 0 && tokens[tokens.length - 1].kind !== "space") tokens.push({ kind: "space", src: " +" });
      continue;
    }
    if (DIGIT_RE.test(ch)) {
      const d = ch.charCodeAt(0) >= 0x6f0 ? ch.charCodeAt(0) - 0x6f0 : ch.charCodeAt(0) >= 0x660 ? ch.charCodeAt(0) - 0x660 : Number(ch);
      tokens.push({ kind: "lit", src: `[${d}${String.fromCharCode(0x660 + d)}${String.fromCharCode(0x6f0 + d)}]` });
      anchored = true;
    } else if (CLASS_OF.has(ch)) {
      tokens.push({ kind: "lit", src: (CLASS_OF.get(ch) as string) + MARKS });
      anchored = true;
    } else if (ALNUM_RE.test(ch)) {
      tokens.push({ kind: "lit", src: ARABIC_RE.test(ch) ? ch + MARKS : ch });
      anchored = true;
    } else if (ch === "-") {
      tokens.push({ kind: "lit", src: "-" });
    } else {
      tokens.push({ kind: "wild", src: "." });
    }
  }
  if (!anchored) return "";
  // Spaces and wildcards at either end are dropped; the first and last literal stay, so the result is never empty here.
  let from = 0;
  let to = tokens.length;
  while (from < to && tokens[from].kind !== "lit") from++;
  while (to > from && tokens[to - 1].kind !== "lit") to--;
  return tokens
    .slice(from, to)
    .map((t) => t.src)
    .join("");
}

/** The search text as typed: invisible direction marks removed, control characters and lone surrogates cleaned, cut to SEARCH_TEXT_MAX. */
function cleanOrderSearchText(raw: unknown): string {
  return cleanSearchText(String(raw ?? "").replace(INVISIBLE_MARKS_RE, ""));
}

/**
 * The digits of a phone-like search text for the orders search (matched inside the part of the stored phone after
 * 964). Pasted separators (`.`, `/`, Unicode dashes) count as dashes; a 0 kept after the country code
 * («+964 0770…») is dropped. «9645» may be the END of a phone, not a country code: phoneDigitsOf alone would eat its
 * 964 and leave too little, so it is kept when more than 3 digits come out. A plain «964» or «9647…» (the start every
 * stored phone has) gives no digits.
 */
function orderPhoneDigits(text: string): string {
  const t = text.replace(PHONE_SEPARATORS_RE, "-");
  let digits = phoneDigitsOf(t, ORDER_SEARCH_PHONE_MIN_DIGITS);
  if (digits === "") {
    const raw = phoneDigitsOf(`0${t}`, ORDER_SEARCH_PHONE_MIN_DIGITS + 1);
    if (/^964[^7]/.test(raw)) digits = raw;
  }
  return digits.replace(new RegExp(`^0(?=\\d{${ORDER_SEARCH_PHONE_MIN_DIGITS}})`), "");
}

export interface ResolvedOrderFilter {
  /** `pattern`: searchPattern of the text (never ''); `phoneDigits`: digits of a phone-like text ('' when it is not one), matched as a substring of the phone after its 964. */
  search?: { pattern: string; phoneDigits: string };
  status?: OrderStatus;
  since?: Date;
  until?: Date;
  material?: Material;
  governorate?: string;
  telegram?: "sent" | "unsent";
}

/**
 * The validated filter, or null when a given value is invalid or the search can match nothing (then no rows).
 * `search: undefined` is no search; a search that has no pattern ('' , spaces, punctuation only) matches nothing.
 */
export function resolveOrderFilter(f: OrderListFilter): ResolvedOrderFilter | null {
  const out: ResolvedOrderFilter = {};
  if (f.status !== undefined) {
    if (typeof f.status !== "string" || !(ORDER_STATUSES as readonly string[]).includes(f.status)) return null;
    out.status = f.status;
  }
  if (f.material !== undefined) {
    if (typeof f.material !== "string" || !(MATERIALS as readonly string[]).includes(f.material)) return null;
    out.material = f.material;
  }
  if (f.governorate !== undefined) {
    if (typeof f.governorate !== "string" || !(governorates as readonly string[]).includes(f.governorate)) return null;
    out.governorate = f.governorate;
  }
  if (f.telegram !== undefined) {
    if (typeof f.telegram !== "string" || !TELEGRAM_VALUES.includes(f.telegram)) return null;
    out.telegram = f.telegram;
  }
  const since = parseDate(f.since);
  if (since === null) return null;
  if (since) out.since = since;
  const until = parseDate(f.until);
  if (until === null) return null;
  if (until) out.until = until;
  if (f.search !== undefined) {
    if (typeof f.search !== "string") return null;
    const pattern = searchPattern(f.search);
    if (pattern === "") return null;
    out.search = { pattern, phoneDigits: orderPhoneDigits(cleanOrderSearchText(f.search)) };
  }
  return out;
}

/**
 * PostgREST query-string part (starts with `&`, may be empty) of a resolved filter. Every value is validated or
 * percent-encoded; the whole `or=(…)` value is encoded as one (so `&`, `#`, `+`, `=` cannot leave it). Two `or=`
 * parameters (the search and "telegram not sent") combine with AND. Values inside `or=()` are double-quoted; the
 * pattern has no quote, comma, parenthesis or backslash, and the phone digits are digits only.
 */
export function orderFilterQuery(r: ResolvedOrderFilter): string {
  let qs = "";
  if (r.status !== undefined) qs += `&record->>status=eq.${r.status}`;
  if (r.material !== undefined) qs += `&record->price->>material=eq.${r.material}`;
  if (r.governorate !== undefined) qs += `&record->customer->>governorate=eq.${encodeURIComponent(r.governorate)}`;
  if (r.telegram === "sent") qs += "&record->notified->>telegram=eq.sent";
  // A bare `neq.sent` would drop the rows where the value is null.
  else if (r.telegram === "unsent") qs += `&or=${encodeURIComponent("(record->notified->>telegram.is.null,record->notified->>telegram.neq.sent)")}`;
  if (r.since) qs += `&created_at=gte.${encodeURIComponent(r.since.toISOString())}`;
  if (r.until) qs += `&created_at=lt.${encodeURIComponent(r.until.toISOString())}`;
  if (r.search) {
    const pat = `"${r.search.pattern}"`;
    const clauses = [`record->customer->>name.imatch.${pat}`, `record->>displayNo.imatch.${pat}`];
    // Only the part after the country code is searched: «0964» or «647» must not match every phone.
    if (r.search.phoneDigits !== "") clauses.push(`record->customer->>phone.like."964*${r.search.phoneDigits}*"`);
    qs += `&or=${encodeURIComponent(`(${clauses.join(",")})`)}`;
  }
  return qs;
}

const compiled = new WeakMap<object, RegExp>();
function patternRegExp(search: NonNullable<ResolvedOrderFilter["search"]>): RegExp {
  let re = compiled.get(search);
  if (!re) {
    // `u`: a `.` is one code point (as in Postgres); `s`: a `.` also matches a newline (as in Postgres).
    re = new RegExp(search.pattern, "ius");
    compiled.set(search, re);
  }
  return re;
}

/** In-memory twin of orderFilterQuery for the local adapter. */
export function matchesOrderFilter(o: OrderRecord, r: ResolvedOrderFilter): boolean {
  if (r.status !== undefined && o.status !== r.status) return false;
  if (r.material !== undefined && o.price?.material !== r.material) return false;
  if (r.governorate !== undefined && o.customer?.governorate !== r.governorate) return false;
  if (r.telegram === "sent" && o.notified?.telegram !== "sent") return false;
  if (r.telegram === "unsent" && o.notified?.telegram === "sent") return false;
  if (r.since || r.until) {
    const t = new Date(o.createdAt).getTime();
    if (Number.isNaN(t)) return false;
    if (r.since && t < r.since.getTime()) return false;
    if (r.until && t >= r.until.getTime()) return false;
  }
  if (r.search) {
    const re = patternRegExp(r.search);
    const byText = (typeof o.customer?.name === "string" && re.test(o.customer.name)) || (typeof o.displayNo === "string" && re.test(o.displayNo));
    const phone = o.customer?.phone;
    const byPhone = r.search.phoneDigits !== "" && typeof phone === "string" && phone.startsWith("964") && phone.slice(3).includes(r.search.phoneDigits);
    if (!byText && !byPhone) return false;
  }
  return true;
}
