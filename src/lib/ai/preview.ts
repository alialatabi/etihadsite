import 'server-only';
/**
 * Phone gate: the protected preview a customer gets instead of the print file.
 *
 * `makeProtectedPreview` scales the stored PNG down (by area, so a very long sticker stays readable; never up)
 * and tiles the pre-rendered «مطبعة سوفتي» watermark over it. No Arabic text is rendered here: the tile is a
 * committed PNG (scripts/make-watermark-tile.ts), because Vercel has no Arabic fonts.
 *
 * A custom shape keeps its alpha: the tile is blended 'atop', so fully transparent pixels stay transparent
 * (the browser's custom-shape decode needs the alpha and the trim box must not change).
 */
import sharp from 'sharp';
import type { Shape } from '../types';
import { AI_PREVIEW_MAX_LONG, AI_PREVIEW_MAX_PIXELS } from './config';
import { INPUT } from './normalise';
import { WATERMARK_TILE_PNG_BASE64 } from './watermark-tile';

let tile: Buffer | undefined;
function watermarkTile(): Buffer {
  tile ??= Buffer.from(WATERMARK_TILE_PNG_BASE64, 'base64');
  return tile;
}

/** The preview's pixel size for a stored file of `w` x `h`: at most AI_PREVIEW_MAX_PIXELS in area and AI_PREVIEW_MAX_LONG on the long side; never larger than the file. */
export function previewSize(w: number, h: number): { width: number; height: number } {
  const scale = Math.min(1, Math.sqrt(AI_PREVIEW_MAX_PIXELS / (w * h)), AI_PREVIEW_MAX_LONG / Math.max(w, h));
  return { width: Math.max(1, Math.floor(w * scale)), height: Math.max(1, Math.floor(h * scale)) };
}

export async function makeProtectedPreview(
  png: Buffer,
  shape: Shape,
): Promise<{ png: Buffer; width: number; height: number }> {
  const meta = await sharp(png, INPUT).metadata();
  if (!meta.width || !meta.height) throw new Error('preview: no size');
  const { width, height } = previewSize(meta.width, meta.height);
  const keepAlpha = shape === 'custom' && meta.hasAlpha === true;

  // Resize first (lanczos is sharp's default kernel), then composite on the small image: the tile must not be scaled with it.
  const small = await sharp(png, INPUT)
    .resize(width, height, { kernel: 'lanczos3', fit: 'fill', withoutEnlargement: true })
    .toBuffer();

  // sharp refuses an overlay larger than the base, even tiled: a tiny or very thin preview gets a proportionally smaller tile.
  const base = watermarkTile();
  const tileMeta = await sharp(base).metadata();
  const fits = (tileMeta.width ?? 0) <= width && (tileMeta.height ?? 0) <= height;
  const mark = fits
    ? base
    : await sharp(base).resize(width, height, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();

  let out = sharp(small).composite([{ input: mark, tile: true, blend: keepAlpha ? 'atop' : 'over' }]);
  if (!keepAlpha) out = out.removeAlpha();
  const data = await out.png({ compressionLevel: 9 }).toBuffer();
  return { png: data, width, height };
}
