/**
 * Query string of /admin/designs/phones: the view, the search, the filters, the page and the notice a phone action
 * leaves behind. Pure (no I/O). Nothing in the URL is trusted: a bad value is dropped, never thrown.
 */
import { normalisePhone } from '@/lib/parse/phone';
import { shopDayEndIso, shopDayStartIso } from './filters';
import { IP_KEY_RE, pageFromParam } from './summary';

export const PHONES_PATH = '/admin/designs/phones';
/** Cards on one page. */
export const PHONES_PAGE_SIZE = 24;
/** Most leads the phones page loads in one go (newest first); a notice shows when more exist. */
export const PHONES_LOAD_CAP = 5000;
/** Leads asked for when the storage has no `aiListAllLeads` (an older adapter): the list still shows. */
export const PHONES_FALLBACK_LIMIT = 500;
/** Longest search text kept: a full IPv6 text is 39 characters, an IPv4-mapped one 45. */
export const MAX_PHONE_QUERY_LENGTH = 45;
/** Rows of a card's linked list (an IP's phones, a phone's IPs) shown at once; the next ones sit in a «عرض الباقي» box. */
export const LINKED_VISIBLE = 5;
/** Most rows a card renders; the rest are one click away in the other view (24 a page). */
export const LINKED_MAX = 20;
/** Longest `back` value read by an action. */
const MAX_BACK_LENGTH = 2000;

/** `invalid` = a bad phone, `notReady` = the phone tables are missing, `failed` = the storage call failed. */
export type PhonesError = 'invalid' | 'notReady' | 'failed';
const ERRORS: readonly PhonesError[] = ['invalid', 'notReady', 'failed'];

export type PhonesView = 'phone' | 'ip';
export type StateFilter = '' | 'active' | 'blocked';
export type UsageFilter = '' | 'heavy' | 'today';
/** `multi` = more than one IP (phone view) / more than one phone (ip view); `none` = an IP with no phone (ip view only). */
export type LinksFilter = '' | 'multi' | 'none';

/** The validated values, ready to put back in the form and in links. */
export interface PhonesEcho {
  view: PhonesView;
  /** The search as typed (cleaned). */
  q: string;
  state: StateFilter;
  usage: UsageFilter;
  links: LinksFilter;
  /** `YYYY-MM-DD` (a shop day) or '': the last activity range. */
  from: string;
  to: string;
  /** An exact IP key (64 hex) or '': the list is cut to this IP / the phones that used it. */
  ip: string;
  /** An exact phone (964 + 10 digits) or '': the list is cut to this phone / the IPs it used. */
  phone: string;
}

/** Nothing set: the plain phone view. A link to another card starts from this and sets what it needs. */
export const NO_FILTERS: PhonesEcho = { view: 'phone', q: '', state: '', usage: '', links: '', from: '', to: '', ip: '', phone: '' };

export interface PhonesParams {
  echo: PhonesEcho;
  page: number;
  error: PhonesError | null;
  /** The instants of the date range (start of `from`, start of the day after `to`); null = not set. */
  sinceIso: string | null;
  untilIso: string | null;
  /** True when a search or any filter is set. */
  active: boolean;
  /** How many of the filters inside the «فلاتر» box are set (the date range counts once). */
  detailCount: number;
}

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/**
 * Invisible direction and zero-width marks a pasted phone or IP carries (WhatsApp, RTL pages). The same set as the
 * orders search (`order-filter.ts`, which is storage code and is not imported here). Not ZWNJ / ZWJ.
 */
const INVISIBLE_MARKS_RE = /[\u{061c}\u{200b}\u{200e}\u{200f}\u{202a}-\u{202e}\u{2060}\u{2066}-\u{2069}\u{feff}]/gu;

/** The text without invisible marks; the search box and the needle both read it. */
export function stripMarks(raw: string): string {
  return raw.replace(INVISIBLE_MARKS_RE, '');
}

function cleanQuery(raw: string): string {
  // Marks go BEFORE the length cut: a pasted full IPv6 text wrapped in marks must not lose its last characters.
  const q = stripMarks(raw).replace(/\s+/g, ' ').trim();
  return q.length > MAX_PHONE_QUERY_LENGTH ? q.slice(0, MAX_PHONE_QUERY_LENGTH).trim() : q;
}

/** `links=none` has no meaning for phones: only an IP can have no phone. */
function linksFor(view: PhonesView, links: LinksFilter): LinksFilter {
  return view === 'phone' && links === 'none' ? '' : links;
}

export function parsePhonesParams(sp: Raw): PhonesParams {
  const view: PhonesView = first(sp.view) === 'ip' ? 'ip' : 'phone';
  const stateRaw = first(sp.state);
  const state: StateFilter = stateRaw === 'active' || stateRaw === 'blocked' ? stateRaw : '';
  const usageRaw = first(sp.usage);
  const usage: UsageFilter = usageRaw === 'heavy' || usageRaw === 'today' ? usageRaw : '';
  const linksRaw = first(sp.links);
  const links = linksFor(view, linksRaw === 'multi' || linksRaw === 'none' ? linksRaw : '');

  // Both ends must be real days. A range written backwards is swapped as DAYS: swapping the instants afterwards
  // would be off by one, because `until` is the start of the day AFTER the last day.
  const fromRaw = first(sp.from) ?? '';
  const toRaw = first(sp.to) ?? '';
  let from = shopDayStartIso(fromRaw) ? fromRaw : '';
  let to = shopDayEndIso(toRaw) ? toRaw : '';
  if (from && to && from > to) [from, to] = [to, from];

  const ipRaw = first(sp.ip);
  const ip = ipRaw && IP_KEY_RE.test(ipRaw) ? ipRaw : '';
  // A phone in any writing (0770…, +964…, Arabic digits); only a whole valid number counts.
  const phoneRaw = first(sp.phone);
  const phone = (phoneRaw ? normalisePhone(phoneRaw.slice(0, 40)) : null) ?? '';

  const echo: PhonesEcho = { view, q: cleanQuery(first(sp.q) ?? ''), state, usage, links, from, to, ip, phone };
  const errRaw = first(sp.error);
  return {
    echo,
    page: pageFromParam(first(sp.page)),
    error: ERRORS.find((e) => e === errRaw) ?? null,
    sinceIso: from ? shopDayStartIso(from) : null,
    untilIso: to ? shopDayEndIso(to) : null,
    active: Boolean(echo.q || state || usage || links || from || to || ip || phone),
    detailCount: (state ? 1 : 0) + (usage ? 1 : 0) + (links ? 1 : 0) + (from || to ? 1 : 0),
  };
}

export interface PhonesQueryOpts {
  /** Written only above 1. */
  page?: number;
  error?: PhonesError;
  /** Values that replace the echo's (a chip, the view links, a card's link). */
  set?: Partial<PhonesEcho>;
}

/** The query string (no leading `?`) that reproduces `echo` (plus the overrides). Default view and page 1 are never written. */
export function phonesQuery(echo: PhonesEcho, opts: PhonesQueryOpts = {}): string {
  const e = { ...echo, ...opts.set };
  const links = linksFor(e.view, e.links);
  const p = new URLSearchParams();
  if (e.view === 'ip') p.set('view', 'ip');
  const q = cleanQuery(e.q);
  if (q) p.set('q', q);
  if (e.state) p.set('state', e.state);
  if (e.usage) p.set('usage', e.usage);
  if (links) p.set('links', links);
  if (e.from) p.set('from', e.from);
  if (e.to) p.set('to', e.to);
  if (e.ip) p.set('ip', e.ip);
  if (e.phone) p.set('phone', e.phone);
  if (opts.page !== undefined && opts.page > 1) p.set('page', String(opts.page));
  if (opts.error) p.set('error', opts.error);
  return p.toString();
}

/** The phones page URL for a list state and an optional notice. */
export function phonesHref(echo: PhonesEcho, opts: PhonesQueryOpts = {}): string {
  const q = phonesQuery(echo, opts);
  return q ? `${PHONES_PATH}?${q}` : PHONES_PATH;
}

/**
 * The list state a phone action was posted from, carried in its `back` value. Rebuilt through {@link parsePhonesParams},
 * never used as typed: only known, validated values survive, so a hostile value can neither open a redirect nor inject
 * a parameter. A missing or oversized value is the plain list.
 */
export function parseBack(back: string | string[] | undefined): { echo: PhonesEcho; page: number } {
  const raw = first(back);
  const sp = raw && raw.length <= MAX_BACK_LENGTH ? Object.fromEntries(new URLSearchParams(raw)) : {};
  const { echo, page } = parsePhonesParams(sp);
  return { echo, page };
}

/** The validated query (no leading `?`) of a `back` value. '' = the plain list. */
export function phonesBack(back: string | string[] | undefined): string {
  const { echo, page } = parseBack(back);
  return phonesQuery(echo, { page });
}
