import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { generatedPicture } from "@/components/builder/ai/ai-logic";
import { restoredState, scaleDesignPx, validPrintTrim } from "@/components/builder/logic";
import { makeProtectedPreview } from "@/lib/ai/preview";
import { printTrimBox } from "@/lib/ai/service";
import { ALPHA_THRESHOLD, alphaBoundingBox } from "@/lib/design/pixels";

/** A transparent canvas with one opaque box (a die-cut subject, hard-edged like a model cut-out). */
async function canvasWithBox(w: number, h: number, box: { left: number; top: number; width: number; height: number }): Promise<Buffer> {
  const data = Buffer.alloc(w * h * 4);
  for (let y = box.top; y < box.top + box.height; y++) for (let x = box.left; x < box.left + box.width; x++) data.set([230, 40, 90, 255], (y * w + x) * 4);
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/** What the builder custom decode finds in the preview: its alpha box (same helper and threshold as the decoder). */
async function previewBox(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return alphaBoundingBox(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), info.width, info.height, ALPHA_THRESHOLD)!;
}

const ratioError = (a: { width: number; height: number }, b: { width: number; height: number }) => Math.abs(a.width / a.height / (b.width / b.height) - 1);

describe("printTrimBox", () => {
  it("is the exact alpha box of the full file", async () => {
    const png = await canvasWithBox(1024, 1024, { left: 11, top: 400, width: 1000, height: 100 });
    expect(await printTrimBox(png)).toEqual({ width: 1000, height: 100 });
  });
  it("is null for a picture with nothing above the threshold", async () => {
    const empty = await sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    expect(await printTrimBox(empty)).toBeNull();
  });
});

describe("a thin custom design: the preview own box drifts, the server exact box does not", () => {
  const cases = [
    { name: "1000x100 on 1024x1024", w: 1024, h: 1024, box: { left: 12, top: 400, width: 1000, height: 100 } },
    { name: "301x57 on 1024x1024", w: 1024, h: 1024, box: { left: 300, top: 500, width: 301, height: 57 } },
    { name: "1201x203 on 1536x1024", w: 1536, h: 1024, box: { left: 100, top: 300, width: 1201, height: 203 } },
  ];
  for (const c of cases) {
    it(c.name, async () => {
      const full = await canvasWithBox(c.w, c.h, c.box);
      const exact = (await printTrimBox(full))!;
      expect(exact).toEqual({ width: c.box.width, height: c.box.height });

      const preview = await makeProtectedPreview(full, "custom");
      const pb = await previewBox(preview.png);
      const pxScale = c.w / preview.width;
      const decoded = { pxWidth: pb.width, pxHeight: pb.height, trim: pb };

      // With the server's exact box the size and ratio are the print file's, to the pixel.
      const fixed = scaleDesignPx(decoded, pxScale, exact);
      expect({ width: fixed.pxWidth, height: fixed.pxHeight }).toEqual(exact);
      expect(ratioError({ width: fixed.pxWidth, height: fixed.pxHeight }, exact)).toBe(0);
    });
  }

  it("without it, a thin object really is past the 2% ratio tolerance (the bug this fixes)", async () => {
    const full = await canvasWithBox(1024, 1024, { left: 12, top: 400, width: 1000, height: 100 });
    const preview = await makeProtectedPreview(full, "custom");
    const pb = await previewBox(preview.png);
    const old = scaleDesignPx({ pxWidth: pb.width, pxHeight: pb.height, trim: pb }, 1024 / preview.width);
    expect(ratioError({ width: old.pxWidth, height: old.pxHeight }, { width: 1000, height: 100 })).toBeGreaterThan(0.02);
  });
});

describe("scaleDesignPx with printTrim", () => {
  const trim = { left: 1, top: 1, width: 50, height: 10 };
  it("a source with no trim (a shape change to rect or circle) is the whole canvas, scaled as before", () => {
    const out = scaleDesignPx({ pxWidth: 100, pxHeight: 50 }, 4, { width: 30, height: 20 });
    expect([out.pxWidth, out.pxHeight]).toEqual([400, 200]);
  });
  it("a trimmed source takes the exact box, even at a scale of 1", () => {
    const out = scaleDesignPx({ pxWidth: 50, pxHeight: 10, trim }, 1, { width: 52, height: 11 });
    expect([out.pxWidth, out.pxHeight]).toEqual([52, 11]);
  });
  it("a junk box is ignored", () => {
    for (const bad of [{ width: 0, height: 5 }, { width: 1.5, height: 5 }, { width: "9", height: 5 }, null, 7]) {
      const out = scaleDesignPx({ pxWidth: 50, pxHeight: 10, trim }, 4, bad as never);
      expect([out.pxWidth, out.pxHeight]).toEqual([200, 40]);
    }
  });
  it("validPrintTrim keeps only two positive integers", () => {
    expect(validPrintTrim({ width: 24, height: 30 })).toEqual({ width: 24, height: 30 });
    expect(validPrintTrim({ width: 24 })).toBeUndefined();
    expect(validPrintTrim(undefined)).toBeUndefined();
  });
});

describe("generatedPicture and the draft carry the exact box", () => {
  const ONE_PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  it("generatedPicture returns printTrim for a protected answer, and none for staff", () => {
    const p = generatedPicture({ protected: true, preview: ONE_PX, pxWidth: 4, printTrim: { width: 3, height: 2 } });
    expect(p.pxScale).toBe(4);
    expect(p.printTrim).toEqual({ width: 3, height: 2 });
    expect("printTrim" in generatedPicture({ protected: true, preview: ONE_PX, pxWidth: 4 })).toBe(false);
    expect("printTrim" in generatedPicture({ protected: true, preview: ONE_PX, pxWidth: 4, printTrim: { width: -1, height: 2 } })).toBe(false);
    expect(generatedPicture({ png: ONE_PX, pxWidth: 1 }).pxScale).toBeUndefined();
  });
  it("restoredState keeps a valid aiPrintTrim of a protected draft only", () => {
    const base = { aiUploadId: "u", aiFileId: "f", fileId: "f", aiProtected: true as const, aiPxScale: 2 };
    expect(restoredState({ ...base, aiPrintTrim: { width: 24, height: 30 } }).aiPrintTrim).toEqual({ width: 24, height: 30 });
    expect("aiPrintTrim" in restoredState({ ...base, aiPrintTrim: { width: 0, height: 30 } })).toBe(false);
    expect("aiPrintTrim" in restoredState({ aiUploadId: "u", aiFileId: "f", fileId: "f", aiPrintTrim: { width: 24, height: 30 } })).toBe(false);
  });
});
