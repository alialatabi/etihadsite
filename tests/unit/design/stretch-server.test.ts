/**
 * stretchDesignPng (src/lib/design/stretch.server.ts) must size the picture exactly like the browser's stretchedUpload
 * (src/lib/design/stretch.client.ts): the same inputs give the same pixel size, the same alpha and the same trim.
 * The browser APIs are replaced by ./browser-mock.ts (sharp underneath), as in stretch-client.test.ts.
 */
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALPHA_THRESHOLD, alphaBoundingBox } from '@/lib/design/pixels';
import type { DesignSource, PixelBox, Shape, StickerSpec } from '@/lib/types';

vi.mock('@/lib/design/decode.client', () => ({ rasterisePdfPage: vi.fn(), MAX_CANVAS_SIDE: 12000 }));

import { stretchedUpload } from '@/lib/design/stretch.client';
import { STRETCH_MAX_BYTES, stretchDesignPng } from '@/lib/design/stretch.server';
import { installBrowserMock, type BrowserMock } from './browser-mock';

type Px = readonly [number, number, number, number];
const RED: Px = [255, 0, 0, 255];
const BLUE: Px = [0, 0, 255, 255];
const FAINT: Px = [0, 255, 0, 5]; // a green frame at alpha 5: under ALPHA_THRESHOLD, so not content
const CLEAR: Px = [0, 0, 0, 0];
const MB = 1024 * 1024;

function rawPixels(w: number, h: number, paint: (x: number, y: number) => Px): Buffer {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(paint(x, y), (y * w + x) * 4);
  return data;
}
async function png(w: number, h: number, paint: (x: number, y: number) => Px): Promise<Uint8Array> {
  return new Uint8Array(await sharp(rawPixels(w, h, paint), { raw: { width: w, height: h, channels: 4 } }).png().toBuffer());
}
async function jpeg(w: number, h: number, paint: (x: number, y: number) => Px): Promise<Uint8Array> {
  return new Uint8Array(await sharp(rawPixels(w, h, paint), { raw: { width: w, height: h, channels: 4 } }).removeAlpha().jpeg({ quality: 100 }).toBuffer());
}

async function dims(bytes: Uint8Array | Buffer) {
  const m = await sharp(Buffer.from(bytes)).metadata();
  return [m.width, m.height];
}
async function pixels(bytes: Uint8Array | Buffer) {
  const out = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: out.info.width, height: out.info.height, at: (x: number, y: number) => [...out.data.subarray((y * out.info.width + x) * 4, (y * out.info.width + x) * 4 + 4)] };
}

/** What the browser makes for the same design and ordered size: its pixel size and file. */
async function clientResult(bytes: Uint8Array, kind: 'png' | 'jpeg', spec: StickerSpec) {
  const meta = await sharp(Buffer.from(bytes)).metadata();
  const { data, info } = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const trim: PixelBox | null = spec.shape === 'custom' ? alphaBoundingBox(data, info.width, info.height, ALPHA_THRESHOLD) : null;
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) hasAlpha = true;
  const d: DesignSource = {
    kind,
    file: new File([new Uint8Array(bytes)], `d.${kind === 'jpeg' ? 'jpg' : 'png'}`, { type: kind === 'jpeg' ? 'image/jpeg' : 'image/png' }),
    pxWidth: trim ? trim.width : (meta.width as number),
    pxHeight: trim ? trim.height : (meta.height as number),
    hasAlpha,
    previewUrl: 'blob:preview',
    ...(trim ? { trim } : {}),
  };
  const file = await stretchedUpload(d, spec, 15 * MB);
  return { file, dims: await dims(new Uint8Array(await file.arrayBuffer())) };
}

const spec = (shape: Shape, wMm: number, hMm: number): StickerSpec =>
  shape === 'custom' ? { shape, widthUm: wMm * 1000, heightUm: hMm * 1000 } : { shape, corners: 'sharp', widthUm: wMm * 1000, heightUm: hMm * 1000 };

let mock: BrowserMock;
beforeEach(() => {
  mock = installBrowserMock();
});
afterEach(() => mock.restore());

/** The die-cut test picture: a 40 x 20 box at (10, 5) that is red with a transparent hole, a green frame, a clear margin. */
const shapePaint = (x: number, y: number): Px => {
  if (x >= 10 && x < 50 && y >= 5 && y < 25) return x >= 20 && x < 30 && y >= 10 && y < 15 ? CLEAR : RED;
  return x >= 60 || y >= 40 ? CLEAR : FAINT;
};

describe('stretchDesignPng sizes like stretchedUpload', () => {
  const cases: { name: string; make: () => Promise<Uint8Array>; kind: 'png' | 'jpeg'; shape: Shape; wMm: number; hMm: number }[] = [
    { name: 'a 2:1 JPEG ordered 1:1 (the height grows)', make: () => jpeg(100, 50, (_x, y) => (y < 25 ? RED : BLUE)), kind: 'jpeg', shape: 'rect', wMm: 30, hMm: 30 },
    { name: 'a 1:1 JPEG ordered 2:1 (the width grows)', make: () => jpeg(40, 40, () => RED), kind: 'jpeg', shape: 'rect', wMm: 80, hMm: 40 },
    { name: 'a rectangle PNG with transparency', make: () => png(20, 20, (x) => (x < 10 ? RED : CLEAR)), kind: 'png', shape: 'rect', wMm: 40, hMm: 20 },
    { name: 'a die-cut shape drawn from its alpha box', make: () => png(100, 50, shapePaint), kind: 'png', shape: 'custom', wMm: 20, hMm: 40 },
    { name: 'a very wide order', make: () => jpeg(300, 100, () => RED), kind: 'jpeg', shape: 'rect', wMm: 400, hMm: 5 },
    // 300 x 100 ordered 200:1 wants 20000 x 100: the 12000 px side limit (MAX_CANVAS_SIDE in decode.client.ts) shrinks both sides together.
    { name: 'an order that hits the canvas side limit', make: () => jpeg(300, 100, () => RED), kind: 'jpeg', shape: 'rect', wMm: 400, hMm: 2 },
  ];

  for (const c of cases) {
    it(c.name, async () => {
      const bytes = await c.make();
      const s = spec(c.shape, c.wMm, c.hMm);
      const client = await clientResult(bytes, c.kind, s);
      const server = await stretchDesignPng(bytes, { shape: c.shape, widthUm: s.widthUm, heightUm: s.heightUm });
      if (!server.ok) throw new Error('expected ok');
      expect([server.width, server.height]).toEqual(client.dims);
      expect(await dims(server.png)).toEqual(client.dims);
      if (c.name.includes('side limit')) expect(Math.max(...client.dims.map(Number))).toBe(12000);
    });
  }
});

describe('stretchDesignPng output', () => {
  it('a die-cut shape keeps its alpha, leaves the frame out and is a PNG', async () => {
    const out = await stretchDesignPng(await png(100, 50, shapePaint), { shape: 'custom', widthUm: 20_000, heightUm: 40_000 });
    if (!out.ok) throw new Error('expected ok');
    expect([out.width, out.height]).toEqual([40, 80]);
    const p = await pixels(out.png);
    expect(p.at(20, 10)).toEqual([255, 0, 0, 255]);
    expect(p.at(15, 30)[3]).toBe(0); // the hole stays transparent
    for (const [x, y] of [[0, 0], [39, 0], [0, 79], [39, 79]]) expect(p.at(x, y)[1]).toBeLessThan(10);
    expect((await sharp(out.png).metadata()).format).toBe('png');
  });

  it('an opaque rectangle comes out opaque', async () => {
    const out = await stretchDesignPng(await jpeg(40, 40, () => RED), { shape: 'rect', widthUm: 80_000, heightUm: 40_000 });
    if (!out.ok) throw new Error('expected ok');
    expect((await sharp(out.png).metadata()).hasAlpha).toBe(false);
    expect([out.width, out.height]).toEqual([80, 40]);
  });

  it('a file over the byte limit is made smaller with the ratio kept; one that cannot fit is too_large', async () => {
    // Noise does not compress, so a small limit forces the shrink loop.
    let seed = 7;
    const noise = (): Px => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return [seed & 255, (seed >> 8) & 255, (seed >> 16) & 255, 255];
    };
    const bytes = await png(120, 120, noise);
    const full = await stretchDesignPng(bytes, { shape: 'rect', widthUm: 60_000, heightUm: 30_000, maxBytes: STRETCH_MAX_BYTES });
    if (!full.ok) throw new Error('expected ok');
    expect([full.width, full.height]).toEqual([240, 120]);
    const limit = Math.floor(full.png.byteLength / 3);
    const small = await stretchDesignPng(bytes, { shape: 'rect', widthUm: 60_000, heightUm: 30_000, maxBytes: limit });
    if (!small.ok) throw new Error('expected ok');
    expect(small.width).toBeLessThan(240);
    expect(Math.abs(small.width / small.height - 2)).toBeLessThan(0.05);
    expect(small.png.byteLength).toBeLessThanOrEqual(limit);
    expect(await stretchDesignPng(bytes, { shape: 'rect', widthUm: 60_000, heightUm: 30_000, maxBytes: 10 })).toEqual({ ok: false, error: 'too_large' });
  });

  it('junk bytes are corrupt, not a throw', async () => {
    expect(await stretchDesignPng(new Uint8Array([1, 2, 3]), { shape: 'rect', widthUm: 10_000, heightUm: 10_000 })).toEqual({ ok: false, error: 'corrupt' });
  });
});
