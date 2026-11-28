/** A stretched design (size step, lock open): what is uploaded, what identifies the order, and the AI «ordered» id. */
import { describe, expect, it, vi } from 'vitest';
import { attemptFingerprint, resolveAttempt, type KeptAttempt } from '@/components/builder/submitAttempt';
import { submitOrderFlow, type AttemptContext, type FlowDeps, type SubmitInput } from '@/components/builder/submitFlow';
import { seedUploadId } from '@/components/builder/logic';
import type { OrderResponse, UploadResponse } from '@/lib/types';

const okOrder: OrderResponse = {
  ok: true,
  orderId: 'o1',
  displayNo: 'EP-251107-AB3C',
  summary: {} as never,
  whatsappUrl: '',
  notified: { telegram: 'sent' },
};
const okUpload = (id: string): UploadResponse => ({ ok: true, uploadId: id, kind: 'png', bytes: 1 });

const original = new File(['orig'], 'logo.png', { type: 'image/png', lastModified: 1000 });
const stretchedFile = new File(['stretched'], 'logo.jpg', { type: 'image/jpeg' });

const base = (over: Partial<SubmitInput> = {}): SubmitInput => ({
  design: { kind: 'png', file: original } as never,
  spec: { shape: 'rect', corners: 'rounded', widthUm: 60_000, heightUm: 30_000 },
  material: 'plastic',
  stickers: 1050,
  sheets: 20,
  customer: { phone: '9647701234567', governorate: 'بغداد', district: 'x', landmark: 'y' },
  ...over,
});
const stretching = (prepare = vi.fn(async () => stretchedFile), size = { widthUm: 60_000, heightUm: 30_000 }): Partial<SubmitInput> => ({
  stretch: { ...size, prepare },
});

function deps(over: Partial<FlowDeps> = {}): FlowDeps {
  return {
    upload: vi.fn(async () => okUpload('u1')),
    postOrder: vi.fn(async () => okOrder),
    rasterise: vi.fn(async () => new Blob(['jpg'])),
    onPhase: vi.fn(),
    onProgress: vi.fn(),
    targetDpi: 300,
    maxUploadMb: 15,
    ...over,
  };
}

describe('submitOrderFlow with a stretched design', () => {
  it('uploads the stretched file, not the original, and marks the upload like a rasterised one', async () => {
    const prepare = vi.fn(async () => stretchedFile);
    const d = deps();
    const ctx: AttemptContext = { orderId: 'id-1', rastered: false };
    const r = await submitOrderFlow(base(stretching(prepare)), ctx, d);
    expect(r.kind).toBe('ok');
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(d.upload).toHaveBeenCalledTimes(1);
    expect((d.upload as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(stretchedFile);
    expect(ctx.rastered).toBe(true);
    expect(ctx.uploadId).toBe('u1');
  });

  it('an order without a stretch uploads the file itself and prepares nothing', async () => {
    const d = deps();
    const ctx: AttemptContext = { orderId: 'id-1', rastered: false };
    await submitOrderFlow(base(), ctx, d);
    expect((d.upload as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(original);
    expect(ctx.rastered).toBe(false);
    const body = (d.postOrder as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect('aiUploadId' in body).toBe(false); // the request is exactly what it was
  });

  it('sends the AI generation id only for a stretched AI design', async () => {
    const d = deps();
    await submitOrderFlow(base({ ...stretching(), aiUploadId: 'ai-upload-1' }), { orderId: 'id-1', rastered: false }, d);
    expect((d.postOrder as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({ uploadId: 'u1', aiUploadId: 'ai-upload-1' });
  });

  it('a finished upload is reused: nothing is prepared again on a retry', async () => {
    const prepare = vi.fn(async () => stretchedFile);
    const d = deps();
    await submitOrderFlow(base(stretching(prepare)), { orderId: 'id-1', uploadId: 'u9', rastered: true, seeded: true }, d);
    expect(prepare).not.toHaveBeenCalled();
    expect(d.upload).not.toHaveBeenCalled();
    expect((d.postOrder as ReturnType<typeof vi.fn>).mock.calls[0][0].uploadId).toBe('u9');
  });

  it('a purged upload is replaced by the stretched file, never the original', async () => {
    const postOrder = vi
      .fn<FlowDeps['postOrder']>()
      .mockResolvedValueOnce({ ok: false, error: 'upload_missing', message: '' })
      .mockResolvedValueOnce(okOrder);
    const upload = vi.fn<FlowDeps['upload']>().mockResolvedValueOnce(okUpload('u2'));
    const prepare = vi.fn(async () => stretchedFile);
    const ctx: AttemptContext = { orderId: 'id-1', uploadId: 'gone', rastered: true, seeded: true };
    const r = await submitOrderFlow(base(stretching(prepare)), ctx, deps({ postOrder, upload }));
    expect(r.kind).toBe('ok');
    expect(upload.mock.calls[0][0]).toBe(stretchedFile);
    expect(ctx.rastered).toBe(true);
    expect(postOrder.mock.calls[1][0].uploadId).toBe('u2');
  });

  it('a stretched PDF is never rasterised a second time (its upload already is a picture)', async () => {
    const postOrder = vi.fn<FlowDeps['postOrder']>().mockResolvedValue({ ok: false, error: 'needs_raster', message: '' });
    const d = deps({ postOrder });
    const pdf = base({ design: { kind: 'pdf', file: new File(['x'], 'a.pdf', { type: 'application/pdf' }) } as never, ...stretching() });
    const r = await submitOrderFlow(pdf, { orderId: 'id-1', rastered: false }, d);
    expect(d.rasterise).not.toHaveBeenCalled();
    expect(r.kind).toBe('error');
  });

  it('a stretch that cannot be made degrades to the fallback screen', async () => {
    const prepare = vi.fn(async () => {
      throw new Error('over the upload limit');
    });
    const r = await submitOrderFlow(base(stretching(prepare)), { orderId: 'id-1', rastered: false }, deps());
    expect(r.kind).toBe('degraded');
  });
});

describe('attemptFingerprint with a stretch', () => {
  it('a plain order has exactly the strings it always had (no stretch key)', () => {
    const plain = attemptFingerprint(base());
    expect(plain.design).toBe(JSON.stringify(['logo.png', 4, 1000, null]));
  });

  it('keeps the original file as the identity: the same order has the same strings on every attempt', () => {
    const a = attemptFingerprint(base(stretching()));
    const b = attemptFingerprint(base(stretching(vi.fn(async () => new File(['other'], 'x.jpg')))));
    expect(a).toEqual(b);
  });

  it('a stretch, and the size it is made for, are part of what the upload is for', () => {
    const plain = attemptFingerprint(base());
    const s1 = attemptFingerprint(base(stretching()));
    const s2 = attemptFingerprint(base({ ...stretching(undefined, { widthUm: 60_000, heightUm: 40_000 }), spec: { shape: 'rect', corners: 'rounded', widthUm: 60_000, heightUm: 40_000 } }));
    expect(s1.design).not.toBe(plain.design);
    expect(s2.design).not.toBe(s1.design);
  });
});

describe('resolveAttempt with a stretch', () => {
  let n = 0;
  const newId = () => `new${++n}`;
  const keptOf = (ctx: AttemptContext, i: SubmitInput): KeptAttempt => ({ ctx, fp: attemptFingerprint(i) });

  it('the same stretched order keeps its id and its finished upload', () => {
    const i = base(stretching());
    const ctx: AttemptContext = { orderId: 'old', uploadId: 'u1', rastered: true };
    expect(resolveAttempt({ kept: keptOf(ctx, i), stored: null, fp: attemptFingerprint(i), newId })).toBe(ctx);
  });

  it('a stretched upload is not reused once the size changed', () => {
    const before = base(stretching());
    const ctx: AttemptContext = { orderId: 'old', uploadId: 'u1', rastered: true };
    const after = base({ ...stretching(undefined, { widthUm: 60_000, heightUm: 40_000 }), spec: { shape: 'rect', corners: 'rounded', widthUm: 60_000, heightUm: 40_000 } });
    const next = resolveAttempt({ kept: keptOf(ctx, before), stored: null, fp: attemptFingerprint(after), newId });
    expect(next.orderId).not.toBe('old');
    expect(next.uploadId).toBeUndefined();
  });

  it('an upload of the original file is not reused for a stretched order of the same file (and the other way round)', () => {
    const plain = base();
    const plainCtx: AttemptContext = { orderId: 'old', uploadId: 'orig-up', rastered: false };
    const stretchedOrder = base({ ...stretching(), spec: { shape: 'rect', corners: 'rounded', widthUm: 60_000, heightUm: 30_000 } });
    expect(resolveAttempt({ kept: keptOf(plainCtx, plain), stored: null, fp: attemptFingerprint(stretchedOrder), newId }).uploadId).toBeUndefined();

    const stretchedCtx: AttemptContext = { orderId: 'old2', uploadId: 'str-up', rastered: true };
    expect(resolveAttempt({ kept: keptOf(stretchedCtx, stretchedOrder), stored: null, fp: attemptFingerprint(plain), newId }).uploadId).toBeUndefined();
  });
});

describe('the accepted AI upload and a stretch', () => {
  it('seedUploadId still names the AI upload; the builder passes it as aiUploadId, never as the seed, when stretched', () => {
    const seed = seedUploadId({ aiUploadId: 'ai-1', aiFileId: 'f1', fileId: 'f1' });
    expect(seed).toBe('ai-1');
    const input = base({ ...stretching(), aiUploadId: seed });
    // no seed is given when stretching: the context starts without an upload and the stretched file is sent
    const ctx = resolveAttempt({ kept: null, stored: null, fp: attemptFingerprint(input), seedUploadId: undefined, newId: () => 'fresh' });
    expect(ctx.uploadId).toBeUndefined();
    expect(ctx.seeded).toBeUndefined();
  });
});
