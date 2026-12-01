'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { Maximize2 } from 'lucide-react';
import { builder, common } from '@/content/ar';
import { umToMm } from '@/lib/units';
import { resolveShapeSpacing, shapeKeyOf } from '@/lib/layout/spacing';
import { fillLtr } from '@/components/fill-ltr';
import { btnCls, Card, cardCls, chipCls, typeCls } from '@/components/curves';
import { Ltr } from '@/components/Ltr';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { SheetPreview } from './SheetPreview';
import { MultiSheetPreview } from './MultiSheetPreview';
import { CountLabel, SizeLabel } from './labels';
import { hasTurnedCells } from './multi-logic';
import type { BuilderApi } from './useBuilder';
import type { LayoutResult } from '@/lib/types';

/** Top inset for the mobile card's IntersectionObserver: about the height of the sticky header. */
const STRIP_REVEAL_ROOT_MARGIN = '-64px 0px 0px 0px';
/** Size lines the pinned strip of a multi-design order shows before «+N» (so it never grows past its single-design height). */
const STRIP_SIZE_LINES = 2;

/** The page-margin hint shown under the sheet (panel) and in the full-screen dialog. */
const marginHintNodes = (b: BuilderApi) => {
  const lay = b.settings.layout;
  // The margin of the shape being built (known as soon as the shape is picked, before a size is
  // typed); the general margin only while no shape is chosen.
  const key = b.spec
    ? shapeKeyOf(b.spec)
    : b.shape === 'circle'
      ? 'circle'
      : b.shape === 'rect'
        ? b.corners === 'sharp'
          ? 'sharp'
          : 'rounded'
        : b.shape
          ? 'custom'
          : null;
  const marginUm = key ? resolveShapeSpacing(lay, key).marginUm : lay.marginUm;
  return fillLtr(builder.preview.marginHint, { margin: umToMm(marginUm) });
};

/** Desktop (≥ lg): sticky side panel. */
export function PreviewPanel({ b }: { b: BuilderApi }) {
  const { layout, design, spec } = b;
  const previewUrl = design?.previewUrl ?? null;
  const multi = b.multiActive;
  // A customer AI design is only a watermarked preview in the browser: its sheet gets the capture guard.
  const protect = b.aiProtected === true;
  const turnHint = multi ? (b.multiLayout && hasTurnedCells(b.multiLayout) ? builder.preview.mixedHint : null) : layout ? rotationHint(layout) : null;
  const marginHint = marginHintNodes(b);
  const marks = multi ? b.multiLayout?.marks : layout?.marks;
  return (
    <aside aria-label={builder.preview.title} className="hidden lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:block lg:self-start">
      <Card className="p-6 md:p-6">
        <div className="mb-4 flex items-baseline justify-between gap-2">
          <h2 className={typeCls.h3}>{builder.preview.title}</h2>
          <span className="text-xs text-ink-muted">{builder.preview.sheet}</span>
        </div>
        <div className="rounded-xl bg-ground p-4">
          <div className="mx-auto max-w-[320px]">
            {multi ? (
              <MultiSheetPreview layout={b.multiLayout} previewUrls={b.previewUrls} protect={protect} />
            ) : (
              <SheetPreview layout={layout} previewUrl={previewUrl} emptyText={b.mode === 'ai' ? builder.preview.emptyAi : undefined} stretch={b.stretch} protect={protect} />
            )}
          </div>
        </div>
        {multi ? (
          b.multiLayout && <MultiSizes b={b} className="mt-4" />
        ) : (
          spec &&
          layout && (
            <p className="mt-4 text-center text-sm text-ink-muted">
              <SizeLabel widthUm={spec.widthUm} heightUm={spec.heightUm} />
            </p>
          )
        )}
        {turnHint && <p className="mt-2 text-center text-xs text-ink-muted">{turnHint}</p>}
        <p className="mt-3 text-center text-xs text-ink-muted">{marginHint}</p>
        {marks && <p className="mt-1 text-center text-xs text-ink-muted">{common.marksHint}</p>}
      </Card>
    </aside>
  );
}

/**
 * Mobile (< lg): a large inline A4 card above the step, plus a compact strip pinned under the
 * header that slides in only while the large card is scrolled out of view. Tap either to open
 * a full-screen preview.
 */
export function MobilePreview({ b }: { b: BuilderApi }) {
  const [open, setOpen] = useState(false);
  const [cardVisible, setCardVisible] = useState(true);
  const cardRef = useRef<HTMLButtonElement>(null);
  const { layout, design, spec } = b;
  const protect = b.aiProtected === true;
  const multi = b.multiActive;
  const mLayout = b.multiLayout;
  const ready = multi ? Boolean(mLayout) : Boolean(layout && spec);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // Treat the card as hidden once less than ~15% of it shows below the sticky header.
    const io = new IntersectionObserver(([entry]) => setCardVisible(entry.isIntersecting), {
      rootMargin: STRIP_REVEAL_ROOT_MARGIN,
      threshold: 0.15,
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ready]);

  if (multi ? !mLayout : !layout || !spec) return null;
  const previewUrl = design?.previewUrl ?? null;
  // Same empty-sheet text as the desktop panel.
  const emptyText = b.mode === 'ai' ? builder.preview.emptyAi : undefined;
  const turnHint = multi ? (mLayout && hasTurnedCells(mLayout) ? builder.preview.mixedHint : null) : layout ? rotationHint(layout) : null;
  const marginHint = marginHintNodes(b);
  const marks = multi ? mLayout?.marks : layout?.marks;
  const perSheet = multi ? (mLayout?.countPerSheet ?? 0) : (layout?.countPerSheet ?? 0);
  // The sheet in one of its three sizes (the card, the pinned strip, the full-screen dialog).
  const sheet = (extra: { hideBadge?: boolean; className?: string } = {}) =>
    multi ? (
      <MultiSheetPreview layout={mLayout} previewUrls={b.previewUrls} emptyText={emptyText} protect={protect} {...extra} />
    ) : (
      <SheetPreview layout={layout} previewUrl={previewUrl} emptyText={emptyText} stretch={b.stretch} protect={protect} {...extra} />
    );
  const sizes = multi ? (
    <MultiSizes b={b} />
  ) : (
    spec && <SizeLabel widthUm={spec.widthUm} heightUm={spec.heightUm} />
  );
  return (
    <>
      <button
        ref={cardRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={builder.preview.expand}
        className={cn(cardCls('white', 'sm'), 'block w-full text-start focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink lg:hidden')}
      >
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <span className={typeCls.h3}>{builder.preview.title}</span>
          <span className="text-xs text-ink-muted">{builder.preview.sheet}</span>
        </div>
        <div className="rounded-xl bg-ground p-4">
          <div className="mx-auto w-full max-w-[min(300px,calc(55dvh*0.707))]">{sheet()}</div>
        </div>
        {multi ? (
          <div className="mt-3">{sizes}</div>
        ) : (
          <p className="mt-3 text-center text-sm text-ink-muted">{sizes}</p>
        )}
        {marks && <p className="mt-1 text-center text-xs text-ink-muted">{common.marksHint}</p>}
        <Maximize2 className="absolute end-4 bottom-4 size-5 text-ink-muted" aria-hidden />
      </button>

      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={builder.preview.expand}
        aria-hidden={cardVisible}
        tabIndex={cardVisible ? -1 : 0}
        className={cn(
          'squircle fixed start-0 end-0 top-[var(--header-h)] z-30 flex min-h-[124px] w-full items-center gap-4 rounded-b-2xl bg-white px-4 py-2 text-start text-ink shadow-card transition-transform duration-200 focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-ink motion-reduce:transition-none lg:hidden',
          cardVisible ? 'pointer-events-none -translate-y-[calc(100%+var(--header-h))]' : 'translate-y-0',
        )}
      >
        <div className="h-[108px] w-[77px] shrink-0">
          {sheet({ hideBadge: true, className: 'h-full' })}
        </div>
        <div className="min-w-0 flex-1">
          <p className={chipCls('muted')}>
            <CountLabel n={perSheet} /> {builder.preview.perSheet}
          </p>
          {multi ? (
            // The pinned strip keeps the height it has with one design: the first lines, then «+N» (the card and the dialog list them all).
            <div className="mt-1.5">
              <MultiSizes b={b} limit={STRIP_SIZE_LINES} />
            </div>
          ) : (
            <p className="mt-1.5 text-sm text-ink-muted">{sizes}</p>
          )}
        </div>
        <Maximize2 className="size-5 shrink-0 text-ink-muted" aria-hidden />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" showCloseButton={false} className="squircle max-h-[94dvh] overflow-y-auto rounded-2xl p-6 shadow-raised ring-0 sm:max-w-md">
          <DialogTitle className={typeCls.h3}>{builder.preview.title}</DialogTitle>
          <DialogDescription>{marginHint}</DialogDescription>
          <div className="mx-auto w-full max-w-[min(100%,calc(80dvh*0.707))]">{sheet()}</div>
          {multi && <div>{sizes}</div>}
          {turnHint && <p className="text-center text-xs text-ink-muted">{turnHint}</p>}
          {marks && <p className="text-center text-xs text-ink-muted">{common.marksHint}</p>}
          <DialogClose render={<Button type="button" variant="outline" className={cn(btnCls('outline'), 'w-full')} />}>{builder.preview.close}</DialogClose>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Customer hint when some or all stickers are turned 90° to fit more. */
function rotationHint(layout: LayoutResult): string | null {
  if (layout.turnedCount > 0) return builder.preview.mixedHint;
  return layout.rotated ? builder.preview.rotatedHint : null;
}

/** The size of every design on a multi-design sheet, one line each («تصميم 2» … «4 × 6 سم»). */
export function MultiSizes({ b, className, limit }: { b: BuilderApi; className?: string; limit?: number }) {
  const all = b.rows.filter((r) => r.spec);
  if (all.length === 0) return null;
  const rows = limit !== undefined && all.length > limit ? all.slice(0, limit) : all;
  const hidden = all.length - rows.length;
  return (
    <div className={className}>
      <p className="sr-only">{builder.multi.previewSizes}</p>
      <ul className="space-y-0.5 text-sm text-ink-muted">
        {rows.map((r) => (
          <li key={r.id} className="flex items-baseline justify-between gap-3">
            <span>{fillLtr(builder.multi.designN, { n: r.index + 1 })}</span>
            <span>
              <SizeLabel widthUm={r.spec!.widthUm} heightUm={r.spec!.heightUm} />
            </span>
          </li>
        ))}
        {hidden > 0 && (
          <li>
            <Ltr>+{hidden}</Ltr>
          </li>
        )}
      </ul>
    </div>
  );
}
