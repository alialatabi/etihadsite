/** The size step's ratio lock: the pure rules (no React) and how the open lock is saved and restored. */
import { describe, expect, it } from 'vitest';
import { dpiFor, loadDraft, restoredState, saveDraft, type PersistedForm } from '@/components/builder/logic';
import { canLockSize, dpiForStretched, isStretched, relockWidthUm, shouldRelockToDesign, sizeIsFree, sizeLimitAspect, stretchSubmit } from '@/components/builder/size-lock';
import { attemptFingerprint, resolveAttempt } from '@/components/builder/submitAttempt';
import type { DesignSource, StickerSpec } from '@/lib/types';

const design = (w: number, h: number, kind: DesignSource['kind'] = 'png') => ({ kind, pxWidth: w, pxHeight: h });
const rect = (widthUm: number, heightUm: number): StickerSpec => ({ shape: 'rect', corners: 'rounded', widthUm, heightUm });

describe('canLockSize / sizeIsFree', () => {
  it('only a rectangle or a die-cut shape that has a design can be locked or unlocked', () => {
    expect(canLockSize('rect', true)).toBe(true);
    expect(canLockSize('custom', true)).toBe(true);
    expect(canLockSize('circle', true)).toBe(false);
    expect(canLockSize('rect', false)).toBe(false); // before a design the rectangle is free anyway
    expect(canLockSize(null, true)).toBe(false);
  });

  it('the sides are free only while the lock is open', () => {
    expect(sizeIsFree({ shape: 'rect', hasDesign: true, locked: true })).toBe(false);
    expect(sizeIsFree({ shape: 'rect', hasDesign: true, locked: false })).toBe(true);
    expect(sizeIsFree({ shape: 'custom', hasDesign: true, locked: false })).toBe(true);
    expect(sizeIsFree({ shape: 'circle', hasDesign: true, locked: false })).toBe(false);
    expect(sizeIsFree({ shape: 'rect', hasDesign: false, locked: false })).toBe(false);
  });
});

describe('isStretched', () => {
  const base = { shape: 'rect' as const, hasDesign: true, aspect: 2 };
  it('is false while locked, whatever the size', () => {
    expect(isStretched({ ...base, locked: true, size: { widthUm: 30_000, heightUm: 30_000 } })).toBe(false);
  });
  it('is true when unlocked and the typed ratio differs from the design beyond the tolerance', () => {
    expect(isStretched({ ...base, locked: false, size: { widthUm: 30_000, heightUm: 30_000 } })).toBe(true);
    expect(isStretched({ ...base, locked: false, size: { widthUm: 60_000, heightUm: 30_000 } })).toBe(false); // the design's own ratio
    expect(isStretched({ ...base, locked: false, size: { widthUm: 60_300, heightUm: 30_000 } })).toBe(false); // rounding of a derived side
    expect(isStretched({ ...base, locked: false, size: { widthUm: 62_000, heightUm: 30_000 } })).toBe(true);
  });
  it('is false for a circle, without a design or without a size', () => {
    expect(isStretched({ ...base, shape: 'circle', locked: false, size: { widthUm: 30_000, heightUm: 20_000 } })).toBe(false);
    expect(isStretched({ ...base, hasDesign: false, locked: false, size: { widthUm: 30_000, heightUm: 20_000 } })).toBe(false);
    expect(isStretched({ ...base, locked: false, size: null })).toBe(false);
  });
  it('a die-cut shape stretches too', () => {
    expect(isStretched({ ...base, shape: 'custom', locked: false, size: { widthUm: 30_000, heightUm: 30_000 } })).toBe(true);
  });
});

describe('shouldRelockToDesign (leaving page 1 / «عندي تصميم جاهز»)', () => {
  const drifted = { shape: 'rect' as const, hasDesign: true, aspect: 2, size: { widthUm: 30_000, heightUm: 30_000 } };
  it('snaps a freely typed rectangle back while the lock is closed (the old behaviour)', () => {
    expect(shouldRelockToDesign({ ...drifted, locked: true })).toBe(true);
  });
  it('is skipped while the lock is open: the typed size is what was asked for', () => {
    expect(shouldRelockToDesign({ ...drifted, locked: false })).toBe(false);
  });
  it('does nothing without a drift, a design or a rectangle', () => {
    expect(shouldRelockToDesign({ ...drifted, locked: true, size: { widthUm: 60_000, heightUm: 30_000 } })).toBe(false);
    expect(shouldRelockToDesign({ ...drifted, locked: true, hasDesign: false })).toBe(false);
    expect(shouldRelockToDesign({ ...drifted, locked: true, shape: 'custom' })).toBe(false);
  });
});

describe('closing the lock again', () => {
  it('keeps the typed width (the height then follows the design), else the last good size width', () => {
    expect(relockWidthUm(60_000, { widthUm: 50_000, heightUm: 20_000 })).toBe(60_000);
    expect(relockWidthUm(null, { widthUm: 50_000, heightUm: 20_000 })).toBe(50_000);
    expect(relockWidthUm(null, null)).toBeNull();
  });
});

describe('sizeLimitAspect (the «biggest size that fits» hint)', () => {
  it('is the design ratio while locked', () => {
    expect(sizeLimitAspect({ free: false, size: { widthUm: 90_000, heightUm: 30_000 }, aspect: 2 })).toBe(2);
  });
  it('is the typed ratio while the lock is open', () => {
    expect(sizeLimitAspect({ free: true, size: { widthUm: 90_000, heightUm: 30_000 }, aspect: 2 })).toBe(3);
  });
  it('falls back to the design ratio while nothing valid is typed', () => {
    expect(sizeLimitAspect({ free: true, size: null, aspect: 2 })).toBe(2);
  });
});

describe('stretchSubmit (what the submit sends)', () => {
  const spec = rect(60_000, 30_000);
  const prepare = async () => new File(['x'], 'x.jpg');
  it('adds nothing and keeps the AI seed when the design is not stretched', () => {
    expect(stretchSubmit({ stretch: false, spec, seed: 'ai-1', prepare })).toEqual({ add: {}, seed: 'ai-1' });
    expect(stretchSubmit({ stretch: false, spec, seed: undefined, prepare })).toEqual({ add: {}, seed: undefined });
  });
  it('a stretched design is never seeded with the AI upload: that one is only named for the ordered mark', () => {
    const plan = stretchSubmit({ stretch: true, spec, seed: 'ai-1', prepare });
    expect(plan.seed).toBeUndefined();
    expect(plan.add.aiUploadId).toBe('ai-1');
    expect(plan.add.stretch).toMatchObject({ widthUm: 60_000, heightUm: 30_000, prepare });
  });
  it('a stretched uploaded design has no aiUploadId', () => {
    const plan = stretchSubmit({ stretch: true, spec, seed: undefined, prepare });
    expect('aiUploadId' in plan.add).toBe(false);
    expect(plan.seed).toBeUndefined();
  });
  it('the attempt then starts without an upload to reuse', () => {
    const file = new File(['x'], 'a.png', { type: 'image/png', lastModified: 1 });
    const plan = stretchSubmit({ stretch: true, spec, seed: 'ai-1', prepare });
    const input = { design: { kind: 'png', file } as never, spec, material: 'paper' as const, stickers: 100, sheets: 2, customer: { phone: '1', governorate: 'g', district: 'd', landmark: '' }, ...plan.add };
    const ctx = resolveAttempt({ kept: null, stored: null, fp: attemptFingerprint(input, plan.seed), seedUploadId: plan.seed, newId: () => 'fresh' });
    expect(ctx.uploadId).toBeUndefined();
    expect(ctx.seeded).toBeUndefined();
  });
});

describe('dpiForStretched', () => {
  it('uses the worse axis: the stretched axis has no more detail than the original', () => {
    // 3000 x 1000 px at 10 x 10 cm: 762 dpi wide, 254 dpi high.
    const spec = rect(100_000, 100_000);
    expect(dpiForStretched(design(3000, 1000), spec)).toBe(254);
    // 1000 x 3000 px: the width is the worse axis.
    expect(dpiForStretched(design(1000, 3000), spec)).toBe(254);
  });
  it('is never above the usual width-only figure, and the usual figure is untouched', () => {
    const spec = rect(100_000, 50_000);
    const d = design(2000, 2000);
    expect(dpiForStretched(d, spec)!).toBeLessThanOrEqual(dpiFor(d, spec)!);
    expect(dpiFor(d, spec)).toBe(Math.floor(2000 / (100_000 / 25_400)));
  });
  it('is null for a vector PDF', () => {
    expect(dpiForStretched(design(500, 500, 'pdf'), rect(50_000, 80_000))).toBeNull();
  });
});

describe('the open lock in the draft', () => {
  const FORM: PersistedForm = {
    shape: 'rect',
    corners: 'rounded',
    widthText: '6',
    heightText: '3',
    sizeUm: { widthUm: 60_000, heightUm: 30_000 },
    material: 'paper',
    stickersText: '',
    name: '',
    phone: '',
    governorate: '',
    district: '',
    landmark: '',
    notes: '',
  };
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };

  it('restoredState brings back only an explicit false', () => {
    expect(restoredState({ ...FORM, sizeLocked: false }).sizeLocked).toBe(false);
    expect('sizeLocked' in restoredState(FORM)).toBe(false);
    expect('sizeLocked' in restoredState({ ...FORM, sizeLocked: true as never })).toBe(false);
    expect('sizeLocked' in restoredState({ ...FORM, sizeLocked: 'no' as never })).toBe(false);
  });

  it('a closed lock leaves the draft exactly as it was; an open one adds the key and gets it back', () => {
    const g = globalThis as unknown as { window?: unknown };
    const prev = g.window;
    g.window = { sessionStorage: fake, localStorage: fake };
    try {
      store.clear();
      saveDraft(FORM, 1000);
      expect(store.get('ub:draft:v1')).toBeTruthy();
      expect(store.get('ub:draft:v1')).not.toContain('sizeLocked');
      expect(store.get('ub:form:v1')).not.toContain('sizeLocked');
      store.clear();
      saveDraft({ ...FORM, sizeLocked: false }, 1000);
      expect(loadDraft(1500)?.sizeLocked).toBe(false);
    } finally {
      g.window = prev;
    }
  });
});
