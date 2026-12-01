import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { normaliseGenerated } from '@/lib/ai/normalise';
import { customArtworkUsable } from '@/lib/ai/service';
import { cropRgba, fitDisc, planCustomCrop, planRoundCrop, MAX_RAY_SPREAD, CUSTOM_MARGIN_PX } from '@/lib/ai/fit';

const N = 1024;
type Rgba = [number, number, number, number];
const CLEAR: Rgba = [0, 0, 0, 0]; // what the model leaves outside a custom or round design: transparent, dark RGB
const WHITE: Rgba = [255, 255, 255, 255];
const RED: Rgba = [200, 40, 60, 255];

/** Painter over a w x h RGBA canvas: `fill` paints every pixel for which `inside(x, y)` holds. */
function canvas(w: number, h: number, bg: Rgba) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(bg, i * 4);
  const fill = (inside: (x: number, y: number) => boolean, c: Rgba) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x + 0.5, y + 0.5)) data.set(c, (y * w + x) * 4);
  };
  const disc = (cx: number, cy: number, r: number, c: Rgba) => fill((x, y) => Math.hypot(x - cx, y - cy) <= r, c);
  const rect = (x0: number, y0: number, x1: number, y1: number, c: Rgba) => fill((x, y) => x >= x0 && x < x1 && y >= y0 && y < y1, c);
  const png = async () => new Uint8Array(await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer());
  return { data, disc, rect, png };
}

/** Share of near-white pixels in the outer 5% ring of the circle inscribed in the (square) picture: what the round cut shows. */
async function whiteRing(png: Uint8Array): Promise<number> {
  const { data, info } = await sharp(png).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const R = info.width / 2;
  let n = 0;
  let w = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const d = Math.hypot(x + 0.5 - R, y + 0.5 - info.height / 2) / R;
      if (d >= 0.95 && d < 1) {
        n++;
        const i = (y * info.width + x) * 3;
        if (data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235) w++;
      }
    }
  }
  return w / n;
}

describe('round designs are cropped onto the drawn disc', () => {
  it('a disc at ~90% of the canvas, off-centre: square output on the disc, no white crescent in the cut', async () => {
    const r = 461; // 90% of 1024
    const c = canvas(N, N, CLEAR);
    c.disc(532, 497, r, RED);
    const png = await c.png();
    expect(await whiteRing(png)).toBeGreaterThan(0.1);

    const out = await normaliseGenerated(png, 'circle');
    expect(out.pxWidth).toBe(out.pxHeight);
    expect(Math.abs(out.pxWidth - 2 * r * 0.99)).toBeLessThanOrEqual(0.02 * 2 * r * 0.99);
    const meta = await sharp(out.png).metadata();
    expect([meta.width, meta.height]).toEqual([out.pxWidth, out.pxHeight]);
    expect(meta.hasAlpha).toBe(false);
    expect(await whiteRing(out.png)).toBeLessThan(0.1);
  });

  it('a pale disc on an opaque white canvas is cropped too', async () => {
    const c = canvas(N, N, WHITE);
    c.disc(500, 530, 470, [246, 239, 226, 255]);
    const out = await normaliseGenerated(await c.png(), 'circle');
    expect(out.pxWidth).toBe(out.pxHeight);
    expect(out.pxWidth).toBeLessThan(N);
    expect(Math.abs(out.pxWidth - 2 * 470 * 0.99)).toBeLessThanOrEqual(0.02 * 2 * 470 * 0.99);
  });

  it('a disc that fills the canvas leaves the size alone', async () => {
    const c = canvas(N, N, CLEAR);
    c.disc(N / 2, N / 2, 540, RED);
    const out = await normaliseGenerated(await c.png(), 'circle');
    expect([out.pxWidth, out.pxHeight]).toEqual([N, N]);
  });

  it('a hat sticking out of the top does not set the radius', async () => {
    const r = 440;
    const c = canvas(N, N, CLEAR);
    c.disc(N / 2, N / 2, r, RED);
    c.rect(412, N / 2 - r - 70, 612, N / 2 - r + 20, [250, 250, 250, 255]); // 200 px wide hat over the rim
    c.rect(412, N / 2 - r - 70, 612, N / 2 - r - 60, [30, 30, 30, 255]);
    const out = await normaliseGenerated(await c.png(), 'circle');
    expect(out.pxWidth).toBe(out.pxHeight);
    expect(Math.abs(out.pxWidth - 2 * r * 0.99)).toBeLessThanOrEqual(0.02 * 2 * r * 0.99);
  });

  it('a picture that is not a disc (blobs, text) is left as it is', async () => {
    const blobs = canvas(N, N, CLEAR);
    blobs.rect(300, 250, 520, 450, RED);
    blobs.disc(700, 640, 90, RED);
    blobs.rect(420, 700, 600, 760, RED);
    expect(planRoundCrop(blobs.data, N, N)).toBeNull();
    const out = await normaliseGenerated(await blobs.png(), 'circle');
    expect([out.pxWidth, out.pxHeight]).toEqual([N, N]);

    const text = canvas(N, N, WHITE); // opaque canvas, a line of letter-like strokes
    for (let i = 0; i < 9; i++) text.rect(180 + i * 80, 480, 180 + i * 80 + 40, 560 + (i % 3) * 20, [20, 20, 20, 255]);
    expect(planRoundCrop(text.data, N, N)).toBeNull();
    const out2 = await normaliseGenerated(await text.png(), 'circle');
    expect([out2.pxWidth, out2.pxHeight]).toEqual([N, N]);
  });

  it('a blank picture has nothing to fit', () => {
    expect(fitDisc(canvas(N, N, CLEAR).data, N, N)).toBeNull();
    expect(planRoundCrop(canvas(N, N, WHITE).data, N, N)).toBeNull();
  });

  it('a disc far off-centre is refused (the guard, not the fit, keeps the canvas)', () => {
    const c = canvas(N, N, CLEAR);
    c.disc(512 + 100, 512, 400, RED);
    expect(planRoundCrop(c.data, N, N)).toBeNull();
  });

  it('a tiny picture is never fitted', () => {
    const c = canvas(32, 32, CLEAR);
    c.disc(16, 16, 12, RED);
    expect(planRoundCrop(c.data, 32, 32)).toBeNull();
  });

  it('the calibrated spread limit separates a disc from non-discs', () => {
    const hat = canvas(N, N, CLEAR);
    hat.disc(N / 2, N / 2, 440, RED);
    hat.rect(312, 20, 712, 100, RED); // a wide hat over a quarter of the rim
    expect(fitDisc(hat.data, N, N)!.spread).toBeLessThan(MAX_RAY_SPREAD);
    const blobs = canvas(N, N, CLEAR);
    blobs.rect(300, 250, 520, 450, RED);
    blobs.disc(700, 640, 90, RED);
    // no disc at all: most rays find nothing (no fit), or the rays disagree
    const blobFit = fitDisc(blobs.data, N, N);
    expect(blobFit === null || blobFit.spread > MAX_RAY_SPREAD).toBe(true);
    const ring = canvas(N, N, CLEAR); // a centred rect: rays reach it at very different radii
    ring.rect(262, 312, 762, 712, RED);
    expect(fitDisc(ring.data, N, N)!.spread).toBeGreaterThan(MAX_RAY_SPREAD);
  });
});

describe('custom designs are cropped to the alpha box plus 2 px', () => {
  it('a design with a transparent margin becomes its box + 2 px on every side', async () => {
    const c = canvas(N, N, CLEAR);
    c.disc(500, 400, 150, RED); // box 300 x 300
    const out = await normaliseGenerated(await c.png(), 'custom');
    expect(out.pxWidth).toBe(300 + 2 * CUSTOM_MARGIN_PX);
    expect(out.pxHeight).toBe(300 + 2 * CUSTOM_MARGIN_PX);
    const { data, info } = await sharp(out.png).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([out.pxWidth, out.pxHeight, 4]);
    // the 2 px frame is transparent, the middle is the design
    expect(Array.from(data.subarray(0, 4))).toEqual([255, 255, 255, 0]);
    const mid = ((info.height >> 1) * info.width + (info.width >> 1)) * 4;
    expect(Array.from(data.subarray(mid, mid + 4))).toEqual([200, 40, 60, 255]);
    expect(await customArtworkUsable(out.png)).toBe(true);
  });

  it('is clamped to the canvas where the design touches one edge', () => {
    const c = canvas(200, 100, CLEAR);
    c.rect(0, 30, 120, 60, RED);
    expect(planCustomCrop(c.data, 200, 100)).toEqual({ left: 0, top: 28, width: 122, height: 34 });
  });

  it('a design touching all four edges is untouched', async () => {
    const c = canvas(N, N, CLEAR);
    c.rect(N / 2 - 100, 0, N / 2 + 100, N, RED);
    c.rect(0, N / 2 - 100, N, N / 2 + 100, RED);
    expect(planCustomCrop(c.data, N, N)).toBeNull();
    const out = await normaliseGenerated(await c.png(), 'custom');
    expect([out.pxWidth, out.pxHeight]).toEqual([N, N]);
  });

  it('nothing drawn is left to the usable check, not cropped', async () => {
    const c = canvas(64, 64, CLEAR);
    expect(planCustomCrop(c.data, 64, 64)).toBeNull();
    const out = await normaliseGenerated(await c.png(), 'custom');
    expect(await customArtworkUsable(out.png)).toBe(false);
  });
});

describe('rect designs are not fitted', () => {
  it('a rect keeps its size even when it has a margin', async () => {
    const c = canvas(N, N, WHITE);
    c.rect(100, 100, 900, 700, RED);
    const out = await normaliseGenerated(await c.png(), 'rect');
    expect([out.pxWidth, out.pxHeight]).toEqual([N, N]);
  });
});

describe('cropRgba', () => {
  it('copies the rect and pads what lies past the canvas with transparent white', () => {
    const w = 4;
    const h = 4;
    const data = new Uint8Array(w * h * 4).fill(7);
    const out = cropRgba(data, w, h, { left: -1, top: 2, width: 3, height: 3 });
    const px = (x: number, y: number) => Array.from(out.subarray((y * 3 + x) * 4, (y * 3 + x) * 4 + 4));
    expect(px(0, 0)).toEqual([255, 255, 255, 0]); // left of the canvas
    expect(px(1, 0)).toEqual([7, 7, 7, 7]);
    expect(px(1, 2)).toEqual([255, 255, 255, 0]); // below the canvas
  });
});
