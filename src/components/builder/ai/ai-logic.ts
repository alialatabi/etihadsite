/** Pure helpers of the AI designer UI (no React), unit-tested in Node. */
import { builder } from '@/content/ar';
import { AI_MAX_REFS } from '@/lib/ai/config';
import { cleanLine, stripUnprintable } from '@/lib/ai/sanitize';
import { textCapacity } from '@/lib/ai/text-capacity';
import type { Corners, LayoutSettings, QualitySettings, Shape } from '@/lib/types';
import { aiAcceptedSize, dpiFor, dpiStatus, validPrintTrim, type DpiStatus } from '../logic';
import { maxWidthAtAspect } from '../safe';
import type { BriefError, ClientError, GenerateError } from './api';

export type AiPhase = 'idle' | 'reviewing' | 'generating' | 'result' | 'error';

export type AiErrorCode = BriefError | GenerateError | ClientError;

/** Reference images: PNG or JPEG only (ruling R2). */
export const REF_ACCEPT = '.png,.jpg,.jpeg,image/png,image/jpeg';

function isPngOrJpeg(f: File): boolean {
  if (f.type === 'image/png' || f.type === 'image/jpeg') return true;
  // Some pickers leave the type empty: fall back to the extension.
  return !f.type && /\.(png|jpe?g)$/i.test(f.name);
}

/**
 * The reference list after a pick: PNG/JPEG within the upload limit, at most AI_MAX_REFS in all.
 * `rejected` counts the picked files left out (wrong type, too big, over the limit): the page says so.
 */
export function addRefs(current: File[], picked: File[], maxBytes: number): { files: File[]; rejected: number } {
  const ok = picked.filter((f) => isPngOrJpeg(f) && f.size > 0 && f.size <= maxBytes);
  const files = [...current, ...ok].slice(0, AI_MAX_REFS);
  return { files, rejected: picked.length - (files.length - current.length) };
}

/** The bytes of a base64 string (what `atob` gives, one byte per char). Throws on text that is not base64. */
export function bytesFromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** The generated PNG (base64 from the route) as the File the builder decodes, previews and keeps in the draft. */
export function pngFileFromBase64(b64: string): File {
  return new File([bytesFromBase64(b64) as BlobPart], 'ai-design.png', { type: 'image/png' });
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * The pixel size of a PNG, read from its IHDR chunk (bytes 16..23, big-endian) without decoding it.
 * null when the bytes are not a PNG or carry a zero / absurd size.
 */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  // The first chunk must be IHDR (length 13, type 'IHDR').
  if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) return null;
  const be = (o: number) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  const width = be(16);
  const height = be(20);
  if (width < 1 || height < 1 || width > 0x7fffffff || height > 0x7fffffff) return null;
  return { width, height };
}

/**
 * A customer's protected preview (base64 PNG from the route) as a File, with the factor that turns its pixels into the
 * pixels of the stored print file (`fullPxWidth` / the preview's own width, read from the PNG header). Throws when the
 * preview is not a readable PNG or the factor is not usable: the caller shows the generic error.
 */
export function protectedPreviewFromBase64(b64: string, fullPxWidth: number): { file: File; pxScale: number } {
  const bytes = bytesFromBase64(b64);
  const size = pngSize(bytes);
  if (!size) throw new Error('preview is not a PNG');
  const pxScale = fullPxWidth / size.width;
  if (!Number.isFinite(pxScale) || pxScale <= 0) throw new Error('preview scale');
  return { file: new File([bytes as BlobPart], 'ai-design.png', { type: 'image/png' }), pxScale };
}

/**
 * The picture of a successful generate answer, decided by the answer alone (the same hook serves the customer builder and
 * the staff page). A customer's answer (`protected`, or a preview with no print file) gives the preview and the factor to
 * the print file's pixels, and is NEVER read as the print file; a staff answer gives its full PNG. Throws when the answer
 * has no usable picture (an old tab after the deploy, a damaged preview): the caller shows the generic error.
 */
export function generatedPicture(res: {
  protected?: true;
  png?: string;
  preview?: string;
  pxWidth: number;
  printTrim?: { width: number; height: number };
}): { file: File; pxScale?: number; printTrim?: { width: number; height: number } } {
  if (res.protected || (!res.png && res.preview)) {
    if (!res.preview) throw new Error('protected answer without a preview');
    const picture = protectedPreviewFromBase64(res.preview, res.pxWidth);
    const printTrim = validPrintTrim(res.printTrim);
    return printTrim ? { ...picture, printTrim } : picture;
  }
  if (res.png) return { file: pngFileFromBase64(res.png) };
  throw new Error('answer without a picture');
}

/**
 * The phone gate is open: an AI result is on screen and this device has not given a phone yet. The dialog cannot be
 * closed while this is true. (`resultShown`: the design step shows the result, see `resultShown()` above.)
 */
export function phoneGateOpen(p: { resultShown: boolean; hasLead: boolean }): boolean {
  return p.resultShown && !p.hasLead;
}

/** Errors that mean the site cannot design for this customer now: the idea field gives way to a notice. */
export function isAiOffError(code: AiErrorCode): boolean {
  return code === 'unavailable' || code === 'site_limit' || code === 'blocked';
}

/** Errors that mean the daily AI limit is reached (this customer's or the site's): the notice offers WhatsApp. */
export function isAiLimitError(code: AiErrorCode): boolean {
  return code === 'ip_limit' || code === 'site_limit';
}

/** Most characters of the customer's idea carried into the WhatsApp message (keeps the link short). */
export const AI_LIMIT_IDEA_MAX = 300;

/** A lone surrogate becomes U+FFFD (a restored draft can hold one); valid pairs stay. No lookbehind, for older browsers. */
function wellFormed(text: string): string {
  return text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) => (m.length === 2 ? m : '\uFFFD'));
}

/**
 * The WhatsApp message of the limit notice: the shop's prefill, then the idea (trimmed, lone surrogates replaced
 * by U+FFFD, cut at AI_LIMIT_IDEA_MAX code points so no emoji is split into a lone surrogate). An empty idea
 * leaves the prefill alone.
 */
export function aiLimitWhatsappText(idea: string): string {
  const prefill = builder.ai.limitWhatsapp.text;
  const cut = Array.from(wellFormed(idea.trim())).slice(0, AI_LIMIT_IDEA_MAX).join('');
  return cut ? `${prefill} ${cut}` : prefill;
}

/**
 * Arabic copy for an error code. 'rate_limited' comes from the brief route (also its answer to a blocked IP),
 * so it reads as "not available now, upload your own design". Unknown codes read as 'failed'.
 */
export function aiErrorMessage(code: AiErrorCode): string {
  if (code === 'rate_limited') return builder.ai.unavailable;
  const errors: Record<string, string> = builder.ai.errors;
  return errors[code] ?? builder.ai.errors.failed;
}

/** A try is running: the page-1 generate button and the step Back button are off (the try is counted and paid). */
export function aiBusy(phase: AiPhase, briefing: boolean): boolean {
  return briefing || phase === 'generating';
}

/**
 * Page 1 offers «شوف التصميم» while a try runs or a result waits to be accepted (also after «عدّل الفكرة»
 * or a failed retry: the paid result is kept until a new one arrives). The design step hides the generic
 * Next on the same condition.
 */
export function showViewResult(phase: AiPhase, hasResult: boolean): boolean {
  return hasResult || phase === 'generating';
}

/** The design step shows the kept result whenever there is one, except while a new try runs. */
export function resultShown(phase: AiPhase, hasResult: boolean): boolean {
  return hasResult && phase !== 'generating';
}

/**
 * The generate error for a refused reference upload. 'unauthorized' is what the staff upload routes answer (401) when the
 * session ended: it passes through (the shared error type does not list it, like the staff page's other 401s), so the
 * staff page shows «انتهت الجلسة» with the login link and not a generic error.
 */
export function uploadErrorCode(error: string): AiErrorCode {
  if (error === 'rate_limited') return 'rate_limited';
  if (error === 'server_error') return 'failed';
  if (error === 'unauthorized') return 'unauthorized' as AiErrorCode;
  return 'invalid_request';
}

/** Errors after which the same request cannot succeed (or may not run again today): no retry button. */
const NO_RETRY: readonly AiErrorCode[] = ['ip_limit', 'text_too_long', 'invalid_request'];

/** «جرّب مرة لخ» is offered: the feature is on, tries are left, and the error on screen (if any) allows it. */
export function canRetryAi(s: { off: boolean; remainingToday: number | null; phase: AiPhase; error: AiErrorCode | undefined }): boolean {
  if (s.off || s.remainingToday === 0) return false;
  return !(s.phase === 'error' && s.error !== undefined && NO_RETRY.includes(s.error));
}

/**
 * The shape and size an AI result will have once accepted: `aiAcceptedSize` at the decoded ratio (the one the
 * arrangement step starts from, spec 5.7). For a custom shape the pixels are the full canvas (the trim happens at
 * accept), so the ratio can only differ slightly. null when the pixel size is unknown.
 */
export function resultAcceptedSpec(r: {
  pxWidth: number;
  pxHeight: number;
  madeFor: { shape: Shape; widthUm: number; heightUm: number };
}): { shape: Shape; widthUm: number; heightUm: number } | null {
  if (!(r.pxWidth > 0) || !(r.pxHeight > 0)) return null;
  const { shape } = r.madeFor;
  const size = aiAcceptedSize(shape, r.madeFor, r.pxWidth / r.pxHeight);
  return { shape, widthUm: size.widthUm, heightUm: shape === 'circle' ? size.widthUm : size.heightUm };
}

/**
 * The DPI state the arrangement step would show for a result accepted at the size it was made for (spec 5.7):
 * the size is the one `aiAcceptedSize` gives at accept. For a custom shape the pixels are the full canvas (the
 * trim happens at accept), so this can only read better than the arrangement step, never worse.
 */
export function resultDpiStatus(
  r: { pxWidth: number; pxHeight: number; madeFor: { shape: Shape; widthUm: number; heightUm: number } },
  quality: QualitySettings,
): DpiStatus {
  const spec = resultAcceptedSpec(r);
  if (!spec) return 'ok';
  return dpiStatus(dpiFor({ kind: 'png', pxWidth: r.pxWidth, pxHeight: r.pxHeight }, spec), quality);
}

/** A line as typed in the review box: the characters that are never printed go at once; spaces stay as typed. */
export function typedLine(line: string): string {
  return stripUnprintable(line);
}

/** The lines that are sent and printed: cleaned exactly as the server cleans them, without empty ones. */
export function printableLines(lines: string[]): string[] {
  return lines.map(cleanLine).filter((l) => l.length > 0);
}

/**
 * The text does not fit the size at 12 pt: a warning only (never a block).
 * 'enlarge' carries a size (width, µm) that fits and that the size step accepts; 'reduce' means no such size, so
 * the advice is to write less.
 */
export type TextWarning = { kind: 'enlarge'; sizeUm: number } | { kind: 'reduce' } | null;

/**
 * The widest size the size step accepts for a sticker with the ratio of `size` (shares `maxWidthAtAspect` with `maxWidthUm` in useBuilder,
 * which is taken at the current design's ratio): for the checks where the size is not the design's own, such as the
 * review box (a rectangle is typed freely there) and a result that is not accepted yet.
 */
export function maxWidthAtSize(
  shape: Shape | null,
  corners: Corners,
  size: { widthUm: number; heightUm: number } | null,
  layout: LayoutSettings,
): number | null {
  if (!shape || !size || !(size.widthUm > 0) || !(size.heightUm > 0)) return null;
  return maxWidthAtAspect(shape, corners, size.widthUm / size.heightUm, layout);
}

/**
 * Warning for `lines` (as typed or as printed: cleaned here exactly as for the print) on `size`.
 * `maxWidthUm` is the widest size the size step accepts (null: unknown): a larger size is never recommended.
 * It may be a function, called only when the text does not fit.
 */
export function textWarning(
  lines: string[],
  shape: Shape | null,
  size: { widthUm: number; heightUm: number } | null,
  maxWidthUm: number | null | (() => number | null),
): TextWarning {
  if (!shape || !size) return null;
  const capacity = textCapacity(printableLines(lines), shape, size.widthUm, size.heightUm);
  if (capacity.ok) return null;
  const min = capacity.minSizeUm;
  const max = typeof maxWidthUm === 'function' ? maxWidthUm() : maxWidthUm;
  if (min !== null && (max === null || min <= max)) return { kind: 'enlarge', sizeUm: min };
  return { kind: 'reduce' };
}
