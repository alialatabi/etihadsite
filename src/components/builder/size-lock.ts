/**
 * The ratio lock of the size step, as pure helpers (no React). LOCKED (the default): typing one side derives the
 * other from the design's ratio. UNLOCKED: width and height are typed freely and the design is stretched to the
 * typed size (owner decision 2026-11-29). Only a rectangle or a die-cut shape with a design has the lock; a circle
 * is always square, and several designs on one sheet always stay locked.
 */
import { effectiveDpi } from '@/lib/units';
import { aiSizeDrifted } from './logic';
import type { DesignSource, Shape, StickerSpec } from '@/lib/types';

type Size = { widthUm: number; heightUm: number };

/** The lock exists for a rectangle or a die-cut shape that has a design (not for a circle, not before a design). */
export function canLockSize(shape: Shape | null, hasDesign: boolean): boolean {
  return (shape === 'rect' || shape === 'custom') && hasDesign;
}

/** The sides are typed freely (the lock is open and the shape has one). */
export function sizeIsFree(p: { shape: Shape | null; hasDesign: boolean; locked: boolean }): boolean {
  return !p.locked && canLockSize(p.shape, p.hasDesign);
}

/** The typed size has another ratio than the design (beyond the rounding tolerance), so the design is stretched to it. */
export function isStretched(p: { shape: Shape | null; hasDesign: boolean; locked: boolean; size: Size | null; aspect: number }): boolean {
  return sizeIsFree(p) && aiSizeDrifted(p.size, p.aspect);
}

/**
 * Leaving the first page (or choosing «عندي تصميم جاهز») snaps a freely typed rectangle back to the design's ratio.
 * Never while the lock is open: that size is the one the customer asked for.
 */
export function shouldRelockToDesign(p: { shape: Shape | null; hasDesign: boolean; locked: boolean; size: Size | null; aspect: number }): boolean {
  return p.locked && p.shape === 'rect' && p.hasDesign && aiSizeDrifted(p.size, p.aspect);
}

/**
 * Print resolution of a STRETCHED design: the worse of the two axes (the stretched axis has no more detail than
 * the original had), floored like dpiFor. null for a vector PDF. A design that is not stretched keeps using dpiFor.
 */
export function dpiForStretched(design: Pick<DesignSource, 'kind' | 'pxWidth' | 'pxHeight'>, spec: StickerSpec): number | null {
  if (design.kind === 'pdf') return null;
  if (!(spec.widthUm > 0) || !(spec.heightUm > 0)) return null;
  const worst = Math.min(effectiveDpi(design.pxWidth, spec.widthUm), effectiveDpi(design.pxHeight, spec.heightUm));
  return Math.floor(worst + 1e-9);
}
