/**
 * Geometry of a stretched design (the size step's unlocked ratio): pure, shared by the browser renderer
 * (stretch.client.ts) and the tests. The print always cover-scales the uploaded artwork into the sticker cell,
 * so a stretch is made BEFORE the upload: the file that is sent already has the ordered ratio.
 */
import { MAX_CANVAS_PIXELS, fitToPixelCap, fitWithin } from './pixels';

export interface StretchLimits {
  /** Longest canvas side, in px. */
  maxSide: number;
  /** Largest canvas area, in px. */
  maxPixels: number;
}

export const DEFAULT_STRETCH_LIMITS: StretchLimits = { maxSide: 12000, maxPixels: MAX_CANVAS_PIXELS };

/**
 * Pixel size of the stretched raster for a `srcW` x `srcH` artwork ordered at `widthUm` x `heightUm`.
 * No axis is ever scaled down to reach the ratio: only the axis that is short gets more pixels
 * (a wider target keeps the height and widens, a taller target keeps the width and heightens).
 * Only the canvas limits can shrink the result, and then both sides together (the ratio is kept).
 */
export function stretchTargetPx(
  srcW: number,
  srcH: number,
  widthUm: number,
  heightUm: number,
  limits: StretchLimits = DEFAULT_STRETCH_LIMITS,
): { width: number; height: number } {
  const target = widthUm / heightUm;
  const source = srcW / srcH;
  let width: number;
  let height: number;
  if (target >= source) {
    height = srcH;
    width = Math.max(1, Math.round(srcH * target));
  } else {
    width = srcW;
    height = Math.max(1, Math.round(srcW / target));
  }
  const side = fitWithin(width, height, limits.maxSide);
  return fitToPixelCap(side.width, side.height, limits.maxPixels);
}

/** The next (smaller) pixel size to try when an encoded file is over the upload limit; the ratio stays. */
export function shrinkForLimit(width: number, height: number, bytes: number, limitBytes: number): { width: number; height: number } {
  const k = Math.min(0.9, Math.sqrt((0.8 * limitBytes) / Math.max(1, bytes)));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/**
 * The biggest box of the design's own ratio (`aspect` = width / height) inside the ordered size: what a PDF page is
 * drawn at before it is stretched (one side already has its final pixels, the other is widened by the stretch).
 */
export function containBoxUm(widthUm: number, heightUm: number, aspect: number): { widthUm: number; heightUm: number } {
  return widthUm / heightUm >= aspect
    ? { widthUm: Math.round(heightUm * aspect), heightUm }
    : { widthUm, heightUm: Math.round(widthUm / aspect) };
}
