import 'server-only';
/**
 * The server twin of stretch.client.ts, for a PROTECTED design (a customer AI result). The browser holds only a
 * watermarked preview of such a design, so it cannot stretch the real picture itself: POST /api/design/stretch
 * stretches the stored original here and keeps the new file as an upload derived from it.
 *
 * The sizing is the client's, line for line (same pure helpers from ./stretch and ./pixels):
 *  - raster, EXIF applied, sRGB; a custom shape is drawn from its alpha-trimmed box (the same alpha box the
 *    decoder and the order's normalisation derive), any other shape from the whole picture;
 *  - target = stretchTargetPx(box, ordered size) with the client's canvas limits (maxSide 12000, 16,777,216 px);
 *  - an over-limit file is made smaller by shrinkForLimit, up to MAX_SHRINKS times, the ratio kept;
 *  - alpha is kept for a custom shape or when the picture has any; otherwise it is drawn on white.
 * The output is always a PNG (the stored derived upload is image/png).
 */
import sharp from 'sharp';
import { MAX_INPUT_PIXELS, pixelsOverCap } from './pixel-cap';
import { ALPHA_THRESHOLD, MAX_CANVAS_PIXELS, alphaBoundingBox, hasAnyAlpha } from './pixels';
import { shrinkForLimit, stretchTargetPx } from './stretch';
import type { PixelBox, Shape } from '@/lib/types';

/** The client's canvas side limit (MAX_CANVAS_SIDE in decode.client.ts). */
const MAX_STRETCH_SIDE = 12000;
/** How many times an over-limit file is made smaller before the attempt is given up (as the client). */
const MAX_SHRINKS = 5;
/** The storage bucket's object limit (SUPABASE_MAX_UPLOAD_BYTES, 15 MiB). */
export const STRETCH_MAX_BYTES = 15 * 1024 * 1024;

export type StretchOutcome =
  | { ok: true; png: Buffer; width: number; height: number }
  | { ok: false; error: 'corrupt' | 'too_large' };

/** `bytes` stretched to `widthUm` x `heightUm`. Never throws for a bad picture: `corrupt`. */
export async function stretchDesignPng(
  bytes: Uint8Array,
  opts: { shape: Shape; widthUm: number; heightUm: number; maxBytes?: number },
): Promise<StretchOutcome> {
  const maxBytes = opts.maxBytes ?? STRETCH_MAX_BYTES;
  try {
    const meta = await sharp(bytes, { limitInputPixels: false }).metadata();
    if (!meta.width || !meta.height || pixelsOverCap(meta.width, meta.height)) return { ok: false, error: 'corrupt' };

    // Oriented (EXIF), sRGB, 8-bit RGBA, like the browser's decoded bitmap.
    const { data, info } = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .toColorspace('srgb')
      .ensureAlpha()
      .raw({ depth: 'uchar' })
      .toBuffer({ resolveWithObject: true });

    const hasAlpha = hasAnyAlpha(data, info.width, info.height);
    let from: PixelBox = { left: 0, top: 0, width: info.width, height: info.height };
    if (opts.shape === 'custom' && hasAlpha) {
      const box = alphaBoundingBox(data, info.width, info.height, ALPHA_THRESHOLD);
      if (box) from = box;
    }
    const keepAlpha = opts.shape === 'custom' || hasAlpha;

    let size = stretchTargetPx(from.width, from.height, opts.widthUm, opts.heightUm, {
      maxSide: MAX_STRETCH_SIDE,
      maxPixels: MAX_CANVAS_PIXELS,
    });
    for (let i = 0; i <= MAX_SHRINKS; i++) {
      let img = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).extract({
        left: from.left,
        top: from.top,
        width: from.width,
        height: from.height,
      });
      img = img.resize(size.width, size.height, { fit: 'fill', kernel: 'lanczos3' });
      // A picture without transparency is drawn on white (nothing becomes transparent that was not).
      img = keepAlpha ? img : img.flatten({ background: '#ffffff' }).removeAlpha();
      const png = await img.png({ compressionLevel: 9 }).toBuffer();
      if (png.byteLength <= maxBytes) return { ok: true, png, width: size.width, height: size.height };
      size = shrinkForLimit(size.width, size.height, png.byteLength, maxBytes);
    }
    return { ok: false, error: 'too_large' };
  } catch {
    // A caller reports a fixed code; this error could carry file content.
    return { ok: false, error: 'corrupt' };
  }
}
