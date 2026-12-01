import Link from 'next/link';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import { Ltr } from '@/components/Ltr';
import { fillLtr } from '@/components/fill-ltr';
import { InfoStrip, Panel, btn, field, segment, segmentTrack } from '@/components/admin/kit';
import { admin, common } from '@/content/ar';
import { phonesList as L } from '@/content/ar/phones-list';
import { count } from '@/lib/plural';
import { cn } from '@/lib/utils';
import { HEAVY_MIN_ACTIVE_DAYS, HEAVY_WINDOW_DAYS } from '../heavy';
import { PHONES_PATH, phonesHref, phonesQuery, type PhonesEcho } from '../phones-params';

const f = admin.designs.filters;

// Plain HTML controls (no shadcn parts, no client JS): the kit's field look plus a border and the ink focus outline.
const FOCUS = 'focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink';
const CONTROL = cn(field.input, 'w-full min-w-0 border text-ink', FOCUS);
// The search box is dir=ltr so a typed phone or IP keeps its order; its Arabic placeholder is drawn right-to-left.
const PLACEHOLDER_RTL = 'placeholder-shown:[direction:rtl]';
// Chromium's calendar button inside a date input is its own Tab stop: give it the same ink outline.
const PICKER_FOCUS =
  '[&::-webkit-calendar-picker-indicator]:focus-visible:outline-solid [&::-webkit-calendar-picker-indicator]:focus-visible:outline-[3px] [&::-webkit-calendar-picker-indicator]:focus-visible:outline-ink';

/** A chip: the current one is ink, the others a white capsule with a hairline. 44px tall. */
function chip(selected: boolean): string {
  return cn(
    'inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-pill px-4 text-[15px] transition-colors motion-reduce:transition-none',
    FOCUS,
    selected ? 'bg-ink font-semibold text-white' : 'bg-white font-medium text-ink-soft ring-1 ring-line hover:bg-ground',
  );
}

export interface PhonesChipCounts {
  all: number;
  heavy: number;
  blocked: number;
}

/**
 * View links, chips, search and the «فلاتر» box of the phones page. A plain GET form (no client JS): the view links and
 * the chips are links that keep every other value and drop `page`; the form carries the exact IP / phone filter in
 * hidden inputs. Keyed by the query: a link changes it without reloading the page, and React does not re-apply a
 * changed defaultValue to a control that is already mounted; `autoComplete` off so Back never puts old values over it.
 */
export function PhonesFilterBar({
  echo,
  counts,
  usageKnown,
  detailCount,
  threshold,
  exact,
}: {
  echo: PhonesEcho;
  counts: PhonesChipCounts;
  /** False = the day counts of this view could not be loaded: no usage filter, no heavy chip. */
  usageKnown: boolean;
  detailCount: number;
  /** Designs in one day that make a user heavy (the rule's number, said under the chips). */
  threshold: number;
  /** The label of an exact IP / phone filter that is set (from a card's link), with the key it came from. */
  exact: { ip?: string; phone?: string };
}) {
  const isIp = echo.view === 'ip';
  const chips: Array<{ key: 'all' | 'heavy' | 'blocked'; label: string; n: number; selected: boolean; href: string }> = [
    {
      key: 'all',
      label: L.chips.all,
      n: counts.all,
      selected: echo.state === '' && echo.usage === '',
      href: phonesHref(echo, { set: { state: '', usage: '' } }),
    },
    ...(usageKnown
      ? [
          {
            key: 'heavy' as const,
            label: L.chips.heavy,
            n: counts.heavy,
            selected: echo.usage === 'heavy' && echo.state === '',
            href: phonesHref(echo, { set: { state: '', usage: 'heavy' } }),
          },
        ]
      : []),
    {
      key: 'blocked',
      label: L.chips.blocked,
      n: counts.blocked,
      selected: echo.state === 'blocked' && echo.usage === '',
      href: phonesHref(echo, { set: { state: 'blocked', usage: '' } }),
    },
  ];

  return (
    <Panel bodyClassName="flex flex-col gap-3 !p-3 sm:!p-4">
      <nav aria-label={L.viewsLabel}>
        <div className={segmentTrack}>
          {(['phone', 'ip'] as const).map((v) => (
            <Link
              key={v}
              href={phonesHref(echo, { set: { view: v } })}
              prefetch={false}
              aria-current={echo.view === v ? 'true' : undefined}
              className={segment(echo.view === v)}
            >
              {L.views[v]}
            </Link>
          ))}
        </div>
      </nav>

      <nav aria-label={L.chipsLabel}>
        {/* The chips wrap (two rows on a phone), so the current one is always on screen and no focus ring is clipped. */}
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <Link key={c.key} href={c.href} prefetch={false} aria-current={c.selected ? 'true' : undefined} className={chip(c.selected)}>
              {c.label}
              <Ltr className={c.selected ? 'text-white' : 'text-ink-muted'}>{c.n}</Ltr>
            </Link>
          ))}
        </div>
      </nav>

      {usageKnown ? (
        <p className="text-[14px] leading-normal text-ink-muted">
          {fillLtr(L.heavyRule, {
            n: threshold,
            unit: <>{count(threshold, common.plural.design)}</>,
            days: HEAVY_MIN_ACTIVE_DAYS,
            dayUnit: <>{count(HEAVY_MIN_ACTIVE_DAYS, L.dayPlural)}</>,
            w: HEAVY_WINDOW_DAYS,
            windowUnit: <>{count(HEAVY_WINDOW_DAYS, L.dayPlural)}</>,
          })}
        </p>
      ) : null}

      <form
        key={phonesQuery(echo)}
        method="get"
        action={PHONES_PATH}
        autoComplete="off"
        role="search"
        aria-label={L.label}
        className="flex flex-col gap-3"
      >
        {isIp ? <input type="hidden" name="view" value="ip" /> : null}
        {echo.ip ? <input type="hidden" name="ip" value={echo.ip} /> : null}
        {echo.phone ? <input type="hidden" name="phone" value={echo.phone} /> : null}

        <div className="flex items-center gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{L.search}</span>
            <input
              type="search"
              name="q"
              dir="ltr"
              defaultValue={echo.q}
              maxLength={45}
              placeholder={L.searchPlaceholder}
              enterKeyHint="search"
              className={cn(CONTROL, PLACEHOLDER_RTL)}
            />
          </label>
          <button type="submit" className={cn(btn.ink, 'shrink-0')}>
            <Search aria-hidden className="size-5" />
            {f.submit}
          </button>
        </div>
        <p className="text-[14px] leading-normal text-ink-muted">{L.searchHint}</p>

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

          <div className="grid grid-cols-1 gap-4 pt-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className={field.label}>{L.state.label}</span>
              <select name="state" defaultValue={echo.state} className={CONTROL}>
                <option value="">{L.any}</option>
                <option value="active">{L.state.active}</option>
                <option value="blocked">{L.state.blocked}</option>
              </select>
            </label>

            {usageKnown ? (
              <label className="flex flex-col gap-1.5">
                <span className={field.label}>{L.usage.label}</span>
                <select name="usage" defaultValue={echo.usage} className={CONTROL}>
                  <option value="">{L.any}</option>
                  <option value="heavy">{L.usage.heavy}</option>
                  <option value="today">{L.usage.today}</option>
                </select>
              </label>
            ) : null}

            <label className="flex flex-col gap-1.5">
              <span className={field.label}>{L.links.label}</span>
              <select name="links" defaultValue={echo.links} className={CONTROL}>
                <option value="">{L.any}</option>
                {isIp ? (
                  <>
                    <option value="multi">{L.links.ipMulti}</option>
                    <option value="none">{L.links.ipNone}</option>
                  </>
                ) : (
                  <option value="multi">{L.links.phoneMulti}</option>
                )}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:col-span-3">
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className={field.label}>
                  {L.dates}: {f.from}
                </span>
                <input type="date" name="from" defaultValue={echo.from} dir="ltr" className={cn(CONTROL, 'px-2', PICKER_FOCUS)} />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className={field.label}>
                  {L.dates}: {f.to}
                </span>
                <input type="date" name="to" defaultValue={echo.to} dir="ltr" className={cn(CONTROL, 'px-2', PICKER_FOCUS)} />
              </label>
            </div>
          </div>
        </details>
      </form>

      {exact.ip || exact.phone ? (
        <div className="flex flex-col gap-2">
          {exact.ip ? (
            <InfoStrip className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-ground ring-0">
              <span>{L.exactIp}:</span>
              <Ltr className="break-all font-bold text-ink">{exact.ip}</Ltr>
              <Link href={phonesHref(echo, { set: { ip: '' } })} prefetch={false} className={cn(btn.outline, 'sm:ms-auto')}>
                {L.exactRemove}
              </Link>
            </InfoStrip>
          ) : null}
          {exact.phone ? (
            <InfoStrip className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-ground ring-0">
              <span>{L.exactPhone}:</span>
              <Ltr className="font-bold text-ink">{exact.phone}</Ltr>
              <Link href={phonesHref(echo, { set: { phone: '' } })} prefetch={false} className={cn(btn.outline, 'sm:ms-auto')}>
                {L.exactRemove}
              </Link>
            </InfoStrip>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
