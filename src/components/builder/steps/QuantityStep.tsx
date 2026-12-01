'use client';

import type { ReactNode } from 'react';
import { Check, MessageCircle, Minus, Plus } from 'lucide-react';
import { builder, common } from '@/content/ar';
import { Ltr } from '@/components/Ltr';
import { Card, Chip, PriceTag, btnCls, cardCls, chipCls, choiceCls, fieldCls, typeCls } from '@/components/curves';
import { Money } from '@/components/Money';
import { fillLtr } from '@/components/fill-ltr';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { whatsappUrl } from '@/lib/parse/phone';
import { PRICE_ROUND_IQD, maxStickers, minStickers, totalBeforeDiscountIqd } from '@/lib/pricing';
import { count, formatCount } from '@/lib/plural';
import { cn } from '@/lib/utils';
import { activeTier, nextTierNudgeStickers, quickPickStickers, sortedTiers } from '../logic';
import { CountLabel } from '../labels';
import type { BuilderApi } from '../useBuilder';

function MaterialPicker({ b }: { b: BuilderApi }) {
  const { pricesPublished } = b.settings;
  return (
    <fieldset>
      <legend className={cn(fieldCls.label, 'mb-2')}>{builder.quantity.materialLabel}</legend>
      <div className="grid grid-cols-2 gap-4">
        {b.materials.map((m) => {
          const selected = b.material === m;
          const base = b.settings.pricing.materials[m].pricePerSheetIqd;
          return (
            <label key={m} className="relative block cursor-pointer">
              <input
                type="radio"
                name="material"
                value={m}
                checked={selected}
                onChange={() => b.setMaterial(m)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  choiceCls(selected),
                  'flex min-h-24 flex-col justify-between gap-2 text-start peer-focus-visible:outline-solid peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink',
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-lg font-bold text-ink">{common.materials[m]}</span>
                  <span
                    aria-hidden
                    className={cn('flex size-6 items-center justify-center rounded-[50%]', selected ? 'bg-ink text-white' : 'border border-input')}
                  >
                    {selected && <Check className="size-4" />}
                  </span>
                </span>
                <span className="text-sm text-ink-muted">
                  {pricesPublished ? (
                    <>
                      <Money amount={base} /> {builder.quantity.perSheetSuffix}
                    </>
                  ) : (
                    builder.quantity.priceUnset
                  )}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function StickersInput({ b }: { b: BuilderApi }) {
  const { pricing } = b.settings;
  const cps = b.countPerSheet ?? 0;
  const minS = minStickers(cps, pricing);
  const maxS = maxStickers(cps, pricing);
  const picks = quickPickStickers(pricing, cps);
  const pickTiers = sortedTiers(pricing.tiers);
  const atMin = b.stickers !== null && b.stickers <= minS;
  const atMax = b.stickers !== null && b.stickers >= maxS;

  const error = b.quantityError
    ? fillLtr(builder.quantity.errors[b.quantityError], { min: <CountLabel n={minS} />, max: <CountLabel n={maxS} /> })
    : null;

  const stepBtn = cn(btnCls('outline'), 'size-11 shrink-0 rounded-[50%] p-0');

  return (
    <div className="space-y-4">
      <Label htmlFor="stickers-input" className={fieldCls.label}>{builder.quantity.stickersLabel}</Label>
      <div className="flex items-center gap-2">
        <button type="button" className={stepBtn} aria-label={builder.quantity.decrease} disabled={atMin} onClick={() => b.stepSheet(-1)}>
          <Minus className="size-5" aria-hidden />
        </button>
        <Input
          id="stickers-input"
          type="text"
          inputMode="numeric"
          dir="ltr"
          autoComplete="off"
          value={b.stickersText}
          onChange={(e) => b.setStickersText(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'stickers-error' : 'stickers-hint'}
          className={cn(fieldCls.input, 'flex-1 text-center text-lg font-bold md:text-lg')}
        />
        <button type="button" className={stepBtn} aria-label={builder.quantity.increase} disabled={atMax} onClick={() => b.stepSheet(1)}>
          <Plus className="size-5" aria-hidden />
        </button>
      </div>

      {picks.length > 0 && (
        <div role="group" aria-label={builder.quantity.quickPicks} className="flex flex-wrap gap-2">
          {picks.map((n) => {
            const percent = activeTier(n / cps, pickTiers)?.percent ?? 0;
            return (
              <button
                key={n}
                type="button"
                onClick={() => b.setStickers(n)}
                aria-pressed={b.stickers === n}
                className={cn(btnCls(b.stickers === n ? 'ink' : 'outline'), b.stickers === n && 'border border-transparent', 'h-auto min-h-11 min-w-14 flex-col gap-0.5 px-4 py-1 text-sm font-bold')}
              >
                <Ltr>{formatCount(n)}</Ltr>
                {percent > 0 && (
                  <span className="text-xs font-medium leading-4">
                    {builder.quantity.discountWord} <Ltr>{percent}%</Ltr>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {error ? (
        <p id="stickers-error" role="alert" className={cn(fieldCls.error, 'font-medium')}>
          {error}
        </p>
      ) : (
        <p id="stickers-hint" className={fieldCls.hint}>
          {builder.quantity.minHint} <CountLabel n={minS} /> (<Ltr>{pricing.minSheets}</Ltr> {count(pricing.minSheets, common.plural.sheet)})
        </p>
      )}
    </div>
  );
}

function DiscountLadder({ b }: { b: BuilderApi }) {
  const tiers = sortedTiers(b.settings.pricing.tiers).filter((t) => t.percent > 0);
  if (tiers.length === 0) return null;
  const reached = activeTier(b.sheets, tiers);
  const cps = b.countPerSheet ?? 0;
  const nudge = nextTierNudgeStickers(b.stickers, b.sheets, cps, tiers);
  const currentSheets = b.sheets ?? 0;
  const maxS = maxStickers(cps, b.settings.pricing);
  return (
    <Card tone="muted" size="sm" className="space-y-4 p-4 md:p-4">
      <p className="text-base font-bold text-ink">{builder.quantity.discountTitle}</p>
      <ul className={cn('grid gap-2', tiers.length <= 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4')}>
        {tiers.map((t) => {
          const on = reached?.minSheets === t.minSheets;
          const passed = !on && b.sheets !== null && currentSheets >= t.minSheets;
          return (
            <li
              key={t.minSheets}
              aria-current={on ? 'true' : undefined}
              className={cn(
                'relative flex flex-col items-center gap-0.5 rounded-xl px-2 pb-3 pt-7 text-center transition-colors',
                on ? 'bg-white text-ink shadow-card ring-2 ring-ink' : passed ? 'bg-white text-ink ring-1 ring-line' : 'text-ink-muted ring-1 ring-line',
              )}
            >
              {on && (
                <span aria-hidden className="absolute end-2 top-2 flex size-5 items-center justify-center rounded-[50%] bg-ink text-white">
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
              )}
              <span className="text-2xl font-bold leading-none">
                <Ltr>{t.percent}%</Ltr>
              </span>
              <span className="text-xs font-medium">{builder.quantity.discountWord}</span>
              <span className="mt-1 text-xs font-bold">
                <Ltr>{formatCount(t.minSheets * cps)}+</Ltr> {count(t.minSheets * cps, common.plural.sticker)}
              </span>
              <span className="text-xs">
                (<Ltr>{t.minSheets}</Ltr> {count(t.minSheets, common.plural.sheet)})
              </span>
            </li>
          );
        })}
      </ul>
      {nudge && b.stickers !== null && b.stickers + nudge.add <= maxS && (
        <button
          type="button"
          onClick={() => b.setStickers(b.stickers! + nudge.add)}
          className={cn(btnCls('outline'), 'h-auto min-h-11 w-full whitespace-normal py-2 text-sm')}
        >
          <Plus className="size-4 shrink-0" aria-hidden />
          <span>
            {builder.quantity.nudgeAdd} <Ltr>{formatCount(nudge.add)}</Ltr> {count(nudge.add, common.plural.sticker)} {builder.quantity.nudgeGet} <Ltr>{nudge.percent}%</Ltr>
          </span>
        </button>
      )}
    </Card>
  );
}

function ResultBlock({ b }: { b: BuilderApi }) {
  const cps = b.countPerSheet ?? 0;
  const sheets = b.sheets;
  const received = sheets !== null ? sheets * cps : null;
  const discount = sheets !== null ? (b.price?.discountPercent ?? 0) : 0;
  const partial = b.stickers !== null && received !== null && b.stickers !== received;
  const dash = <span className="text-ink-muted">—</span>;
  return (
    <section id="qty-result" aria-live="polite" className="space-y-2">
      {discount > 0 && (
        <div className="flex justify-center">
          <Chip tone="lime">
            {builder.quantity.discountWord} <Ltr>{discount}%</Ltr>
          </Chip>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <div className={cn(cardCls('muted', 'sm'), 'flex flex-col items-center gap-1 px-2 py-4 text-center md:px-2 md:py-4')}>
          <span className="text-sm text-ink-muted">{builder.quantity.receive}</span>
          <span className={cn(typeCls.stat, 'tabular-nums')}>
            {received !== null ? <Ltr>{formatCount(received)}</Ltr> : dash}
          </span>
          <span className="min-h-5 text-sm font-medium">{received !== null ? count(received, common.plural.sticker) : null}</span>
        </div>
        <div className={cn(cardCls('muted', 'sm'), 'flex flex-col items-center gap-1 px-2 py-4 text-center md:px-2 md:py-4')}>
          <span className="text-sm text-ink-muted">{builder.summary.sheets}</span>
          <span className={cn(typeCls.stat, 'tabular-nums')}>
            {sheets !== null ? <Ltr>{sheets}</Ltr> : dash}
          </span>
          <span className="min-h-5 text-sm font-medium">{sheets !== null ? count(sheets, common.plural.sheet) : null}</span>
        </div>
      </div>
      {b.countPerSheet !== null && (
        <p className="text-center text-sm text-ink-muted">
          <CountLabel n={cps} /> {builder.summary.perSheet}
        </p>
      )}
      {partial && (
        <p className="text-center text-xs text-ink-muted">
          {builder.summary.requestedStickers} <CountLabel n={b.stickers!} />
        </p>
      )}
      {b.multiActive && (
        <div className="space-y-0.5 text-center text-sm">
          {b.perDesignCount !== null && (
            <p className="font-medium">
              {builder.multi.perDesignLine} <CountLabel n={b.perDesignCount} />
            </p>
          )}
          <p className="text-xs text-ink-muted">{builder.multi.equalSplit}</p>
        </div>
      )}
    </section>
  );
}

function PriceRow({ label, children, strong }: { label: ReactNode; children: ReactNode; strong?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4 py-2', strong ? 'text-lg font-bold text-ink' : 'text-sm text-ink')}>
      <dt className={strong ? undefined : 'text-ink-muted'}>{label}</dt>
      <dd className={strong ? 'shrink-0 text-end' : 'text-end'}>{children}</dd>
    </div>
  );
}

/** The total: bold ink, never red. */
function TotalAmount({ amount }: { amount: number }) {
  return (
    <PriceTag className="items-end whitespace-nowrap">
      <Money amount={amount} />
    </PriceTag>
  );
}

function PriceBox({ b }: { b: BuilderApi }) {
  const p = b.price;
  if (!p) return null;
  const beforeDiscount = totalBeforeDiscountIqd(p);
  return (
    <Card as="section" tone="muted" size="sm" aria-live="polite" className="space-y-2">
      <dl className="divide-y divide-line">
        <PriceRow label={builder.quantity.unitPrice}>
          {p.unitPriceIqd !== null ? (
            <span className="flex flex-wrap items-baseline justify-end gap-x-2">
              {p.discountPercent > 0 && p.unitBaseIqd !== null && (
                <span className="text-ink-muted line-through">
                  <span className="sr-only">{builder.quantity.beforeDiscountSr} </span>
                  <Money amount={p.unitBaseIqd} />
                </span>
              )}
              <span className="font-bold"><Money amount={p.unitPriceIqd} /></span>
              {p.discountPercent > 0 && (
                <span className={cn(chipCls('muted'), 'bg-white')}>
                  {builder.quantity.discountWord} <Ltr>{p.discountPercent}%</Ltr>
                </span>
              )}
            </span>
          ) : (
            builder.quantity.priceUnset
          )}
        </PriceRow>
        {p.subtotalIqd !== null && (
          <PriceRow
            label={
              <>
                {builder.quantity.subtotal} (<Ltr>{p.sheets}</Ltr> {count(p.sheets, common.plural.sheet)})
              </>
            }
          >
            <Money amount={p.subtotalIqd} />
          </PriceRow>
        )}
        <PriceRow label={builder.quantity.delivery}><Money amount={p.deliveryFeeIqd} /></PriceRow>
        {beforeDiscount !== null && p.totalIqd !== null ? (
          <>
            <PriceRow label={builder.quantity.totalBefore}>
              <span className="text-ink-muted line-through"><Money amount={beforeDiscount} /></span>
            </PriceRow>
            <PriceRow label={builder.quantity.totalAfter} strong>
              <TotalAmount amount={p.totalIqd} />
            </PriceRow>
          </>
        ) : (
          <PriceRow label={builder.quantity.total} strong>
            {p.totalIqd !== null ? <TotalAmount amount={p.totalIqd} /> : builder.quantity.priceUnset}
          </PriceRow>
        )}
      </dl>
      {p.perStickerIqd !== null && (
        <p className="text-xs text-ink-muted">{fillLtr(builder.quantity.perSticker, { price: <Money amount={p.perStickerIqd} /> })}</p>
      )}
      {p.roundingIqd != null && p.roundingIqd !== 0 && (
        <p className="text-xs text-ink-muted">{fillLtr(builder.quantity.roundingNote, { step: <Money amount={PRICE_ROUND_IQD} /> })}</p>
      )}
      <p className="text-xs text-ink-muted">{builder.quantity.deliveryNote}</p>
    </Card>
  );
}

export function QuantityStep({ b }: { b: BuilderApi }) {
  const { settings } = b;
  if (b.materials.length === 0) {
    const wa = settings.whatsapp ? whatsappUrl(settings.whatsapp) : null;
    return (
      <Card tone="muted" className="space-y-4 text-center">
        <p className="text-base font-medium text-ink">{builder.quantity.noMaterials}</p>
        {wa && (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-pill bg-[#25D366] px-6 text-base font-semibold text-[#052e16] focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <MessageCircle className="size-5" aria-hidden />
            {builder.success.whatsapp}
          </a>
        )}
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      <MaterialPicker b={b} />
      <StickersInput b={b} />
      <ResultBlock b={b} />
      <DiscountLadder b={b} />
      <PriceBox b={b} />
    </div>
  );
}
