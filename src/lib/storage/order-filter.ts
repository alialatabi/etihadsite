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
 * quote, comma, parenthesis or backslash of the customer's text can ever reach PostgREST or Postgres.
 */
import { governorates } from "../../content/ar/governorates";
import { MATERIALS, ORDER_STATUSES } from "../types";
import type { Material, OrderListFilter, OrderRecord, OrderStatus } from "../types";
import { cleanSearchText, parseDate, phoneDigitsOf } from "./generation-filter";

/** Fewest digits (after the country prefix and the leading 0 are removed) that make a phone search: "0770" -> "770". */
export const ORDER_SEARCH_PHONE_MIN_DIGITS = 3;

const TELEGRAM_VALUES: readonly string[] = ["sent", "unsent"];

/** Letters people write one way or the other: a query letter matches every member of its class. */
const LETTER_CLASSES: readonly string[] = ["اأإآٱ", "هة", "يىئ", "وؤ"];
const CLASS_OF = new Map<string, string>(LETTER_CLASSES.flatMap((set) => [...set].map((ch) => [ch, `[${set}]`] as const)));

/** Tatweel, tashkeel (U+064B-065F) and the superscript alef: dropped from the query. */
const DROPPED_RE = /[ـً-ٰٟ]/u;
const DIGIT_RE = /^[0-9٠-٩۰-۹]$/u;
const ALNUM_RE = /^[\p{L}\p{N}]$/u;
const SPACE_RE = /^\s$/u;

/**
 * The regular-expression source for a search text, or '' when the text can match nothing (empty, or without a
 * single letter or digit: punctuation alone would otherwise be a run of wildcards that matches every order).
 *
 *  - letters of [اأإآٱ] [هة] [يىئ] [وؤ] become their class, so «احمد» finds «أحمد»;
 *  - every digit becomes a class of its three scripts ([0٠۰]), so an order number matches whichever digits were typed;
 *  - tatweel and tashkeel are dropped;
 *  - other letters and digits, and `-`, stay as they are; a run of spaces becomes ` +`;
 *  - every other character (one code point each) becomes `.`, the one-character wildcard.
 *
 * The result only ever holds letters, digits, `-`, `.`, ` +` and `[...]` classes of plain letters or digits.
 */
export function searchPattern(text: unknown): string {
  type Token = { kind: "space" | "wild" | "lit"; src: string };
  const tokens: Token[] = [];
  let anchored = false; // at least one letter or digit
  for (const ch of cleanSearchText(text)) {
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
      tokens.push({ kind: "lit", src: CLASS_OF.get(ch) as string });
      anchored = true;
    } else if (ALNUM_RE.test(ch)) {
      tokens.push({ kind: "lit", src: ch });
      anchored = true;
    } else if (ch === "-") {
      tokens.push({ kind: "lit", src: "-" });
    } else {
      tokens.push({ kind: "wild", src: "." });
    }
  }
  if (!anchored) return "";
  while (tokens.length > 0 && tokens[tokens.length - 1].kind === "space") tokens.pop();
  return tokens.map((t) => t.src).join("");
}

export interface ResolvedOrderFilter {
  /** `pattern`: searchPattern of the text (never ''); `phoneDigits`: digits of a phone-like text ('' when it is not one), matched as a substring of the phone. */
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
    out.search = { pattern, phoneDigits: phoneDigitsOf(cleanSearchText(f.search), ORDER_SEARCH_PHONE_MIN_DIGITS) };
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
    if (r.search.phoneDigits !== "") clauses.push(`record->customer->>phone.like."*${r.search.phoneDigits}*"`);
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
    const byPhone = r.search.phoneDigits !== "" && typeof o.customer?.phone === "string" && o.customer.phone.includes(r.search.phoneDigits);
    if (!byText && !byPhone) return false;
  }
  return true;
}
