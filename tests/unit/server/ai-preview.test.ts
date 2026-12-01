import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AI_PREVIEW_MAX_LONG, AI_PREVIEW_MAX_PIXELS } from "@/lib/ai/config";
import { makeProtectedPreview, previewSize } from "@/lib/ai/preview";
import { modelCustomPng } from "./ai-helpers";

async function solid(w: number, h: number, rgb: { r: number; g: number; b: number }): Promise<Buffer> {
  return sharp({ create: { width: w, height: h, channels: 3, background: rgb } }).png().toBuffer();
}

async function raw(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, ...info };
}

describe("makeProtectedPreview: size", () => {
  it("1024x1024 becomes 512x512 (area cap)", async () => {
    const out = await makeProtectedPreview(await solid(1024, 1024, { r: 200, g: 80, b: 40 }), "circle");
    expect([out.width, out.height]).toEqual([512, 512]);
    const meta = await sharp(out.png).metadata();
    expect(meta.format).toBe("png");
    expect([meta.width, meta.height]).toEqual([512, 512]);
  });

  it("never upscales a small image", async () => {
    const out = await makeProtectedPreview(await solid(64, 48, { r: 10, g: 10, b: 10 }), "rect");
    expect([out.width, out.height]).toEqual([64, 48]);
    expect(await sharp(out.png).metadata()).toMatchObject({ width: 64, height: 48 });
  });

  it("4800x480 is capped by area and long side, keeps its ratio and stays readable", async () => {
    const out = await makeProtectedPreview(await solid(4800, 480, { r: 30, g: 90, b: 160 }), "rect");
    expect(out.width * out.height).toBeLessThanOrEqual(AI_PREVIEW_MAX_PIXELS);
    expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(AI_PREVIEW_MAX_LONG);
    expect(out.width / out.height).toBeCloseTo(10, 0);
    expect(out.height).toBeGreaterThanOrEqual(150); // not a sliver
    const meta = await sharp(out.png).metadata();
    expect([meta.width, meta.height]).toEqual([out.width, out.height]);
  });

  it("previewSize follows min(1, sqrt(area cap / area), long cap / long side)", () => {
    expect(previewSize(1024, 1024)).toEqual({ width: 512, height: 512 });
    expect(previewSize(100, 100)).toEqual({ width: 100, height: 100 });
    const p = previewSize(3360, 480);
    expect(p.width * p.height).toBeLessThanOrEqual(AI_PREVIEW_MAX_PIXELS);
    expect(p.width).toBeLessThanOrEqual(AI_PREVIEW_MAX_LONG);
  });

  it("an extremely thin picture still gets a preview (the tile is shrunk, not refused)", async () => {
    const out = await makeProtectedPreview(await solid(6000, 60, { r: 255, g: 255, b: 255 }), "rect");
    expect(out.height).toBeGreaterThanOrEqual(1);
    expect((await sharp(out.png).metadata()).format).toBe("png");
  });
});

describe("makeProtectedPreview: watermark", () => {
  it("changes the pixels of a black and of a white design (the mark shows on both)", async () => {
    for (const rgb of [
      { r: 0, g: 0, b: 0 },
      { r: 255, g: 255, b: 255 },
    ]) {
      const out = await makeProtectedPreview(await solid(512, 512, rgb), "rect");
      const { data } = await raw(out.png);
      let changed = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] !== rgb.r || data[i + 1] !== rgb.g || data[i + 2] !== rgb.b) changed++;
      // The mark is faint but covers a visible share of the picture.
      expect(changed).toBeGreaterThan(2000);
      expect(changed).toBeLessThan(512 * 512 * 0.6);
    }
  });

  it("an opaque (circle / rect) preview has no alpha channel", async () => {
    const out = await makeProtectedPreview(await solid(256, 256, { r: 20, g: 120, b: 60 }), "circle");
    expect((await sharp(out.png).metadata()).hasAlpha).toBe(false);
  });

  it("custom keeps its alpha and fully transparent pixels stay transparent", async () => {
    const src = Buffer.from(await modelCustomPng(512, 512, { left: 128, top: 128, width: 256, height: 256 }));
    const out = await makeProtectedPreview(src, "custom");
    expect((await sharp(out.png).metadata()).hasAlpha).toBe(true);
    const before = await raw(await sharp(src).resize(out.width, out.height).png().toBuffer());
    const after = await raw(out.png);
    expect([after.width, after.height]).toEqual([before.width, before.height]);
    let transparent = 0;
    let markedSubject = 0;
    for (let i = 0; i < before.data.length; i += 4) {
      if (before.data[i + 3] === 0) {
        transparent++;
        // 'atop': the tile never adds opacity to a transparent pixel.
        expect(after.data[i + 3]).toBe(0);
      } else if (before.data[i + 3] > 240 && (after.data[i] !== before.data[i] || after.data[i + 1] !== before.data[i + 1])) {
        markedSubject++;
      }
    }
    expect(transparent).toBeGreaterThan(1000);
    // The watermark does land on the subject itself.
    expect(markedSubject).toBeGreaterThan(200);
  });

  it("the output decodes as a PNG that sharp can read back in full", async () => {
    const out = await makeProtectedPreview(await solid(800, 600, { r: 200, g: 40, b: 90 }), "rect");
    const decoded = await raw(out.png);
    expect([decoded.width, decoded.height]).toEqual([out.width, out.height]);
    expect(out.png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  });
});
