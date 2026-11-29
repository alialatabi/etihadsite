'use client';

import type { ReactNode } from 'react';
import { Lock, LockOpen, TriangleAlert } from 'lucide-react';
import { builder } from '@/content/ar';
import { fillLtr } from '@/components/fill-ltr';
import { cn } from '@/lib/utils';
import { safeFormatCm, safeParseCm } from '../safe';
import { SizeField } from '../SizeField';
import type { BuilderApi } from '../useBuilder';

/** What is wrong with the typed size (unreadable number, does not fit the sheet), or null. */
export function sizeError(b: BuilderApi): ReactNode {
  const isCircle = b.shape === 'circle';
  const widthBad = b.widthText.trim() !== '' && safeParseCm(b.widthText) === null;
  const heightBad = !isCircle && b.heightText.trim() !== '' && safeParseCm(b.heightText) === null;
  const max = b.maxWidthUm ? safeFormatCm(b.maxWidthUm) : null;
  if (widthBad || heightBad) return builder.size.errors.invalid;
  if (b.outcome && !b.outcome.ok) return fillLtr(builder.size.errors[b.outcome.reason], { max: max ?? '—' });
  return null;
}

/** DOM ids of one design's size inputs and of the message that describes them. */
export interface SizeIds {
  width: string;
  height: string;
  msg: string;
}

/** Design 1's ids: the ones the page has always had. */
export const FIRST_SIZE_IDS: SizeIds = { width: 'size-width', height: 'size-height', msg: 'size-msg' };

/** The ids of design `n` (1-based) of a multi-design order: design 1 keeps its own, the others get `-n`. */
export const sizeIdsFor = (n: number): SizeIds =>
  n <= 1 ? FIRST_SIZE_IDS : { width: `size-width-${n}`, height: `size-height-${n}`, msg: `size-msg-${n}` };

/** The ratio lock between the width and the height box (single-design size step only). */
export interface SizeLockButton {
  locked: boolean;
  onToggle: () => void;
}

/**
 * The lock toggle: closed (filled) = the other side follows the design's ratio, open = both sides are typed freely.
 * Also used between the size boxes of the staff sheets page and the staff designer's result.
 */
export function LockToggle({ lock }: { lock: SizeLockButton }) {
  const Icon = lock.locked ? Lock : LockOpen;
  return (
    <button
      type="button"
      onClick={lock.onToggle}
      aria-pressed={lock.locked}
      aria-label={lock.locked ? builder.size.lockOn : builder.size.lockOff}
      className={cn(
        'flex size-12 shrink-0 items-center justify-center self-center rounded-[2px] border transition-colors sm:self-end',
        'focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink',
        lock.locked ? 'border-ink bg-ink text-paper' : 'border-ink/40 bg-white text-ink hover:bg-brand-tint',
      )}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}

/** The width and height boxes of one design (a circle has only the diameter). */
export function SizeInputs({
  ids,
  isCircle,
  widthText,
  heightText,
  onWidth,
  onHeight,
  invalid,
  labelledBy,
  lock,
}: {
  ids: SizeIds;
  isCircle: boolean;
  widthText: string;
  heightText: string;
  onWidth: (v: string) => void;
  onHeight: (v: string) => void;
  invalid: boolean;
  /** Id of the heading that names this design (multi-design rows): the inputs then form a labelled group, so a screen reader hears which design «العرض» belongs to. */
  labelledBy?: string;
  /** The ratio lock, shown between the two boxes (not for a circle). Only the single-design size step passes it. */
  lock?: SizeLockButton;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row" {...(labelledBy ? { role: 'group', 'aria-labelledby': labelledBy } : {})}>
      {isCircle ? (
        <SizeField id={ids.width} label={builder.size.diameter} value={widthText} onChange={onWidth} invalid={invalid} describedBy={ids.msg} inputClassName="h-12 rounded-[2px] bg-white text-center text-lg md:text-lg" />
      ) : (
        <>
          <SizeField id={ids.width} label={builder.size.width} value={widthText} onChange={onWidth} invalid={invalid} describedBy={ids.msg} inputClassName="h-12 rounded-[2px] bg-white text-center text-lg md:text-lg" />
          {lock && <LockToggle lock={lock} />}
          <SizeField id={ids.height} label={builder.size.height} value={heightText} onChange={onHeight} invalid={invalid} describedBy={ids.msg} inputClassName="h-12 rounded-[2px] bg-white text-center text-lg md:text-lg" />
        </>
      )}
    </div>
  );
}

/**
 * The size inputs (diameter, or width × height) and their error message, with `children` (hints) between them.
 * Used on the first page and on the arrangement step.
 */
export function SizeFields({ b, children, withLock }: { b: BuilderApi; children?: ReactNode; /** The size step: show the ratio lock when the shape and the design allow it. */ withLock?: boolean }) {
  const isCircle = b.shape === 'circle';
  const error = sizeError(b);

  return (
    <>
      <SizeInputs
        ids={FIRST_SIZE_IDS}
        isCircle={isCircle}
        widthText={b.widthText}
        heightText={b.heightText}
        onWidth={b.onWidthChange}
        onHeight={b.onHeightChange}
        invalid={!!error}
        lock={withLock && b.canLock ? { locked: b.sizeLocked, onToggle: () => b.setSizeLocked(!b.sizeLocked) } : undefined}
      />

      {children}

      <div id="size-msg" aria-live="polite">
        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-[2px] border border-brand-ink/30 bg-brand-tint p-3 text-sm text-brand-ink">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        )}
      </div>
    </>
  );
}
