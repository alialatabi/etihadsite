'use client';
/**
 * A design stretched to the ordered size (the size step's unlocked ratio, owner decision 2026-11-29: «مط»).
 * Made in the browser at submit time because the print PDF always cover-scales the artwork into the cell: the file
 * that is uploaded must already have the ordered ratio.
 *
 *  - raster: drawn from the original file (EXIF applied; a custom shape from its alpha-trimmed box, so the
 *    server's own trim does not move the ratio again) onto a canvas of the ordered ratio. A custom shape, and a
 *    rectangle whose file has transparency, come out as PNG (the alpha is kept, as the server keeps it); any other
 *    rectangle is a JPEG.
 *  - PDF: page 1 is drawn first (rasterisePdfPage) and stretched like a raster, so the vector quality is lost.
 *
 * A CMYK / wide-gamut original comes out as plain RGB (it goes through a canvas).
 */
import { PRINT_DPI } from '@/lib/print-dpi';
import type { DesignSource, StickerSpec } from '@/lib/types';
import { canvasToBlob, makeCanvas, releaseCanvas } from './canvas.client';
import { MAX_CANVAS_SIDE, rasterisePdfPage } from './decode.client';
import { MAX_CANVAS_PIXELS } from './pixels';
import { containBoxUm, shrinkForLimit, stretchTargetPx } from './stretch';

const JPEG_QUALITY = 0.92;
/** How many times an over-limit file is made smaller before the attempt is given up. */
const MAX_SHRINKS = 5;

/** The stretched files already made, per original file: the same design at the same size is encoded once (a retry reuses it). */
const made = new WeakMap<File, Map<string, Promise<File>>>();

export interface StretchOptions {
  /** Always a PNG, also for an opaque rectangle (the staff designer's download is a PNG). Default: JPEG for an opaque rectangle. */
  png?: boolean;
}

/** The design stretched to `spec`, as a file ready to upload. Cached per (design file, shape, size, limit, format). Rejects when it cannot be made. */
export function stretchedUpload(design: DesignSource, spec: StickerSpec, maxBytes: number, opts: StretchOptions = {}): Promise<File> {
  const png = opts.png === true;
  const key = `${spec.shape}:${spec.widthUm}x${spec.heightUm}:${maxBytes}${png ? ':png' : ''}`;
  let perFile = made.get(design.file);
  if (!perFile) {
    perFile = new Map();
    made.set(design.file, perFile);
  }
  const hit = perFile.get(key);
  if (hit) return hit;
  const p = renderStretched(design, spec, maxBytes, png);
  perFile.set(key, p);
  p.catch(() => perFile.delete(key)); // a failure is not remembered: the next try renders again
  return p;
}

async function renderStretched(design: DesignSource, spec: StickerSpec, maxBytes: number, png: boolean): Promise<File> {
  // The alpha is kept when the shape needs it, or the file has some (the server keeps a rectangle's alpha too).
  const keepAlpha = spec.shape === 'custom' || (design.kind !== 'pdf' && design.hasAlpha);
  // A forced PNG of an opaque design is still drawn on white (no transparency appears that was not there).
  const asPng = keepAlpha || png;
  let source: Blob | File = design.file;
  let from = design.trim ?? { left: 0, top: 0, width: design.pxWidth, height: design.pxHeight };
  if (design.kind === 'pdf') {
    // Page 1 at the biggest size the ordered one allows without changing its own ratio (a PDF is never a custom shape).
    const box = containBoxUm(spec.widthUm, spec.heightUm, design.pxWidth / design.pxHeight);
    source = await rasterisePdfPage(design.file, PRINT_DPI, box);
  }
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  try {
    if (design.kind === 'pdf') from = { left: 0, top: 0, width: bitmap.width, height: bitmap.height };
    let size = stretchTargetPx(from.width, from.height, spec.widthUm, spec.heightUm, { maxSide: MAX_CANVAS_SIDE, maxPixels: MAX_CANVAS_PIXELS });
    for (let i = 0; i <= MAX_SHRINKS; i++) {
      const blob = await draw(bitmap, from, size, keepAlpha, asPng);
      if (blob.size <= maxBytes) {
        const base = design.file.name.replace(/\.[^.]*$/, '') || 'design';
        return new File([blob], `${base}${asPng ? '.png' : '.jpg'}`, { type: asPng ? 'image/png' : 'image/jpeg' });
      }
      size = shrinkForLimit(size.width, size.height, blob.size, maxBytes);
    }
    throw new Error('stretched design is over the upload limit');
  } finally {
    bitmap.close();
  }
}

async function draw(
  bitmap: ImageBitmap,
  from: { left: number; top: number; width: number; height: number },
  size: { width: number; height: number },
  keepAlpha: boolean,
  asPng: boolean,
): Promise<Blob> {
  const canvas = makeCanvas(size.width, size.height);
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context (stretch)');
    if (!keepAlpha) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size.width, size.height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, from.left, from.top, from.width, from.height, 0, 0, size.width, size.height);
    return asPng ? await canvasToBlob(canvas, 'image/png') : await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY);
  } finally {
    releaseCanvas(canvas);
  }
}
