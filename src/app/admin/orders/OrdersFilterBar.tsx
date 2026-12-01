import Link from 'next/link';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import { Ltr } from '@/components/Ltr';
import { Panel, btn, field } from '@/components/admin/kit';
import { admin, common, order } from '@/content/ar';
import { governorates } from '@/content/ar/governorates';
import { ordersList } from '@/content/ar/orders-list';
import { MATERIALS, ORDER_STATUSES } from '@/lib/types';
import type { OrderStatus } from '@/lib/types';
import { cn } from '@/lib/utils';
import { ordersHref, ordersQuery, type OrderFilterEcho } from './filters';

const f = admin.designs.filters;
const L = ordersList;

// Plain HTML controls (no shadcn parts, no client JS): the kit's field look plus a border and the ink focus outline.
const FOCUS = 'focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink';
const CONTROL = cn(field.input, 'w-full min-w-0 border text-ink', FOCUS);
// Chromium's calendar button inside a date input is its own Tab stop: give it the same ink outline.
const PICKER_FOCUS =
  '[&::-webkit-calendar-picker-indicator]:focus-visible:outline-solid [&::-webkit-calendar-picker-indicator]:focus-visible:outline-[3px] [&::-webkit-calendar-picker-indicator]:focus-visible:outline-ink';

/** A status chip: the current one is ink, the others a white capsule with a hairline. 44px tall. */
function chip(selected: boolean): string {
  return cn(
    'inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-pill px-4 text-[15px] transition-colors motion-reduce:transition-none',
    FOCUS,
    selected ? 'bg-ink font-semibold text-white' : 'bg-white font-medium text-ink-soft ring-1 ring-line hover:bg-ground',
  );
}

/** How many orders each status chip would show under the OTHER active filters; null = the count failed (hidden). */
export type StatusCounts = Record<'all' | OrderStatus, number | null>;

/**
 * Search, status chips and the «فلاتر» box of the orders list. A plain GET form (no client JS): the chips are
 * links that keep every other filter and drop `page`; the search form carries the chip in a hidden `status` input
 * and holds every filter control, so a search keeps them. The filters sit in a native `<details>`, open when one
 * of them is active, so a phone sees a search row, the chips and one line.
 */
export function OrdersFilterBar({
  values,
  counts,
  detailCount,
}: {
  values: OrderFilterEcho;
  counts: StatusCounts;
  detailCount: number;
}) {
  const chips: Array<{ key: '' | OrderStatus; label: string; n: number | null }> = [
    { key: '', label: f.statusAll, n: counts.all },
    ...ORDER_STATUSES.map((s) => ({ key: s, label: order.status[s], n: counts[s] })),
  ];

  return (
    <Panel bodyClassName="flex flex-col gap-3 !p-3 sm:!p-4">
      <nav aria-label={L.statusNav}>
        {/* The chips wrap (two rows on a phone), so the current one is always on screen and no focus ring is clipped. */}
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => {
            const selected = values.status === c.key;
            return (
              <Link
                key={c.key || 'all'}
                href={ordersHref(values, { status: c.key })}
                prefetch={false}
                aria-current={selected ? 'true' : undefined}
                className={chip(selected)}
              >
                {c.label}
                {c.n === null ? null : <Ltr className={selected ? 'text-white/80' : 'text-ink-muted'}>{c.n}</Ltr>}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Keyed by the filters: a link (clear, a chip) changes the query without reloading the page, and React does not re-apply a changed defaultValue to a control that is already mounted. autoComplete off: a submit is a document navigation, and on Back the browser would otherwise put the submitted values over this page's defaultValue (a filter then hides in the closed box and rides along with the next search). */}
      <form
        key={ordersQuery(values)}
        method="get"
        action="/admin"
        autoComplete="off"
        role="search"
        aria-label={L.label}
        className="flex flex-col gap-3"
      >
        {values.status ? <input type="hidden" name="status" value={values.status} /> : null}

        <div className="flex items-center gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{L.search}</span>
            <input
              type="search"
              name="q"
              defaultValue={values.q}
              maxLength={100}
              placeholder={L.searchPlaceholder}
              enterKeyHint="search"
              className={CONTROL}
            />
          </label>
          <button type="submit" className={cn(btn.ink, 'shrink-0')}>
            <Search aria-hidden className="size-5" />
            {f.submit}
          </button>
        </div>

        <details open={detailCount > 0} className="group">
          <summary
            className={cn(
              'flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-pill pe-2 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden',
              FOCUS,
            )}
          >
            <SlidersHorizontal aria-hidden className="size-5 shrink-0" />
            {L.filters}
            {detailCount > 0 ? (
              <span className="inline-flex min-w-6 items-center justify-center rounded-pill bg-ink px-2 text-[14px] font-bold leading-6 text-white">
                <Ltr>{detailCount}</Ltr>
              </span>
            ) : null}
            <ChevronDown aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>

          <div className="grid grid-cols-1 gap-4 pt-3 sm:grid-cols-3 lg:grid-cols-5">
            <label className="flex flex-col gap-1.5">
              <span className={field.label}>{L.material}</span>
              <select name="material" defaultValue={values.material} className={CONTROL}>
                <option value="">{L.any}</option>
                {MATERIALS.map((m) => (
                  <option key={m} value={m}>
                    {common.materials[m]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className={field.label}>{L.governorate}</span>
              <select name="gov" defaultValue={values.gov} className={CONTROL}>
                <option value="">{L.any}</option>
                {governorates.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className={field.label}>{L.telegram}</span>
              <select name="tg" defaultValue={values.tg} className={CONTROL}>
                <option value="">{L.any}</option>
                <option value="sent">{L.telegramSent}</option>
                <option value="unsent">{L.telegramUnsent}</option>
              </select>
            </label>

            <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:col-span-3 lg:col-span-2">
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className={field.label}>{f.from}</span>
                <input type="date" name="from" defaultValue={values.from} dir="ltr" className={cn(CONTROL, 'px-2', PICKER_FOCUS)} />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className={field.label}>{f.to}</span>
                <input type="date" name="to" defaultValue={values.to} dir="ltr" className={cn(CONTROL, 'px-2', PICKER_FOCUS)} />
              </label>
            </div>
          </div>
        </details>
      </form>
    </Panel>
  );
}
