/**
 * The client half of the protected AI preview (phone-gate spec section 8): reading the preview's size from its PNG
 * header, scaling the decoded pixels to the print file's, the draft fields, and the order flow that must never upload
 * the preview as the print file.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  generatedPicture,
  pngFileFromBase64,
  pngSize,
  phoneGateOpen,
  protectedPreviewFromBase64,
  resultShown,
} from '@/components/builder/ai/ai-logic';
import { aiAcceptedSize, aiSizeDrifted, dpiFor, restoredState, scaleDesignPx, seedUploadId } from '@/components/builder/logic';
import { postProtectedStretch, type StretchIdResult } from '@/components/builder/orderApi';
import { dpiForStretched, stretchSubmit } from '@/components/builder/size-lock';
import { attemptFingerprint, resolveAttempt } from '@/components/builder/submitAttempt';
import { submitOrderFlow, type AttemptContext, type FlowDeps, type SubmitInput } from '@/components/builder/submitFlow';
import { builder } from '@/content/ar';
import { formatPhoneLocal, normalisePhone } from '@/lib/parse/phone';
import type { DesignSource, OrderResponse, StickerSpec, UploadResponse } from '@/lib/types';

/** The first 33 bytes of a PNG (signature + IHDR), enough for pngSize. */
function pngHeader(w: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  b[24] = 8; // bit depth
  b[25] = 6; // RGBA
  return b;
}
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

// A real 1 x 1 PNG.
const ONE_PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('pngSize', () => {
  it('reads the width and height from the IHDR chunk', () => {
    expect(pngSize(pngHeader(512, 160))).toEqual({ width: 512, height: 160 });
    expect(pngSize(pngHeader(1, 1))).toEqual({ width: 1, height: 1 });
    expect(pngSize(pngHeader(4096, 70_000))).toEqual({ width: 4096, height: 70_000 });
  });
  it('reads a real PNG', () => {
    expect(pngSize(new Uint8Array(Buffer.from(ONE_PX, 'base64')))).toEqual({ width: 1, height: 1 });
  });
  it('is null for anything that is not a PNG header', () => {
    expect(pngSize(new Uint8Array(0))).toBeNull();
    expect(pngSize(new Uint8Array(23))).toBeNull();
    expect(pngSize(new Uint8Array(40))).toBeNull(); // no signature
    const noIhdr = pngHeader(10, 10);
    noIhdr[12] = 0x58;
    expect(pngSize(noIhdr)).toBeNull();
    const zero = pngHeader(0, 10);
    expect(pngSize(zero)).toBeNull();
    const huge = pngHeader(10, 10);
    new DataView(huge.buffer).setUint32(20, 0xffffffff);
    expect(pngSize(huge)).toBeNull();
    const jpeg = new Uint8Array(40);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0]);
    expect(pngSize(jpeg)).toBeNull();
  });
});

describe('protectedPreviewFromBase64', () => {
  it('names the preview as the design file and gives print px per preview px', () => {
    const { file, pxScale } = protectedPreviewFromBase64(b64(pngHeader(512, 512)), 2048);
    expect(file.name).toBe('ai-design.png');
    expect(file.type).toBe('image/png');
    expect(pxScale).toBe(4);
  });
  it('throws for an unreadable preview, so the page shows the generic error', () => {
    expect(() => protectedPreviewFromBase64(b64(new Uint8Array(50)), 2048)).toThrow();
    expect(() => protectedPreviewFromBase64('###', 2048)).toThrow();
    expect(() => protectedPreviewFromBase64(b64(pngHeader(512, 512)), 0)).toThrow();
    expect(() => protectedPreviewFromBase64(b64(pngHeader(512, 512)), Number.NaN)).toThrow();
  });
});

describe('generatedPicture (what the hook shows)', () => {
  const full = b64(new Uint8Array([137, 80, 78, 71]));
  const preview = b64(pngHeader(500, 250));
  it('a protected answer gives the preview and its factor, never a print file', () => {
    const p = generatedPicture({ protected: true, preview, pxWidth: 2000 });
    expect(p.pxScale).toBe(4);
    expect(p.file.name).toBe('ai-design.png');
  });
  it('a protected answer without a preview is an error (even when a png is there)', () => {
    expect(() => generatedPicture({ protected: true, pxWidth: 2000 })).toThrow();
    expect(() => generatedPicture({ protected: true, png: full, pxWidth: 2000 })).toThrow();
  });
  it('a preview with no print file is read as protected even without the flag', () => {
    expect(generatedPicture({ preview, pxWidth: 1000 }).pxScale).toBe(2);
  });
  it('a staff answer (png, not protected) is the full file with no factor', () => {
    const p = generatedPicture({ png: full, pxWidth: 1024 });
    expect(p.pxScale).toBeUndefined();
    expect(p.file.name).toBe('ai-design.png');
  });
  it('an answer with neither png nor preview (an old tab) is an error', () => {
    expect(() => generatedPicture({ pxWidth: 1024 })).toThrow();
    // pngFileFromBase64(undefined) is not the way to find out: atob('') does not throw
    expect(pngFileFromBase64('').size).toBe(0);
  });
});

describe('phoneGateOpen', () => {
  it('opens only while a result is shown and this device has no lead', () => {
    expect(phoneGateOpen({ resultShown: true, hasLead: false })).toBe(true);
    expect(phoneGateOpen({ resultShown: true, hasLead: true })).toBe(false);
    expect(phoneGateOpen({ resultShown: false, hasLead: false })).toBe(false);
    expect(phoneGateOpen({ resultShown: false, hasLead: true })).toBe(false);
  });
  it('closes while a new try runs (the result is hidden then) and for no result', () => {
    expect(phoneGateOpen({ resultShown: resultShown('generating', true), hasLead: false })).toBe(false);
    expect(phoneGateOpen({ resultShown: resultShown('result', true), hasLead: false })).toBe(true);
    expect(phoneGateOpen({ resultShown: resultShown('idle', false), hasLead: false })).toBe(false);
  });
});

/* ───────────── the pxScale DPI equivalence ───────────── */

/** What the server's preview maker does to a print file of `w` x `h` (area cap 512², long side 1600), never upscaling. */
function previewSize(w: number, h: number): { w: number; h: number } {
  const s = Math.min(1, Math.sqrt(262_144 / (w * h)), 1600 / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}
const png = (w: number, h: number, extra: Partial<DesignSource> = {}): Pick<DesignSource, 'kind' | 'pxWidth' | 'pxHeight' | 'trim'> => ({
  kind: 'png',
  pxWidth: w,
  pxHeight: h,
  ...extra,
});
const specOf = (shape: StickerSpec['shape'], widthUm: number, heightUm: number): StickerSpec => ({ shape, widthUm, heightUm });

describe('scaleDesignPx keeps DPI, accepted size and drift as with the full file', () => {
  it('is the same object for no scale, 1, or a junk scale', () => {
    const d = png(100, 50);
    expect(scaleDesignPx(d, undefined)).toBe(d);
    expect(scaleDesignPx(d, 1)).toBe(d);
    expect(scaleDesignPx(d, 0)).toBe(d);
    expect(scaleDesignPx(d, Number.NaN)).toBe(d);
  });

  it('leaves trim in preview-file coordinates (it describes a box of the preview file)', () => {
    const d = png(300, 200, { trim: { left: 10, top: 5, width: 300, height: 200 } });
    expect(scaleDesignPx(d, 2).trim).toEqual({ left: 10, top: 5, width: 300, height: 200 });
  });

  const cases: { name: string; shape: StickerSpec['shape']; full: [number, number]; spec: StickerSpec }[] = [
    { name: 'a square circle', shape: 'circle', full: [2048, 2048], spec: specOf('circle', 60_000, 60_000) },
    { name: 'a 10:1 rectangle', shape: 'rect', full: [3000, 300], spec: specOf('rect', 180_000, 18_000) },
    { name: 'an odd-sized rectangle', shape: 'rect', full: [2731, 1367], spec: specOf('rect', 90_000, 45_000) },
    { name: 'a tall rectangle', shape: 'rect', full: [800, 2400], spec: specOf('rect', 40_000, 120_000) },
    { name: 'a small file that is not scaled down', shape: 'rect', full: [400, 300], spec: specOf('rect', 80_000, 60_000) },
  ];
  for (const c of cases) {
    it(`${c.name}: the preview scaled by pxScale gives the full file's DPI (within rounding)`, () => {
      const [fw, fh] = c.full;
      const p = previewSize(fw, fh);
      const pxScale = fw / p.w; // the hook: res.pxWidth / the preview's width read from its PNG header
      const scaled = scaleDesignPx(png(p.w, p.h), pxScale);
      expect(scaled.pxWidth).toBe(fw);
      expect(Math.abs(scaled.pxHeight - fh)).toBeLessThanOrEqual(Math.ceil(pxScale));
      const fullDpi = dpiFor(png(fw, fh), c.spec)!;
      const previewDpi = dpiFor(scaled, c.spec)!;
      expect(Math.abs(fullDpi - previewDpi)).toBeLessThanOrEqual(1);
      // The unscaled preview would have shown a much lower DPI: the scale is what keeps the warning honest.
      if (pxScale > 1.5) expect(dpiFor(png(p.w, p.h), c.spec)!).toBeLessThan(fullDpi);
      // The stretched DPI (worse of the two axes) agrees too.
      const stretchSpec = specOf(c.shape, c.spec.widthUm, c.spec.heightUm * 0.8);
      expect(Math.abs(dpiForStretched(png(fw, fh), stretchSpec)! - dpiForStretched(scaled, stretchSpec)!)).toBeLessThanOrEqual(1);
    });

    it(`${c.name}: the accepted size and the ratio drift check agree with the full file`, () => {
      const [fw, fh] = c.full;
      const p = previewSize(fw, fh);
      const scaled = scaleDesignPx(png(p.w, p.h), fw / p.w);
      const typed = { widthUm: c.spec.widthUm, heightUm: c.spec.heightUm };
      const a = aiAcceptedSize(c.shape, typed, fw / fh);
      const b = aiAcceptedSize(c.shape, typed, scaled.pxWidth / scaled.pxHeight);
      expect(Math.abs(a.widthUm - b.widthUm) / a.widthUm).toBeLessThan(0.005);
      expect(Math.abs(a.heightUm - b.heightUm) / a.heightUm).toBeLessThan(0.005);
      expect(aiSizeDrifted(typed, scaled.pxWidth / scaled.pxHeight)).toBe(aiSizeDrifted(typed, fw / fh));
    });
  }

  it('a custom shape with a trim: the trimmed box is scaled, DPI follows the trimmed width', () => {
    // The print file is a 2048 canvas whose artwork box is 1830 x 1710; the preview is the 512 canvas with a 458 x 428 box.
    const full = png(1830, 1710, { trim: { left: 100, top: 169, width: 1830, height: 1710 } });
    const preview = png(458, 428, { trim: { left: 25, top: 42, width: 458, height: 428 } });
    const pxScale = 2048 / 512;
    const scaled = scaleDesignPx(preview, pxScale);
    const spec = specOf('custom', 55_000, 51_000);
    expect(Math.abs(dpiFor(full, spec)! - dpiFor(scaled, spec)!)).toBeLessThanOrEqual(1);
    expect(Math.abs(scaled.pxWidth - 1830)).toBeLessThanOrEqual(4);
    expect(Math.abs(scaled.pxHeight - 1710)).toBeLessThanOrEqual(4);
  });
});

/* ───────────── the draft ───────────── */

describe('restoredState (protected design)', () => {
  it('keeps aiProtected and a usable aiPxScale', () => {
    const r = restoredState({ aiUploadId: 'u', aiFileId: 'f', fileId: 'f', aiProtected: true, aiPxScale: 3.9 });
    expect(r.aiProtected).toBe(true);
    expect(r.aiPxScale).toBe(3.9);
  });
  it('an old draft has neither key', () => {
    const r = restoredState({ aiUploadId: 'u', aiFileId: 'f', fileId: 'f' });
    expect('aiProtected' in r).toBe(false);
    expect('aiPxScale' in r).toBe(false);
  });
  it('junk is dropped: only an explicit true counts, and the factor must be 1..64', () => {
    for (const bad of [false, 'true', 1, null, {}]) expect('aiProtected' in restoredState({ aiProtected: bad as never })).toBe(false);
    expect('aiPxScale' in restoredState({ aiPxScale: 2 })).toBe(false); // no flag, no factor
    for (const bad of [0, 0.5, -3, 65, Number.NaN, Infinity, '2' as never, null as never]) {
      const r = restoredState({ aiProtected: true, aiPxScale: bad as number });
      expect(r.aiProtected).toBe(true);
      expect('aiPxScale' in r).toBe(false);
    }
  });
});

/* ───────────── the order flow never uploads the preview ───────────── */

const okOrder: OrderResponse = { ok: true, orderId: 'o1', displayNo: 'EP-1', summary: {} as never, whatsappUrl: '', notified: { telegram: 'sent' } };
const okUpload = (id: string): UploadResponse => ({ ok: true, uploadId: id, kind: 'png', bytes: 1 });
const previewFile = new File(['preview'], 'ai-design.png', { type: 'image/png', lastModified: 5 });

const base = (over: Partial<SubmitInput> = {}): SubmitInput => ({
  design: { kind: 'png', file: previewFile } as never,
  spec: { shape: 'rect', corners: 'rounded', widthUm: 60_000, heightUm: 30_000 },
  material: 'plastic',
  stickers: 1050,
  sheets: 20,
  customer: { phone: '9647701234567', governorate: 'بغداد', district: 'x', landmark: 'y' },
  protectedAi: true,
  ...over,
});
function deps(over: Partial<FlowDeps> = {}): FlowDeps {
  return {
    upload: vi.fn(async () => okUpload('should-never-happen')),
    postOrder: vi.fn(async () => okOrder),
    rasterise: vi.fn(async () => new Blob(['jpg'])),
    onPhase: vi.fn(),
    onProgress: vi.fn(),
    targetDpi: 300,
    maxUploadMb: 15,
    remember: vi.fn(),
    ...over,
  };
}
const missing = { ok: false as const, error: 'upload_missing' as const, message: '' };
const expiredText = builder.ai.errors.design_expired;

describe('submitOrderFlow with a protected AI design', () => {
  it('orders the accepted upload and uploads nothing', async () => {
    const d = deps();
    const ctx: AttemptContext = { orderId: 'o', rastered: false, uploadId: 'ai-up', seeded: true };
    const r = await submitOrderFlow(base(), ctx, d);
    expect(r.kind).toBe('ok');
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.postOrder).toHaveBeenCalledWith(expect.objectContaining({ uploadId: 'ai-up' }));
  });

  it('with no upload id known it stops with design_expired and uploads nothing', async () => {
    const d = deps();
    const r = await submitOrderFlow(base(), { orderId: 'o', rastered: false }, d);
    expect(r).toEqual({ kind: 'error', code: 'design_expired', message: expiredText });
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.postOrder).not.toHaveBeenCalled();
  });

  it('upload_missing on the accepted upload is design_expired, never a re-upload of the preview', async () => {
    const d = deps({ postOrder: vi.fn(async () => missing) });
    const ctx: AttemptContext = { orderId: 'o', rastered: false, uploadId: 'ai-up', seeded: true };
    const r = await submitOrderFlow(base(), ctx, d);
    expect(r).toEqual({ kind: 'error', code: 'design_expired', message: expiredText });
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.postOrder).toHaveBeenCalledTimes(1);
  });

  it('a stored attempt restored as seeded does not re-upload either', async () => {
    // What a reload brings back: resolveAttempt gives the stored upload id with seeded = true.
    const input = base();
    const fp = attemptFingerprint(input, 'ai-up');
    const ctx = resolveAttempt({
      kept: null,
      stored: { orderId: 'stored-id', fingerprint: fp.order, uploadId: 'ai-up' },
      fp,
      seedUploadId: 'ai-up',
      newId: () => 'new',
    });
    expect(ctx).toMatchObject({ orderId: 'stored-id', uploadId: 'ai-up', seeded: true });
    const d = deps({ postOrder: vi.fn(async () => missing) });
    const r = await submitOrderFlow(input, ctx, d);
    expect(r).toMatchObject({ kind: 'error', code: 'design_expired' });
    expect(d.upload).not.toHaveBeenCalled();
  });

  it('the server guard answer design_expired shows the same message', async () => {
    const d = deps({ postOrder: vi.fn(async () => ({ ok: false, error: 'design_expired', message: 'x' }) as unknown as OrderResponse) });
    const r = await submitOrderFlow(base(), { orderId: 'o', rastered: false, uploadId: 'ai-up', seeded: true }, d);
    expect(r).toEqual({ kind: 'error', code: 'design_expired', message: expiredText });
  });

  it('never rasterises (needs_raster) or uploads a JPEG of the preview', async () => {
    const d = deps({ postOrder: vi.fn(async () => ({ ok: false, error: 'needs_raster', message: '' }) as OrderResponse) });
    const r = await submitOrderFlow(base({ design: { kind: 'pdf', file: previewFile } as never }), { orderId: 'o', rastered: false, uploadId: 'ai-up', seeded: true }, d);
    expect(r.kind).toBe('error');
    expect(d.rasterise).not.toHaveBeenCalled();
    expect(d.upload).not.toHaveBeenCalled();
  });

  describe('stretched', () => {
    const stretching = (prepareProtected?: () => Promise<StretchIdResult>): Partial<SubmitInput> => ({
      stretch: { widthUm: 60_000, heightUm: 30_000, prepare: vi.fn(async () => previewFile), ...(prepareProtected ? { prepareProtected } : {}) },
      aiUploadId: 'ai-up',
    });

    it('asks the server for the stretched upload, orders it with the AI upload named, and uploads no file', async () => {
      const prepareProtected = vi.fn(async (): Promise<StretchIdResult> => ({ ok: true, uploadId: 'stretched-1' }));
      const d = deps();
      const ctx: AttemptContext = { orderId: 'o', rastered: false };
      const r = await submitOrderFlow(base(stretching(prepareProtected)), ctx, d);
      expect(r.kind).toBe('ok');
      expect(prepareProtected).toHaveBeenCalledTimes(1);
      expect(d.upload).not.toHaveBeenCalled();
      expect(d.postOrder).toHaveBeenCalledWith(expect.objectContaining({ uploadId: 'stretched-1', aiUploadId: 'ai-up' }));
      expect(ctx.rastered).toBe(true);
      expect(ctx.uploadId).toBe('stretched-1');
      expect(d.remember).toHaveBeenCalledWith(ctx); // saved for a retry after a reload
    });

    it('a stretch the server cannot make from a missing design is design_expired', async () => {
      const d = deps();
      const r = await submitOrderFlow(base(stretching(async () => ({ ok: false, error: 'upload_missing' }))), { orderId: 'o', rastered: false }, d);
      expect(r).toEqual({ kind: 'error', code: 'design_expired', message: expiredText });
      expect(d.upload).not.toHaveBeenCalled();
      expect(d.postOrder).not.toHaveBeenCalled();
    });

    it('a stretch that cannot be asked for (no print file known) stops without uploading the preview', async () => {
      const d = deps();
      const r = await submitOrderFlow(base({ stretch: { widthUm: 1, heightUm: 1, prepare: async () => previewFile } }), { orderId: 'o', rastered: false }, d);
      expect(r).toMatchObject({ kind: 'error', code: 'design_expired' });
      expect(d.upload).not.toHaveBeenCalled();
    });

    it('a rate limit or a server failure of the stretch route is not design_expired', async () => {
      const limited = await submitOrderFlow(base(stretching(async () => ({ ok: false, error: 'rate_limited' }))), { orderId: 'o', rastered: false }, deps());
      expect(limited).toMatchObject({ kind: 'error', code: 'rate_limited' });
      const failed = await submitOrderFlow(base(stretching(async () => ({ ok: false, error: 'failed' }))), { orderId: 'o', rastered: false }, deps());
      expect(failed.kind).toBe('degraded');
    });

    it('when the stretched upload is gone it is made again once from the original, then ordered', async () => {
      const prepareProtected = vi.fn(async (): Promise<StretchIdResult> => ({ ok: true, uploadId: 'stretched-2' }));
      const postOrder = vi.fn<FlowDeps['postOrder']>().mockResolvedValueOnce(missing).mockResolvedValueOnce(okOrder);
      const d = deps({ postOrder });
      const ctx: AttemptContext = { orderId: 'o', rastered: true, uploadId: 'stretched-1', seeded: true };
      const r = await submitOrderFlow(base(stretching(prepareProtected)), ctx, d);
      expect(r.kind).toBe('ok');
      expect(prepareProtected).toHaveBeenCalledTimes(1);
      expect(postOrder.mock.calls[1][0].uploadId).toBe('stretched-2');
      expect(d.upload).not.toHaveBeenCalled();
    });

    it('when even the original is gone (the second answer is upload_missing again) it is design_expired', async () => {
      const prepareProtected = vi.fn(async (): Promise<StretchIdResult> => ({ ok: true, uploadId: 'stretched-2' }));
      const d = deps({ postOrder: vi.fn(async () => missing) });
      const ctx: AttemptContext = { orderId: 'o', rastered: true, uploadId: 'stretched-1', seeded: true };
      const r = await submitOrderFlow(base(stretching(prepareProtected)), ctx, d);
      expect(r).toMatchObject({ kind: 'error', code: 'design_expired' });
      expect(d.upload).not.toHaveBeenCalled();
      expect(prepareProtected).toHaveBeenCalledTimes(1);
    });
  });
});

describe('a design that is not protected is unchanged', () => {
  it('still uploads its file, and re-uploads a seeded upload that is gone', async () => {
    const d = deps({
      upload: vi.fn(async () => okUpload('fresh')),
      postOrder: vi.fn<FlowDeps['postOrder']>().mockResolvedValueOnce(missing).mockResolvedValueOnce(okOrder),
    });
    const input = base();
    delete (input as { protectedAi?: true }).protectedAi;
    const r = await submitOrderFlow(input, { orderId: 'o', rastered: false, uploadId: 'gone', seeded: true }, d);
    expect(r.kind).toBe('ok');
    expect(d.upload).toHaveBeenCalledTimes(1);
  });
});

describe('stretchSubmit for a protected design', () => {
  const spec = specOf('rect', 60_000, 30_000);
  const prepare = async () => previewFile;
  const prepareProtected = async (): Promise<StretchIdResult> => ({ ok: true, uploadId: 's' });

  it('not stretched: only marks the order protected, the seed stays', () => {
    expect(stretchSubmit({ stretch: false, spec, seed: 'ai-up', prepare, protectedAi: true, prepareProtected })).toEqual({
      add: { protectedAi: true },
      seed: 'ai-up',
    });
  });
  it('not protected: exactly what it was', () => {
    expect(stretchSubmit({ stretch: false, spec, seed: 'ai-up', prepare })).toEqual({ add: {}, seed: 'ai-up' });
    const stretched = stretchSubmit({ stretch: true, spec, seed: 'ai-up', prepare });
    expect(stretched.seed).toBeUndefined();
    expect(stretched.add.aiUploadId).toBe('ai-up');
    expect(stretched.add.stretch && 'prepareProtected' in stretched.add.stretch).toBe(false);
    expect('protectedAi' in stretched.add).toBe(false);
  });
  it('stretched: the server stretch is wired, the AI upload is named, and the seed is not reused', () => {
    const plan = stretchSubmit({ stretch: true, spec, seed: 'ai-up', prepare, protectedAi: true, prepareProtected });
    expect(plan.seed).toBeUndefined();
    expect(plan.add.protectedAi).toBe(true);
    expect(plan.add.aiUploadId).toBe('ai-up');
    expect(plan.add.stretch?.prepareProtected).toBe(prepareProtected);
  });
  it('stretched with no print file known: no server stretch is offered', () => {
    const plan = stretchSubmit({ stretch: true, spec, seed: undefined, prepare, protectedAi: true, prepareProtected });
    expect(plan.add.stretch && 'prepareProtected' in plan.add.stretch).toBe(false);
  });

  it('the seed of a restored protected design is still the accepted upload while the file is the same', () => {
    expect(seedUploadId({ aiUploadId: 'ai-up', aiFileId: 'f', fileId: 'f' })).toBe('ai-up');
  });
});

/* ───────────── POST /api/design/stretch from the browser ───────────── */

describe('postProtectedStretch', () => {
  const reply = (status: number, body: unknown) => vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
  const call = (fetchMock: ReturnType<typeof vi.fn>) => {
    vi.stubGlobal('fetch', fetchMock);
    return postProtectedStretch({ uploadId: 'ai-up', shape: 'custom', widthUm: 60_000, heightUm: 30_000 });
  };

  it('posts the ai upload id and the ordered size, and returns the new upload id', async () => {
    const f = reply(200, { ok: true, uploadId: 'new-1' });
    await expect(call(f)).resolves.toEqual({ ok: true, uploadId: 'new-1' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/design/stretch');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ uploadId: 'ai-up', shape: 'custom', widthUm: 60_000, heightUm: 30_000 });
    vi.unstubAllGlobals();
  });
  it('maps 404 / upload_missing, 429 and anything else', async () => {
    await expect(call(reply(404, { ok: false, error: 'upload_missing' }))).resolves.toEqual({ ok: false, error: 'upload_missing' });
    await expect(call(reply(404, 'not json'))).resolves.toEqual({ ok: false, error: 'upload_missing' });
    await expect(call(reply(429, { ok: false, error: 'rate_limited' }))).resolves.toEqual({ ok: false, error: 'rate_limited' });
    await expect(call(reply(500, { ok: false, error: 'boom' }))).resolves.toEqual({ ok: false, error: 'failed' });
    await expect(call(reply(200, { ok: true }))).resolves.toEqual({ ok: false, error: 'failed' });
    await expect(call(reply(502, 'bad gateway'))).resolves.toEqual({ ok: false, error: 'failed' });
    vi.unstubAllGlobals();
  });
});

describe('the lead prefill', () => {
  it('the local format the checkout field is filled with reads back as the same phone', () => {
    for (const lead of ['9647701234567', '9647801112233', '9647501234567', '9647901234567']) {
      expect(normalisePhone(formatPhoneLocal(lead))).toBe(lead);
    }
  });
});
