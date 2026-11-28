/** Geometry of a stretched design: only the short axis gets more pixels, the canvas limits are respected. */
import { describe, expect, it } from 'vitest';
import { containBoxUm, shrinkForLimit, stretchTargetPx } from '@/lib/design/stretch';
import { MAX_CANVAS_PIXELS } from '@/lib/design/pixels';

describe('stretchTargetPx', () => {
  it('a wider target keeps the height and widens', () => {
    expect(stretchTargetPx(1000, 1000, 20_000, 10_000)).toEqual({ width: 2000, height: 1000 });
  });
  it('a taller target keeps the width and heightens', () => {
    expect(stretchTargetPx(1000, 1000, 10_000, 30_000)).toEqual({ width: 1000, height: 3000 });
  });
  it('never makes an axis smaller than the source', () => {
    for (const [w, h, tw, th] of [
      [1200, 800, 50_000, 30_000],
      [800, 1200, 50_000, 30_000],
      [1500, 500, 20_000, 60_000],
      [300, 2000, 60_000, 20_000],
      [1000, 1000, 40_000, 40_000],
    ] as const) {
      const out = stretchTargetPx(w, h, tw, th);
      expect(out.width).toBeGreaterThanOrEqual(w);
      expect(out.height).toBeGreaterThanOrEqual(h);
    }
  });
  it('lands on the ordered ratio (rounding of one pixel at most)', () => {
    const out = stretchTargetPx(1333, 777, 57_000, 31_000);
    expect(Math.abs(out.width / out.height - 57 / 31)).toBeLessThan(0.002);
  });
  it('the ratio of the design itself changes nothing', () => {
    expect(stretchTargetPx(1500, 1000, 60_000, 40_000)).toEqual({ width: 1500, height: 1000 });
  });
  it('respects the longest side and keeps the ratio when it has to shrink', () => {
    const out = stretchTargetPx(2000, 1000, 400_000, 10_000); // wants 40000 x 1000
    expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(12000);
    expect(Math.abs(out.width / out.height - 40)).toBeLessThan(0.2);
  });
  it('respects the canvas area cap', () => {
    const out = stretchTargetPx(9000, 9000, 20_000, 10_000); // wants 18000 x 9000 (too long and too big)
    expect(out.width * out.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
    expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(12000);
    expect(Math.abs(out.width / out.height - 2)).toBeLessThan(0.01);
  });
  it('accepts other limits', () => {
    const out = stretchTargetPx(1000, 1000, 20_000, 10_000, { maxSide: 1500, maxPixels: 1_000_000 });
    expect(out.width).toBeLessThanOrEqual(1500);
    expect(out.width * out.height).toBeLessThanOrEqual(1_000_000);
  });
});

describe('shrinkForLimit', () => {
  it('keeps the ratio and makes the picture smaller', () => {
    const out = shrinkForLimit(3000, 1500, 30_000_000, 15_000_000);
    expect(out.width).toBeLessThan(3000);
    expect(out.width / out.height).toBeCloseTo(2, 2);
  });
  it('always makes progress, even when the file is barely over', () => {
    const out = shrinkForLimit(1000, 1000, 15_000_001, 15_000_000);
    expect(out.width).toBeLessThan(1000);
  });
});

describe('containBoxUm', () => {
  it('fits the design ratio inside the ordered size', () => {
    expect(containBoxUm(100_000, 50_000, 1)).toEqual({ widthUm: 50_000, heightUm: 50_000 });
    expect(containBoxUm(50_000, 100_000, 1)).toEqual({ widthUm: 50_000, heightUm: 50_000 });
    expect(containBoxUm(100_000, 100_000, 2)).toEqual({ widthUm: 100_000, heightUm: 50_000 });
  });
});
