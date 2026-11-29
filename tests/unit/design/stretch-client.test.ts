/**
 * stretchedUpload (src/lib/design/stretch.client.ts): the design drawn at the ordered ratio, in the browser, before the
 * upload. The browser image APIs are replaced by ./browser-mock.ts (sharp underneath); pdf.js is replaced by a stub.
 */
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRINT_DPI } from '@/lib/print-dpi';
import type { DesignSource, PixelBox, StickerSpec } from '@/lib/types';

const rasterise = vi.hoisted(() => vi.fn());
vi.mock('@/lib/design/decode.client', () => ({ rasterisePdfPage: rasterise, MAX_CANVAS_SIDE: 12000 }));

import { stretchedUpload } from '@/lib/design/stretch.client';
import { installBrowserMock, type BrowserMock } from './browser-mock';

const RED = [255, 0, 0, 255] as const;
const BLUE = [0, 0, 255, 255] as const;
const GREEN = [0, 255, 0, 255] as const;

type Px = readonly [number, number, number, number];

/** A raw RGBA picture painted by `paint(x, y)`. */
async function picture(w: number, h: number, paint: (x: number, y: number) => Px, format: 'png' | 'jpeg' = 'png'): Promise<Uint8Array> {
  const raw = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) raw.set(paint(x, y), (y * w + x) * 4);
  }
  const img = sharp(raw, { raw: { width: w, height: h, channels: 4 } });
  return new Uint8Array(await (format === 'png' ? img.png() : img.removeAlpha().jpeg({ quality: 100 })).toBuffer());
}

function design(bytes: Uint8Array, kind: DesignSource['kind'], extra: { px: [number, number]; hasAlpha: boolean; trim?: PixelBox; name?: string }): DesignSource {
  const type = kind === 'png' ? 'image/png' : kind === 'jpeg' ? 'image/jpeg' : 'application/pdf';
  return {
    kind,
    file: new File([new Uint8Array(bytes)], extra.name ?? `logo.${kind === 'jpeg' ? 'jpg' : kind}`, { type }),
    pxWidth: extra.px[0],
    pxHeight: extra.px[1],
    hasAlpha: extra.hasAlpha,
    previewUrl: 'blob:preview',
    ...(extra.trim ? { trim: extra.trim } : {}),
  };
}

const rect = (wMm: number, hMm: number): StickerSpec => ({ shape: 'rect', corners: 'sharp', widthUm: wMm * 1000, heightUm: hMm * 1000 });
const custom = (wMm: number, hMm: number): StickerSpec => ({ shape: 'custom', widthUm: wMm * 1000, heightUm: hMm * 1000 });
const MB = 1024 * 1024;

async function pixels(file: File) {
  const out = await sharp(Buffer.from(await file.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => [...out.data.subarray((y * out.info.width + x) * 4, (y * out.info.width + x) * 4 + 4)];
  return { width: out.info.width, height: out.info.height, at };
}

let mock: BrowserMock;
beforeEach(() => {
  mock = installBrowserMock();
  rasterise.mockReset();
});
afterEach(() => {
  mock.restore();
});

describe('stretchedUpload (raster)', () => {
  it('a rectangle JPEG becomes a JPEG at the ordered ratio, the short axis made longer, on a white-filled canvas', async () => {
    // 100 x 50 (2:1): red top half, blue bottom half. Ordered 30 x 30 mm (1:1): the height grows, nothing shrinks.
    const bytes = await picture(100, 50, (_x, y) => (y < 25 ? RED : BLUE), 'jpeg');
    const d = design(bytes, 'jpeg', { px: [100, 50], hasAlpha: false });
    const file = await stretchedUpload(d, rect(30, 30), 15 * MB);
    expect(file.type).toBe('image/jpeg');
    expect(file.name).toBe('logo.jpg');
    const p = await pixels(file);
    expect([p.width, p.height]).toEqual([100, 100]);
    const top = p.at(50, 10);
    const bottom = p.at(50, 90);
    expect(top[0]).toBeGreaterThan(200);
    expect(bottom[2]).toBeGreaterThan(200);
    // the first thing drawn is the white fill, the artwork then covers the whole canvas (a JPEG at q 0.92)
    expect(mock.canvases[0].blobs).toEqual([{ type: 'image/jpeg', quality: 0.92 }]);
    expect(mock.bitmaps.every((b) => b.closed)).toBe(true);
  });

  it('{ png: true } makes an opaque rectangle a PNG on white (the staff designer download), cached apart from the JPEG', async () => {
    const bytes = await picture(40, 40, () => RED, 'jpeg');
    const d = design(bytes, 'jpeg', { px: [40, 40], hasAlpha: false, name: 'softy.png' });
    const png = await stretchedUpload(d, rect(80, 40), 15 * MB, { png: true });
    expect(png.type).toBe('image/png');
    expect(png.name).toBe('softy.png');
    const p = await pixels(png);
    expect([p.width, p.height]).toEqual([80, 40]);
    expect(p.at(40, 20)[3]).toBe(255); // drawn on the white fill: nothing became transparent
    const jpeg = await stretchedUpload(d, rect(80, 40), 15 * MB);
    expect(jpeg.type).toBe('image/jpeg');
  });

  it('a wider order keeps the height and widens', async () => {
    const bytes = await picture(40, 40, () => RED, 'jpeg');
    const file = await stretchedUpload(design(bytes, 'jpeg', { px: [40, 40], hasAlpha: false }), rect(80, 40), 15 * MB);
    const p = await pixels(file);
    expect([p.width, p.height]).toEqual([80, 40]);
  });

  it('a die-cut shape is drawn from its alpha-trimmed box and stays a PNG with its alpha', async () => {
    // 100 x 50 PNG: green frame, a 40 x 20 box at (10, 5) that is red with a transparent bottom row band.
    const paint = (x: number, y: number): Px => {
      const inside = x >= 10 && x < 50 && y >= 5 && y < 25;
      if (!inside) return GREEN;
      return y >= 20 ? [0, 0, 0, 0] : RED;
    };
    const bytes = await picture(100, 50, paint);
    const trim = { left: 10, top: 5, width: 40, height: 20 };
    const d = design(bytes, 'png', { px: [40, 20], hasAlpha: true, trim, name: 'shape.png' });
    const file = await stretchedUpload(d, custom(20, 40), 15 * MB); // 1:2, the design is 2:1
    expect(file.type).toBe('image/png');
    expect(file.name).toBe('shape.png');
    const p = await pixels(file);
    expect([p.width, p.height]).toEqual([40, 80]); // the width of the trimmed box, the height grown to 1:2
    // nothing of the green frame is in it, the opaque part is red and the transparent band is still transparent
    for (const [x, y] of [[0, 0], [39, 0], [0, 79], [39, 79], [20, 40]]) expect(p.at(x, y)[1]).toBeLessThan(10);
    expect(p.at(20, 10)).toEqual([255, 0, 0, 255]);
    expect(p.at(20, 75)[3]).toBe(0);
    expect(mock.canvases[0].blobs[0].type).toBe('image/png');
  });

  it('a rectangle PNG with transparency keeps its alpha (as the server keeps it): PNG, not JPEG', async () => {
    const bytes = await picture(20, 20, (x) => (x < 10 ? RED : [0, 0, 0, 0]));
    const file = await stretchedUpload(design(bytes, 'png', { px: [20, 20], hasAlpha: true }), rect(40, 20), 15 * MB);
    expect(file.type).toBe('image/png');
    expect(file.name).toBe('logo.png');
    const p = await pixels(file);
    expect([p.width, p.height]).toEqual([40, 20]);
    expect(p.at(39, 10)[3]).toBe(0);
  });

  it('a file over the upload limit is drawn smaller, with the same ratio, until it fits', async () => {
    // noise does not compress: 300 x 150 as PNG is far above the limit below
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) & 255;
    const bytes = await picture(300, 150, () => [rnd(), rnd(), rnd(), 255]);
    const d = design(bytes, 'png', { px: [300, 150], hasAlpha: true });
    const full = await stretchedUpload(d, custom(100, 50), 50 * MB); // same ratio: nothing to stretch
    const limit = Math.floor(full.size * 0.5);
    const small = await stretchedUpload(d, custom(100, 100), limit); // 1:1 wants 300 x 300
    expect(small.size).toBeLessThanOrEqual(limit);
    const p = await pixels(small);
    expect(p.width / p.height).toBeCloseTo(1, 1);
    expect(p.width).toBeLessThan(300);
  });

  it('gives up with an error when it can never fit, and does not remember the failure', async () => {
    const bytes = await picture(40, 40, () => RED);
    const d = design(bytes, 'png', { px: [40, 40], hasAlpha: true });
    await expect(stretchedUpload(d, rect(80, 40), 10)).rejects.toThrow(/upload limit/);
    const drawnBefore = mock.canvases.length;
    await expect(stretchedUpload(d, rect(80, 40), 10)).rejects.toThrow();
    expect(mock.canvases.length).toBeGreaterThan(drawnBefore); // drawn again, not a remembered rejection
  });

  it('the same design at the same size is drawn once (a retry reuses the file)', async () => {
    const bytes = await picture(40, 40, () => RED, 'jpeg');
    const d = design(bytes, 'jpeg', { px: [40, 40], hasAlpha: false });
    const a = stretchedUpload(d, rect(80, 40), 15 * MB);
    const b = stretchedUpload(d, rect(80, 40), 15 * MB);
    expect(b).toBe(a);
    const first = await a;
    const drawn = mock.canvases.length;
    expect(await stretchedUpload(d, rect(80, 40), 15 * MB)).toBe(first);
    expect(mock.canvases.length).toBe(drawn);
    // another size is another file
    expect(await stretchedUpload(d, rect(40, 80), 15 * MB)).not.toBe(first);
  });
});

describe('stretchedUpload (PDF)', () => {
  it('draws page 1 at the biggest size inside the ordered one, then stretches that picture', async () => {
    const page = await sharp({ create: { width: 100, height: 100, channels: 3, background: { r: 200, g: 10, b: 10 } } }).jpeg().toBuffer();
    rasterise.mockResolvedValue(new Blob([new Uint8Array(page)], { type: 'image/jpeg' }));
    const pdf = design(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'pdf', { px: [200, 200], hasAlpha: false, name: 'poster.pdf' });
    const file = await stretchedUpload(pdf, rect(100, 50), 15 * MB); // a square page ordered 2:1
    expect(rasterise).toHaveBeenCalledTimes(1);
    expect(rasterise).toHaveBeenCalledWith(pdf.file, PRINT_DPI, { widthUm: 50_000, heightUm: 50_000 });
    expect(file.type).toBe('image/jpeg');
    expect(file.name).toBe('poster.jpg');
    const p = await pixels(file);
    expect([p.width, p.height]).toEqual([200, 100]);
  });
});
