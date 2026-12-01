import type { ReactElement, ReactNode } from 'react';
import { Flame } from 'lucide-react';
import { Ltr } from '@/components/Ltr';
import { fillLtr } from '@/components/fill-ltr';
import { Pill } from '@/components/admin/kit';
import { cardCls } from '@/components/curves';
import { admin, common } from '@/content/ar';
import { phonesList as L } from '@/content/ar/phones-list';
import { count } from '@/lib/plural';
import { cn } from '@/lib/utils';
import { HEAVY_WINDOW_DAYS, type DayUsage, type HeavyReason } from '../heavy';

const p = admin.designs.phones;

/** The capsule of a card header (the same box as the kit's Pill, which is for the white ground). */
const PILL = 'inline-flex items-center gap-1.5 rounded-pill px-3 py-1 text-sm font-semibold';

/**
 * One phone or IP card. A HEAVY card is the one red exception of the design system (docs/DESIGN_SYSTEM.md rule 4):
 * a solid `bg-brand` surface with PURE white text (5.32:1; never a tint or `ink-muted` on the red), and everything
 * the owner reads in detail or presses sits on a white inner panel (`data-inner`), so every pair stays AA. The
 * red is never the only signal: the header carries the labelled pill «استخدام عالي» and the reason in words.
 */
export function CardShell({ heavy, head, children }: { heavy: boolean; head: ReactNode; children: ReactNode }) {
  return (
    <article data-heavy={heavy ? 'true' : undefined} className={cn(cardCls('white', 'sm'), 'flex min-w-0 flex-col gap-4', heavy && 'bg-brand text-white')}>
      <div className="flex min-w-0 flex-col gap-3">{head}</div>
      <div data-inner className={cn('flex min-w-0 flex-col gap-4', heavy && 'rounded-xl bg-white p-3 text-ink sm:p-4')}>
        {children}
      </div>
    </article>
  );
}

/** The labelled pill of a heavy card: white on the red, brand-ink text (6.51:1). */
export function HeavyPill() {
  return (
    <span className={cn(PILL, 'bg-white text-brand-ink')}>
      <Flame aria-hidden className="size-4 shrink-0" />
      {L.heavyBadge}
    </span>
  );
}

/** Blocked / active pill: a kit pill on a white card, a white capsule on the red one. */
export function StatePill({ blocked, heavy }: { blocked: boolean; heavy: boolean }) {
  const label = blocked ? p.blockedBadge : p.activeBadge;
  if (heavy) return <span className={cn(PILL, 'bg-white text-ink')}>{label}</span>;
  return blocked ? <Pill tone="warn">{label}</Pill> : <Pill>{label}</Pill>;
}

const dayUnit = (n: number): ReactElement => <>{count(n, L.dayPlural)}</>;

/** The reason a card is red, in words: «اليوم 5 تصاميم», «صمّم 4 أيام من آخر 7 أيام». */
export function reasonText(r: HeavyReason): ReactNode {
  if (r.kind === 'days') {
    return fillLtr(L.reason.days, { n: r.count, unit: dayUnit(r.count), w: HEAVY_WINDOW_DAYS, wunit: dayUnit(HEAVY_WINDOW_DAYS) });
  }
  return fillLtr(L.reason[r.kind], { n: r.count, unit: <>{count(r.count, common.plural.design)}</> });
}

/** The line under the pill of a heavy card (pure white on the red). */
export function Reason({ reason }: { reason: HeavyReason }) {
  return <p className="text-[16px] font-semibold leading-normal text-white">{reasonText(reason)}</p>;
}

/** Number tiles: today / the last days / (phones) all designs. A usage that could not be counted says so, once. */
export function StatTiles({ usage, all }: { usage: DayUsage | null; all?: number }) {
  const tiles: { label: ReactNode; value: number }[] = [];
  if (usage) {
    tiles.push({ label: L.stats.today, value: usage.today });
    tiles.push({ label: fillLtr(L.stats.window, { w: HEAVY_WINDOW_DAYS, unit: dayUnit(HEAVY_WINDOW_DAYS) }), value: usage.windowTotal });
  }
  if (all !== undefined) tiles.push({ label: L.stats.all, value: all });
  return (
    <div className="flex flex-col gap-2">
      {tiles.length > 0 ? (
        <dl className={cn('grid gap-2', tiles.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
          {tiles.map((t, i) => (
            <div key={i} className="min-w-0 rounded-lg bg-ground px-2 py-2 text-center">
              <dt className="text-[14px] leading-tight text-ink-muted">{t.label}</dt>
              <dd className="text-[20px] font-bold text-ink">
                <Ltr>{t.value}</Ltr>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {usage ? null : <p className="text-[14px] leading-normal text-ink-muted">{L.statsUnknown}</p>}
    </div>
  );
}
