/**
 * Query-string filters of the admin orders list (/admin) and the links that keep them.
 * Pure (no I/O): the page feeds it `searchParams`. Nothing in the URL is trusted: every value is validated and
 * anything else is dropped, never thrown. Day filters reuse the designs gallery's shop-day helpers.
 */
import { governorates } from '@/content/ar/governorates';
import { MATERIALS, ORDER_STATUSES } from '@/lib/types';
import type { Material, OrderListFilter, OrderStatus } from '@/lib/types';
import { shopDayEndIso, shopDayStartIso } from '../designs/filters';
import { pageFromParam } from '../designs/summary';

/** Longest search text kept (the rest is cut off); the storage layer caps it at the same length. */
export const MAX_ORDER_QUERY_LENGTH = 100;

export interface OrderFilterEcho {
  q: string;
  status: '' | OrderStatus;
  /** `YYYY-MM-DD` (a shop day) or ''. */
  from: string;
  to: string;
  material: '' | Material;
  /** One of the site's governorate names, or ''. */
  gov: string;
  tg: '' | 'sent' | 'unsent';
}

export interface OrderFilters {
  /** The validated values, ready to put back in the form and in links. */
  echo: OrderFilterEcho;
  /** What `listOrdersPage` understands. */
  filter: OrderListFilter;
  page: number;
  /** True when a search, a status or any filter is set. */
  active: boolean;
  /** How many of the filters inside the «فلاتر» box are set (the date range counts once). */
  detailCount: number;
}

type Raw = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Parses `/admin?...`. Bad values are dropped, never thrown. */
export function parseOrderFilters(sp: Raw): OrderFilters {
  const qRaw = (first(sp.q) ?? '').replace(/\s+/g, ' ').trim();
  const q = qRaw.length > MAX_ORDER_QUERY_LENGTH ? qRaw.slice(0, MAX_ORDER_QUERY_LENGTH).trim() : qRaw;

  const statusRaw = first(sp.status);
  const status: '' | OrderStatus = ORDER_STATUSES.find((s) => s === statusRaw) ?? '';

  const materialRaw = first(sp.material);
  const material: '' | Material = MATERIALS.find((m) => m === materialRaw) ?? '';

  const govRaw = first(sp.gov);
  const gov = governorates.find((g) => g === govRaw) ?? '';

  const tgRaw = first(sp.tg);
  const tg: '' | 'sent' | 'unsent' = tgRaw === 'sent' || tgRaw === 'unsent' ? tgRaw : '';

  // Both ends must be real days. A range written backwards is swapped as DAYS: swapping the instants afterwards
  // would be off by one, because `until` is the start of the day AFTER the last day.
  const fromRaw = first(sp.from) ?? '';
  const toRaw = first(sp.to) ?? '';
  let from = shopDayStartIso(fromRaw) ? fromRaw : '';
  let to = shopDayEndIso(toRaw) ? toRaw : '';
  if (from && to && from > to) [from, to] = [to, from];
  const since = from ? shopDayStartIso(from) : null;
  const until = to ? shopDayEndIso(to) : null;

  const filter: OrderListFilter = {};
  if (q) filter.search = q;
  if (status) filter.status = status;
  if (since) filter.since = since;
  if (until) filter.until = until;
  if (material) filter.material = material;
  if (gov) filter.governorate = gov;
  if (tg) filter.telegram = tg;

  return {
    echo: { q, status, from, to, material, gov, tg },
    filter,
    page: pageFromParam(first(sp.page)),
    active: Object.keys(filter).length > 0,
    detailCount: (from || to ? 1 : 0) + (material ? 1 : 0) + (gov ? 1 : 0) + (tg ? 1 : 0),
  };
}

/**
 * The query string (no leading `?`) that reproduces `f`. `page` is written only above 1; a `status` override
 * (a chip) replaces the status AND drops the page, because a new status starts the list again.
 */
export function ordersQuery(f: OrderFilterEcho, opts: { page?: number; status?: '' | OrderStatus } = {}): string {
  const p = new URLSearchParams();
  const status = opts.status === undefined ? f.status : opts.status;
  if (f.q) p.set('q', f.q);
  if (status) p.set('status', status);
  if (f.from) p.set('from', f.from);
  if (f.to) p.set('to', f.to);
  if (f.material) p.set('material', f.material);
  if (f.gov) p.set('gov', f.gov);
  if (f.tg) p.set('tg', f.tg);
  const page = opts.status === undefined ? (opts.page ?? 1) : 1;
  if (page > 1) p.set('page', String(page));
  return p.toString();
}

/**
 * The list query (no leading `?`) that the order page was reached from, carried in its `back` parameter. Rebuilt
 * through {@link parseOrderFilters} and {@link ordersQuery}, never used as typed: only known, validated values
 * survive, so a hostile `back` can neither open a redirect nor inject a parameter. '' = no list state (plain /admin).
 */
export function backQuery(back: string | string[] | undefined): string {
  const raw = first(back);
  if (!raw || raw.length > 2000) return '';
  const f = parseOrderFilters(Object.fromEntries(new URLSearchParams(raw)));
  return ordersQuery(f.echo, { page: f.page });
}

/** `/admin` plus the query of {@link ordersQuery}. */
export function ordersHref(f: OrderFilterEcho, opts: { page?: number; status?: '' | OrderStatus } = {}): string {
  const q = ordersQuery(f, opts);
  return q ? `/admin?${q}` : '/admin';
}
