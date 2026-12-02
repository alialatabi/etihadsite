/**
 * Heavy users of the AI designer, and the phone / IP lists of /admin/designs/phones built from storage rows. Pure (no I/O).
 *
 * HEAVY = in at least one of today / yesterday the day count reaches `heavyDailyThreshold(perIpDailyLimit)`
 * (max(3, limit - 1): 4 with the live limit 5), OR designs on at least HEAVY_MIN_ACTIVE_DAYS different days of the
 * last HEAVY_WINDOW_DAYS shop days (today included). Every number of the rule is a named constant below.
 *
 * Where the counts come from (never mixed): a PHONE's counts are its own designs (`aiPhoneDays`), never the sum of
 * its IPs, because carrier IPs are shared by many phones; an IP's counts are the `ai_usage` rows of kind 'image'.
 * A usage list that failed to load (`null`) gives no marks and `usage: null`; the list itself still builds.
 */
import { DAY_MS } from '@/lib/shop-time';
import type { AiBlock, AiLeadRecord, AiPhoneDay, AiUsageRow } from '@/lib/types';

/** Days of the window, today included. */
export const HEAVY_WINDOW_DAYS = 7;
/** The daily threshold never goes below this. */
export const HEAVY_MIN_DAILY = 3;
/** The daily threshold is the per-IP daily limit minus this (a user one short of the limit is already heavy). */
export const HEAVY_LIMIT_MARGIN = 1;
/** Designs on this many different days of the window make a user heavy. */
export const HEAVY_MIN_ACTIVE_DAYS = 3;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Designs per day needed on today or yesterday: max(3, limit - 1). A limit that is not a number gives the floor. */
export function heavyDailyThreshold(perIpDailyLimit: number): number {
  return Number.isFinite(perIpDailyLimit) ? Math.max(HEAVY_MIN_DAILY, Math.floor(perIpDailyLimit) - HEAVY_LIMIT_MARGIN) : HEAVY_MIN_DAILY;
}

function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);
}

/** The last HEAVY_WINDOW_DAYS shop days ending at `today` (YYYY-MM-DD), oldest first; a malformed day gives none. */
export function windowDays(today: string): string[] {
  if (!DAY_RE.test(today) || Number.isNaN(Date.parse(`${today}T00:00:00Z`))) return [];
  return Array.from({ length: HEAVY_WINDOW_DAYS }, (_, i) => shiftDay(today, i - (HEAVY_WINDOW_DAYS - 1)));
}

/** The first day of the window: what `aiPhoneDays` / `aiUsage` are asked for. */
export function windowStart(today: string): string {
  return windowDays(today)[0] ?? today;
}

/** What one phone or IP did in the window. */
export interface DayUsage {
  today: number;
  yesterday: number;
  /** Designs in the whole window. */
  windowTotal: number;
  /** Days of the window with at least one design. */
  activeDays: number;
}

const NO_USAGE: DayUsage = { today: 0, yesterday: 0, windowTotal: 0, activeDays: 0 };

/** Why a user is heavy (the card says it in words); `count` is the designs of that day, or the number of days. */
export interface HeavyReason {
  kind: 'today' | 'yesterday' | 'days';
  count: number;
}

/** Per-day counts (YYYY-MM-DD → designs) folded into a DayUsage; days outside the window are ignored. */
export function usageOf(perDay: ReadonlyMap<string, number> | undefined, today: string): DayUsage {
  if (!perDay) return { ...NO_USAGE };
  const inWindow = new Set(windowDays(today));
  const yesterday = shiftDay(today, -1);
  const out = { ...NO_USAGE };
  for (const [day, n] of perDay) {
    if (!inWindow.has(day) || !(n > 0)) continue;
    out.windowTotal += n;
    out.activeDays += 1;
    if (day === today) out.today = n;
    else if (day === yesterday) out.yesterday = n;
  }
  return out;
}

/** The reason a usage is heavy, or null. Today wins over yesterday, and a daily spike over the days rule. */
export function heavyReason(usage: DayUsage, threshold: number): HeavyReason | null {
  if (usage.today >= threshold) return { kind: 'today', count: usage.today };
  if (usage.yesterday >= threshold) return { kind: 'yesterday', count: usage.yesterday };
  if (usage.activeDays >= HEAVY_MIN_ACTIVE_DAYS) return { kind: 'days', count: usage.activeDays };
  return null;
}

/** Epoch ms of a stored timestamp (`Z` from local files, `+00:00` from Supabase); invalid is 0. */
function at(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

const newer = (a: string, b: string): string => (at(b) > at(a) ? b : a);

/** What the lists are built from. A `null` list is a load that failed. */
export interface HeavyInputs {
  leads: AiLeadRecord[];
  blocks: AiBlock[];
  /** `ai_usage` rows of kind image since the window start. */
  usageRows: AiUsageRow[] | null;
  /** `aiPhoneDays(windowStart)`. */
  phoneDays: AiPhoneDay[] | null;
  /** The shop day now. */
  today: string;
  /** `settings.perIpDailyLimit`. */
  perIpDailyLimit: number;
}

/** An IP a phone designed from. */
export interface PhoneIpLink {
  ipKey: string;
  ip: string;
  count: number;
  lastAt: string;
  blocked: boolean;
}

export interface PhoneEntry {
  phone: string;
  designs: number;
  firstAt: string;
  lastAt: string;
  blocked: boolean;
  blockedAt: string | null;
  /** Newest first. */
  ips: PhoneIpLink[];
  /** null = the day counts could not be loaded. */
  usage: DayUsage | null;
  /** Set = heavy. */
  heavy: HeavyReason | null;
}

/** A phone that designed from an IP. */
export interface IpPhoneLink {
  phone: string;
  count: number;
  lastAt: string;
  /** The phone is blocked. */
  blocked: boolean;
}

export interface IpEntry {
  ipKey: string;
  /** Every stored text of this IP, newest first, without empties or repeats (IPv6 included); may be empty. */
  ips: string[];
  blocked: boolean;
  blockedAt: string | null;
  /** Newest activity: lead rows and window usage rows; the block time when there is nothing else. '' = none. */
  lastAt: string;
  usage: DayUsage | null;
  heavy: HeavyReason | null;
  /** Newest first, then phone. */
  phones: IpPhoneLink[];
}

interface Ranked {
  blocked: boolean;
  usage: DayUsage | null;
  heavy: HeavyReason | null;
  lastAt: string;
}

/**
 * Heavy unblocked first, then heavy blocked, then the rest. Heavy ones: today's designs, then the window total, then
 * last activity (all descending); the rest: last activity descending. `tie` (the phone / ip key) makes it stable.
 */
function sortRanked<T extends Ranked>(list: T[], tie: (x: T) => string): T[] {
  const rank = (x: T) => (x.heavy === null ? 2 : x.blocked ? 1 : 0);
  return list.sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    if (rank(a) < 2) {
      const d = (b.usage?.today ?? 0) - (a.usage?.today ?? 0) || (b.usage?.windowTotal ?? 0) - (a.usage?.windowTotal ?? 0);
      if (d !== 0) return d;
    }
    const t = at(b.lastAt) - at(a.lastAt);
    if (t !== 0) return t;
    const ka = tie(a);
    const kb = tie(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

function perDayOf<K>(rows: { key: K; day: string; count: number }[]): Map<K, Map<string, number>> {
  const out = new Map<K, Map<string, number>>();
  for (const r of rows) {
    let days = out.get(r.key);
    if (!days) out.set(r.key, (days = new Map()));
    days.set(r.day, (days.get(r.day) ?? 0) + r.count);
  }
  return out;
}

/** The leads as phone cards: own day counts, heavy marks, sorted. Never throws on a failed load (`phoneDays: null`). */
export function buildPhoneEntries(inp: HeavyInputs): PhoneEntry[] {
  const threshold = heavyDailyThreshold(inp.perIpDailyLimit);
  const blockedKeys = new Set(inp.blocks.map((b) => b.ipKey));
  const perPhone = inp.phoneDays ? perDayOf(inp.phoneDays.map((r) => ({ key: r.phone, day: r.day, count: r.count }))) : null;
  const entries = inp.leads.map((l): PhoneEntry => {
    const usage = perPhone ? usageOf(perPhone.get(l.phone), inp.today) : null;
    return {
      phone: l.phone,
      designs: l.designs,
      firstAt: l.firstAt,
      lastAt: l.lastAt,
      blocked: l.blocked,
      blockedAt: l.blockedAt,
      ips: l.ips
        .filter((i) => i.ipKey !== '')
        .map((i) => ({ ipKey: i.ipKey, ip: i.ip, count: i.count, lastAt: i.lastAt, blocked: blockedKeys.has(i.ipKey) }))
        .sort((a, b) => at(b.lastAt) - at(a.lastAt) || (a.ipKey < b.ipKey ? -1 : 1)),
      usage,
      heavy: usage ? heavyReason(usage, threshold) : null,
    };
  });
  return sortRanked(entries, (e) => e.phone);
}

/**
 * The IPs as cards: the union of the IPs of the leads, the IPs with image usage in the window and the blocked IPs,
 * grouped by ipKey ('' is dropped), each with its phones. An IP with no phone is listed too.
 */
export function buildIpEntries(inp: HeavyInputs): IpEntry[] {
  const threshold = heavyDailyThreshold(inp.perIpDailyLimit);
  const inWindow = new Set(windowDays(inp.today));
  const blockOf = new Map(inp.blocks.map((b) => [b.ipKey, b]));
  const blockedPhones = new Set(inp.leads.filter((l) => l.blocked).map((l) => l.phone));

  interface Acc {
    texts: Map<string, string>;
    lastAt: string;
    phones: IpPhoneLink[];
  }
  const acc = new Map<string, Acc>();
  const get = (ipKey: string): Acc => {
    let a = acc.get(ipKey);
    if (!a) acc.set(ipKey, (a = { texts: new Map(), lastAt: '', phones: [] }));
    return a;
  };
  const seeText = (a: Acc, ip: string, lastAt: string) => {
    if (ip === '') return;
    const prev = a.texts.get(ip);
    a.texts.set(ip, prev === undefined ? lastAt : newer(prev, lastAt));
  };

  for (const l of inp.leads) {
    for (const i of l.ips) {
      if (i.ipKey === '') continue;
      const a = get(i.ipKey);
      seeText(a, i.ip, i.lastAt);
      a.lastAt = a.lastAt === '' ? i.lastAt : newer(a.lastAt, i.lastAt);
      a.phones.push({ phone: l.phone, count: i.count, lastAt: i.lastAt, blocked: blockedPhones.has(l.phone) });
    }
  }

  // A row a failed try gave back (count 0, the row stays) is not usage: it makes no card and moves no last activity.
  const usageRows = (inp.usageRows ?? []).filter((r) => r.kind === 'image' && r.ipKey !== '' && r.count > 0 && inWindow.has(r.day));
  for (const r of usageRows) {
    const a = get(r.ipKey);
    seeText(a, r.ip, r.lastAt);
    if (r.lastAt !== '') a.lastAt = a.lastAt === '' ? r.lastAt : newer(a.lastAt, r.lastAt);
  }
  for (const b of inp.blocks) {
    if (b.ipKey === '') continue;
    seeText(get(b.ipKey), b.ip, b.createdAt);
  }

  const perIp = inp.usageRows ? perDayOf(usageRows.map((r) => ({ key: r.ipKey, day: r.day, count: r.count }))) : null;
  const entries = [...acc].map(([ipKey, a]): IpEntry => {
    const block = blockOf.get(ipKey);
    const usage = perIp ? usageOf(perIp.get(ipKey), inp.today) : null;
    return {
      ipKey,
      ips: [...a.texts].sort((x, y) => at(y[1]) - at(x[1]) || (x[0] < y[0] ? -1 : 1)).map(([ip]) => ip),
      blocked: block !== undefined,
      blockedAt: block ? block.createdAt : null,
      lastAt: a.lastAt !== '' ? a.lastAt : (block?.createdAt ?? ''),
      usage,
      heavy: usage ? heavyReason(usage, threshold) : null,
      phones: a.phones.sort((x, y) => at(y.lastAt) - at(x.lastAt) || (x.phone < y.phone ? -1 : 1)),
    };
  });
  return sortRanked(entries, (e) => e.ipKey);
}
