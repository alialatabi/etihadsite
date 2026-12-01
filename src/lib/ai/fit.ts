/**
 * Pure pixel math for the generation-time fit of an AI picture (no sharp: unit-testable on plain arrays).
 * `data` is tightly packed RGBA (4 bytes per pixel), like src/lib/design/pixels.ts.
 *
 * The image model draws a round design as a disc that is 3-6% smaller than the 1024 canvas and sometimes off-centre,
 * while the round cut is the circle inscribed in the full canvas: a white crescent would print inside the cut.
 * planRoundCrop finds the drawn disc and returns the square that sits on it; planCustomCrop trims a custom
 * (cut-to-shape) picture's transparent margin.
 */
import { ALPHA_THRESHOLD, alphaBoundingBox } from '../design/pixels';
import type { PixelBox } from '../types';

/** A pixel on an opaque canvas counts as content when it is further than this from white (sum of |255 - channel|). */
export const NEAR_WHITE_DIST = 36;
/** Rays cast from the centre. */
export const FIT_RAYS = 360;
/** Centre-correction rounds. */
export const FIT_ITERATIONS = 4;
/** Share of the ray radii (the longest) dropped by the trimmed mean that corrects the centre. */
const TRIM = 0.3;
/** The crop is this share of the fitted diameter: 1% inside the ring, so the cut never shows a white hairline. */
export const CROP_SHARE = 0.99;
/** A picture smaller than this (px on the shorter side) is never fitted. */
export const MIN_FIT_SIDE = 64;
/** The disc already fills the canvas when the crop side reaches this share of the canvas side. */
export const FILLS_CANVAS = 0.995;
/** Guard: a crop that removes more than this share of the canvas side on any side is refused. */
export const MAX_REMOVED = 0.08;
/** Guard: a fitted centre further than this share of the canvas side from the canvas centre is refused. */
export const MAX_CENTRE_OFFSET = 0.06;
/**
 * Guard: a disc has nearly equal radii on every ray, so (p75 - p25) / median of the 360 ray radii is tiny.
 * Calibration (measured with this code): the five stored circles and the three raw live circles, including the chef hat and
 * drips that stick out over the rim, give 0.012-0.028; a synthetic disc with a hat over a quarter of the rim gives 0.002.
 * Pictures that are not discs: the two real rect samples 0.173, the three real custom cut-outs 0.086 / 0.213 / 0.234, a
 * synthetic centred rectangle 0.222, a few synthetic blobs 2.9, a synthetic line of text 1.4. The limit 0.06 sits between the
 * two groups, nearer the discs. (A picture whose median ray finds nothing has no fit at all and is refused too.)
 */
export const MAX_RAY_SPREAD = 0.06;
/** Corner patches (px) whose mean alpha decides whether the canvas background is transparent. */
const CORNER_PATCH = 16;

export interface CropRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface DiscFit {
  cx: number;
  cy: number;
  /** Median outer edge over all rays, px. */
  radius: number;
  /** (p75 - p25) / median of the ray radii: 0 for a perfect disc. */
  spread: number;
}

/** True when the four corner patches of the canvas have a mean alpha <= ALPHA_THRESHOLD (a transparent background). */
export function hasTransparentCorners(data: Uint8Array | Uint8ClampedArray, width: number, height: number): boolean {
  const p = Math.max(1, Math.min(CORNER_PATCH, Math.floor(Math.min(width, height) / 8)));
  let sum = 0;
  let n = 0;
  for (const y0 of [0, height - p]) {
    for (const x0 of [0, width - p]) {
      for (let y = y0; y < y0 + p; y++) {
        for (let x = x0; x < x0 + p; x++) {
          sum += data[(y * width + x) * 4 + 3];
          n++;
        }
      }
    }
  }
  return sum / n <= ALPHA_THRESHOLD;
}

/**
 * Content test of one pixel: on a transparent canvas anything with alpha > ALPHA_THRESHOLD; on an opaque canvas it must
 * also not be near-white (the model paints its "background" white there).
 */
function isContent(data: Uint8Array | Uint8ClampedArray, i: number, transparentBg: boolean): boolean {
  if (data[i + 3] <= ALPHA_THRESHOLD) return false;
  if (transparentBg) return true;
  return 765 - (data[i] + data[i + 1] + data[i + 2]) > NEAR_WHITE_DIST;
}

/** Mean of the values after dropping the `TRIM` share with the largest magnitude. */
function trimmedMean(values: number[]): number {
  const kept = [...values].sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, Math.max(1, Math.floor(values.length * (1 - TRIM))));
  return kept.reduce((s, v) => s + v, 0) / kept.length;
}

/**
 * Fit the drawn disc: from the canvas centre cast FIT_RAYS rays; on each the radius is the outermost run of >= 3 content
 * pixels (a lone speck is ignored). Opposite rays should be equal, so the centre is moved by the trimmed mean of their
 * differences (a hat or drips lengthen only some rays and are dropped); the radius is the MEDIAN ray, so things that stick
 * out of the disc do not count. Null when the picture has no content.
 */
export function fitDisc(data: Uint8Array | Uint8ClampedArray, width: number, height: number): DiscFit | null {
  const transparentBg = hasTransparentCorners(data, width, height);
  let any = false;
  for (let i = 0; i < width * height * 4; i += 4) {
    if (isContent(data, i, transparentBg)) {
      any = true;
      break;
    }
  }
  if (!any) return null;

  const rMax = Math.hypot(width, height) / 2;
  const cos: number[] = [];
  const sin: number[] = [];
  for (let k = 0; k < FIT_RAYS; k++) {
    const t = (2 * Math.PI * k) / FIT_RAYS;
    cos.push(Math.cos(t));
    sin.push(Math.sin(t));
  }
  let cx = width / 2;
  let cy = height / 2;
  const castAll = (): number[] => {
    const radii: number[] = [];
    for (let k = 0; k < FIT_RAYS; k++) {
      let found = 0;
      for (let d = rMax, run = 0; d > 0; d -= 1) {
        const x = Math.round(cx + cos[k] * d);
        const y = Math.round(cy + sin[k] * d);
        if (x < 0 || y < 0 || x >= width || y >= height) {
          run = 0;
          continue;
        }
        if (isContent(data, (y * width + x) * 4, transparentBg)) {
          if (++run >= 3) {
            found = d + 2;
            break;
          }
        } else {
          run = 0;
        }
      }
      radii.push(found);
    }
    return radii;
  };

  for (let it = 0; it < FIT_ITERATIONS; it++) {
    const r = castAll();
    const dxs: number[] = [];
    const dys: number[] = [];
    for (let k = 0; k < FIT_RAYS / 2; k++) {
      const d = (r[k] - r[k + FIT_RAYS / 2]) / 2;
      dxs.push(d * cos[k]);
      dys.push(d * sin[k]);
    }
    // each of the 180 differences projects on its axis with weight cos/sin, so the mean is scaled back by 2
    cx += 2 * trimmedMean(dxs);
    cy += 2 * trimmedMean(dys);
  }
  const radii = castAll();
  const sorted = [...radii].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const radius = at(0.5);
  if (radius <= 0) return null;
  return { cx, cy, radius, spread: (at(0.75) - at(0.25)) / radius };
}

/**
 * The square (side = 99% of the fitted diameter, centred on the fitted centre) to crop a round design to, or null to leave
 * the canvas as it is. It may reach past the canvas by up to MAX_REMOVED of the side (the caller pads that with white).
 * Refused (null) when: the picture is tiny or has no content; the rays disagree (MAX_RAY_SPREAD: not a disc); the centre is
 * off by more than MAX_CENTRE_OFFSET of the side; the crop would remove more than MAX_REMOVED of the side on any side; or the
 * disc already fills the canvas.
 */
export function planRoundCrop(data: Uint8Array | Uint8ClampedArray, width: number, height: number): CropRect | null {
  const S = Math.min(width, height);
  if (S < MIN_FIT_SIDE) return null;
  const fit = fitDisc(data, width, height);
  if (!fit || fit.spread > MAX_RAY_SPREAD) return null;
  const side = Math.round(2 * fit.radius * CROP_SHARE);
  if (side < 1 || side >= FILLS_CANVAS * S) return null;
  if (Math.abs(fit.cx - width / 2) > MAX_CENTRE_OFFSET * S || Math.abs(fit.cy - height / 2) > MAX_CENTRE_OFFSET * S) return null;
  const left = Math.round(fit.cx - side / 2);
  const top = Math.round(fit.cy - side / 2);
  const limit = MAX_REMOVED * S;
  // what the crop takes off each side of the canvas (negative = it reaches past the canvas)
  if (left > limit || top > limit || width - (left + side) > limit || height - (top + side) > limit) return null;
  return { left, top, width: side, height: side };
}

/** Pixels kept transparent around a custom design's alpha box, so the picture still has an alpha edge. */
export const CUSTOM_MARGIN_PX = 2;

/**
 * The alpha box (ALPHA_THRESHOLD) of a custom design grown by CUSTOM_MARGIN_PX on every side and clamped to the canvas, or
 * null when there is nothing to crop (no content, or the box already covers the canvas).
 */
export function planCustomCrop(data: Uint8Array | Uint8ClampedArray, width: number, height: number): CropRect | null {
  const box: PixelBox | null = alphaBoundingBox(data, width, height, ALPHA_THRESHOLD);
  if (!box) return null;
  const left = Math.max(0, box.left - CUSTOM_MARGIN_PX);
  const top = Math.max(0, box.top - CUSTOM_MARGIN_PX);
  const right = Math.min(width, box.left + box.width + CUSTOM_MARGIN_PX);
  const bottom = Math.min(height, box.top + box.height + CUSTOM_MARGIN_PX);
  if (left === 0 && top === 0 && right === width && bottom === height) return null;
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * Copy `rect` of an RGBA image into a new RGBA buffer of the rect's size; parts of the rect outside the image are
 * transparent white (255, 255, 255, 0).
 */
export function cropRgba(data: Uint8Array | Uint8ClampedArray, width: number, height: number, rect: CropRect): Uint8Array {
  const out = new Uint8Array(rect.width * rect.height * 4);
  for (let i = 0; i < out.length; i += 4) out[i] = out[i + 1] = out[i + 2] = 255;
  for (let y = 0; y < rect.height; y++) {
    const sy = rect.top + y;
    if (sy < 0 || sy >= height) continue;
    const x0 = Math.max(0, -rect.left);
    const x1 = Math.min(rect.width, width - rect.left);
    if (x1 <= x0) continue;
    const from = (sy * width + rect.left + x0) * 4;
    out.set(data.subarray(from, from + (x1 - x0) * 4), (y * rect.width + x0) * 4);
  }
  return out;
}
