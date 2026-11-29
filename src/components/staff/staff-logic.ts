/**
 * The staff page's state and rules, free of React so they can be tested in node: the card
 * list reducer (one card per picked file), what each card shows (`cardView`), and the download
 * (`downloadStaffFiles`: one PDF per design, in card order).
 * The size rules are the builder's (same `safe*` wrappers, same layout engine, same settings).
 */
import { dpiFor, dpiStatus, pdfPrefillUm } from '@/components/builder/logic';
import { safeDerive, safeFormatCm, safeLayout, safeMaxWidth, safeParseCm } from '@/components/builder/safe';
import { canLockSize, dpiForStretched, isStretched, relockWidthUm, sizeIsFree, sizeLimitAspect } from '@/components/builder/size-lock';
import { decodeDesign } from '@/lib/design/decode.client';
import { prepareOriginalArtwork } from '@/lib/design/original.client';
import { stretchedUpload } from '@/lib/design/stretch.client';
import type { PrepareError } from '@/lib/design/prepare.client';
import { reportClientError } from '@/lib/monitoring/report.client';
import type {
  Corners,
  DesignDecodeError,
  DesignDecodeOutcome,
  DesignSource,
  LayoutFailure,
  LayoutResult,
  LayoutSettings,
  QualitySettings,
  Shape,
  StickerSpec,
} from '@/lib/types';

/** Spec B2: at most 30 files, 50 MB each. */
export const MAX_STAFF_FILES = 30;
export const MAX_STAFF_FILE_BYTES = 50 * 1024 * 1024;

/** The four shapes the employee picks from (the website's circle, rect with either corners, custom). */
export type StaffShape = 'circle' | 'rounded' | 'sharp' | 'custom';
export const STAFF_SHAPES: readonly StaffShape[] = ['circle', 'rounded', 'sharp', 'custom'];

type SizeUm = { widthUm: number; heightUm: number };

export interface StaffCardState {
  id: string;
  file: File;
  shape: StaffShape;
  /** 'decoding' until decodeDesign answers; 'error' when it refused the file. */
  status: 'decoding' | 'ready' | 'error';
  /** Bumped on every re-decode; an answer for an older seq is dropped. */
  seq: number;
  design: DesignSource | null;
  error: DesignDecodeError | null;
  widthText: string;
  heightText: string;
  /** The field the employee typed last; when the design finishes decoding, that one is kept. */
  lastEdited: 'width' | 'height';
  sizeUm: SizeUm | null;
  /**
   * The ratio lock (the website's size step, owner 2026-11-29). Locked (the default): the other side follows the
   * design. Open: width and height are typed freely and the design is stretched to them in the PDF. Only a rectangle
   * or a custom shape with a decoded design has it.
   */
  locked: boolean;
}

export type StaffAction =
  | { type: 'add'; items: { id: string; file: File }[] }
  | { type: 'decoded'; id: string; seq: number; outcome: DesignDecodeOutcome }
  | { type: 'shape'; id: string; shape: StaffShape }
  | { type: 'width'; id: string; text: string }
  | { type: 'height'; id: string; text: string }
  | { type: 'lock'; id: string; locked: boolean }
  | { type: 'remove'; id: string };

/** Shape and corners in the website's vocabulary. */
export function baseShape(s: StaffShape): { shape: Shape; corners?: Corners } {
  if (s === 'circle') return { shape: 'circle' };
  if (s === 'custom') return { shape: 'custom' };
  return { shape: 'rect', corners: s === 'rounded' ? 'rounded' : 'sharp' };
}

/** The aspect the size lock uses: a circle is always 1, otherwise the design's. */
function aspectOf(shape: StaffShape, design: DesignSource | null): number {
  return shape === 'circle' || !design ? 1 : design.pxWidth / design.pxHeight;
}

/** The card has the lock button (a rectangle or a custom shape whose design is decoded). */
export function cardCanLock(card: StaffCardState): boolean {
  return canLockSize(baseShape(card.shape).shape, card.design !== null);
}

/** The lock is open on a card that has it: both sides are typed freely. */
function isFree(card: StaffCardState): boolean {
  return sizeIsFree({ shape: baseShape(card.shape).shape, hasDesign: card.design !== null, locked: card.locked });
}

/** The typed ratio differs from the design's: the design is stretched (preview, quality, PDF). */
export function cardStretched(card: StaffCardState): boolean {
  return isStretched({
    shape: baseShape(card.shape).shape,
    hasDesign: card.design !== null,
    locked: card.locked,
    size: card.sizeUm,
    aspect: aspectOf(card.shape, card.design),
  });
}

/** The size of two freely typed sides (null until both parse). */
function freeSize(widthText: string, heightText: string): SizeUm | null {
  const w = safeParseCm(widthText);
  const h = safeParseCm(heightText);
  return w && h ? { widthUm: w, heightUm: h } : null;
}

/** Both inputs show a size (a circle has no height field). */
function withSize(card: StaffCardState, d: SizeUm): StaffCardState {
  return {
    ...card,
    sizeUm: d,
    widthText: safeFormatCm(d.widthUm),
    heightText: card.shape === 'circle' ? '' : safeFormatCm(d.heightUm),
  };
}

function update(state: StaffCardState[], id: string, fn: (c: StaffCardState) => StaffCardState): StaffCardState[] {
  const i = state.findIndex((c) => c.id === id);
  if (i < 0) return state;
  const next = fn(state[i]);
  if (next === state[i]) return state;
  const copy = state.slice();
  copy[i] = next; // every other card keeps its identity, so cached views stay valid
  return copy;
}

export function staffReducer(state: StaffCardState[], action: StaffAction): StaffCardState[] {
  switch (action.type) {
    case 'add': {
      const room = Math.max(0, MAX_STAFF_FILES - state.length);
      const added = action.items.slice(0, room).map(
        (it): StaffCardState => ({
          id: it.id,
          file: it.file,
          shape: 'circle',
          status: 'decoding',
          seq: 1,
          design: null,
          error: null,
          widthText: '',
          heightText: '',
          lastEdited: 'width',
          sizeUm: null,
          locked: true,
        }),
      );
      return added.length ? [...state, ...added] : state;
    }
    case 'remove':
      return state.some((c) => c.id === action.id) ? state.filter((c) => c.id !== action.id) : state;
    case 'decoded':
      return update(state, action.id, (card) => {
        if (card.seq !== action.seq) return card; // a newer decode superseded this one
        if (!action.outcome.ok) return { ...card, status: 'error', design: null, error: action.outcome.error };
        const design = action.outcome.source;
        const ready: StaffCardState = { ...card, status: 'ready', design, error: null };
        // Lock open (a re-decode after a shape change): the two typed sides are the size, whatever the new design's ratio.
        const typed = isFree(ready) ? freeSize(card.widthText, card.heightText) : null;
        if (typed) return { ...ready, sizeUm: typed };
        const shape = baseShape(card.shape).shape;
        const h = card.shape !== 'circle' && card.lastEdited === 'height' ? safeParseCm(card.heightText) : null;
        if (h) return withSize(ready, safeDerive(shape, aspectOf(card.shape, design), { heightUm: h }));
        const w = safeParseCm(card.widthText);
        if (w) return withSize(ready, safeDerive(shape, aspectOf(card.shape, design), { widthUm: w }));
        const prefill = pdfPrefillUm(design, baseShape(card.shape).shape);
        return prefill ? withSize(ready, prefill) : ready;
      });
    case 'shape':
      return update(state, action.id, (card) => {
        if (card.shape === action.shape) return card;
        let next: StaffCardState = { ...card, shape: action.shape };
        const w = safeParseCm(card.widthText);
        // Lock open on the new shape: both typed sides stay (an empty height, as after a circle, starts at the design's ratio).
        const typed = isFree(next) ? freeSize(card.widthText, card.heightText) : null;
        if (typed) next = { ...next, sizeUm: typed };
        else if (w) next = withSize(next, safeDerive(baseShape(next.shape).shape, aspectOf(next.shape, card.design), { widthUm: w }));
        else next = { ...next, heightText: next.shape === 'circle' ? '' : next.heightText };
        // Only 'custom' changes how a file is decoded (alpha trim, alpha required).
        if ((action.shape === 'custom') !== (card.shape === 'custom')) {
          next = { ...next, status: 'decoding', seq: card.seq + 1, error: null };
        }
        return next;
      });
    case 'width':
      return update(state, action.id, (card) => {
        const um = safeParseCm(action.text);
        const base: StaffCardState = { ...card, widthText: action.text, lastEdited: 'width' };
        if (isFree(card)) return { ...base, sizeUm: freeSize(action.text, card.heightText) };
        if (!um) return { ...base, sizeUm: null, heightText: card.shape !== 'circle' && !action.text.trim() ? '' : card.heightText };
        const d = safeDerive(baseShape(card.shape).shape, aspectOf(card.shape, card.design), { widthUm: um });
        return { ...base, sizeUm: d, heightText: card.shape === 'circle' ? '' : safeFormatCm(d.heightUm) };
      });
    case 'height':
      return update(state, action.id, (card) => {
        const um = safeParseCm(action.text);
        const base: StaffCardState = { ...card, heightText: action.text, lastEdited: 'height' };
        if (isFree(card)) return { ...base, sizeUm: freeSize(card.widthText, action.text) };
        if (!um) return { ...base, sizeUm: null, widthText: !action.text.trim() ? '' : card.widthText };
        const d = safeDerive(baseShape(card.shape).shape, aspectOf(card.shape, card.design), { heightUm: um });
        return { ...base, sizeUm: d, widthText: safeFormatCm(d.widthUm) };
      });
    case 'lock':
      return update(state, action.id, (card) => {
        if (card.locked === action.locked) return card;
        const next: StaffCardState = { ...card, locked: action.locked };
        // Closing the lock: the width stays (the typed one, else the last good size's) and the height follows the design again.
        if (!action.locked || !cardCanLock(card)) return next;
        const w = relockWidthUm(safeParseCm(card.widthText), card.sizeUm);
        return w ? withSize(next, safeDerive(baseShape(card.shape).shape, aspectOf(card.shape, card.design), { widthUm: w })) : next;
      });
  }
}

/** The spec of a card (a circle is square); null while there is no valid size. */
export function cardSpec(card: StaffCardState): StickerSpec | null {
  if (!card.sizeUm) return null;
  const { shape, corners } = baseShape(card.shape);
  return {
    shape,
    ...(corners ? { corners } : {}),
    widthUm: card.sizeUm.widthUm,
    heightUm: shape === 'circle' ? card.sizeUm.widthUm : card.sizeUm.heightUm,
  };
}

/* ───────────────────────────────── what a card shows ───────────────────────────────── */

export type StaffProblem =
  | { kind: 'decode'; error: DesignDecodeError }
  | { kind: 'size'; reason: 'invalid' | LayoutFailure };

export interface StaffCardView {
  spec: StickerSpec | null;
  layout: LayoutResult | null;
  /** Why the card cannot be printed yet; null while it is fine or still empty. */
  problem: StaffProblem | null;
  /** Largest width that fits (µm), only worked out for `too_big_for_page`. */
  maxWidthUm: number | null;
  dpi: number | null;
  /** Below the website's warning DPI. A warning only here: it never blocks. */
  lowDpi: boolean;
  /** Ready to print: decoded, a size, a layout. */
  valid: boolean;
  /** The lock is open and the typed ratio differs from the design: it is stretched (preview and PDF). */
  stretch: boolean;
}

export function cardView(card: StaffCardState, layoutSettings: LayoutSettings, quality: QualitySettings): StaffCardView {
  const empty: StaffCardView = { spec: null, layout: null, problem: null, maxWidthUm: null, dpi: null, lowDpi: false, valid: false, stretch: false };
  if (card.status === 'error' && card.error) return { ...empty, problem: { kind: 'decode', error: card.error } };

  const isCircle = card.shape === 'circle';
  const widthBad = card.widthText.trim() !== '' && safeParseCm(card.widthText) === null;
  const heightBad = !isCircle && card.heightText.trim() !== '' && safeParseCm(card.heightText) === null;
  if (widthBad || heightBad) return { ...empty, problem: { kind: 'size', reason: 'invalid' } };

  const spec = cardSpec(card);
  if (!spec) return empty;

  const outcome = safeLayout(spec, layoutSettings);
  const stretch = cardStretched(card);
  // A stretched design: the worse axis decides (the stretched one has no more detail than the file had).
  const dpi = card.design ? (stretch ? dpiForStretched(card.design, spec) : dpiFor(card.design, spec)) : null;
  const lowDpi = dpiStatus(dpi, quality) !== 'ok';
  if (!outcome.ok) {
    let maxWidthUm: number | null = null;
    if (outcome.reason === 'too_big_for_page') {
      const probe: StickerSpec = { ...spec, widthUm: 50_000, heightUm: 50_000 };
      // Lock open: the biggest size at the TYPED ratio (the sticker is as wide and tall as typed).
      const aspect = sizeLimitAspect({ free: isFree(card), size: card.sizeUm, aspect: aspectOf(card.shape, card.design) });
      const m = safeMaxWidth(aspect, probe, layoutSettings);
      maxWidthUm = m && m > 0 ? m : null;
    }
    return { ...empty, spec, dpi, lowDpi, maxWidthUm, stretch, problem: { kind: 'size', reason: outcome.reason } };
  }
  return { ...empty, spec, layout: outcome.layout, dpi, lowDpi, stretch, valid: card.status === 'ready' && card.design !== null };
}

/** `cardView` memoised per card object: the reducer keeps every untouched card's identity. */
export function createViewCache(layoutSettings: LayoutSettings, quality: QualitySettings): (card: StaffCardState) => StaffCardView {
  const cache = new WeakMap<StaffCardState, StaffCardView>();
  return (card) => {
    let v = cache.get(card);
    if (!v) {
      v = cardView(card, layoutSettings, quality);
      cache.set(card, v);
    }
    return v;
  };
}

/** The download button is enabled with at least one card and every card ready to print. */
export function canDownload(views: readonly StaffCardView[]): boolean {
  return views.length >= 1 && views.every((v) => v.valid);
}

/* ───────────────────────────────── the download ───────────────────────────────── */

/** Spec B2 (changed by the owner, 2026-11-12): every design is its own PDF file. */
const FORBIDDEN_IN_NAME = /[\\/:*?"<>|\u0000-\u001f\u007f]/g;
const MAX_BASE_NAME = 80;
/** Chrome can drop downloads that come too quickly one after another. */
export const SAVE_GAP_MS = 400;

const trimEnds = (t: string) => t.replace(/^[\s.]+|[\s.]+$/g, '');

/**
 * A design's file name without extension, safe for a Windows file name: forbidden characters are
 * dropped, Arabic and other letters stay, at most 80 characters, `design` when nothing is left.
 * Shared by the sticker and the receipt downloads.
 */
export function fileBaseName(fileName: string): string {
  const noExt = fileName.replace(/\.[^.]*$/, '');
  let base = trimEnds(noExt.replace(FORBIDDEN_IN_NAME, ''));
  base = trimEnds(Array.from(base).slice(0, MAX_BASE_NAME).join(''));
  return base || 'design';
}

/**
 * `<design file name without extension>-<size>.pdf`: `logo-5.8cm.pdf` for a circle (its
 * diameter), `logo-5x3cm.pdf` for the others (width x height, the size fields' number format).
 * Characters Windows forbids are dropped, Arabic and other letters stay.
 */
export function staffPdfName(fileName: string, spec: StickerSpec): string {
  const base = fileBaseName(fileName);
  const size = spec.shape === 'circle' ? safeFormatCm(spec.widthUm) : `${safeFormatCm(spec.widthUm)}x${safeFormatCm(spec.heightUm)}`;
  return `${base}-${size}cm.pdf`;
}

/** Names for the cards of one download; a repeated name gets `-2`, `-3` before `.pdf`. */
export function staffPdfNames(cards: readonly StaffCardState[]): string[] {
  const seen = new Map<string, number>();
  return cards.map((card) => {
    const spec = cardSpec(card);
    const name = staffPdfName(card.file.name, spec ?? { shape: 'circle', widthUm: 0, heightUm: 0 });
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n === 1 ? name : name.replace(/\.pdf$/, `-${n}.pdf`);
  });
}

export type StaffFileResult =
  | { ok: true; bytes: Uint8Array; fileName: string }
  | { ok: false; reason: 'prepare'; cardId: string; fileName: string; error: PrepareError }
  | { ok: false; reason: 'build'; cardId: string; fileName: string };

/**
 * The artwork of a STRETCHED design (lock open, another ratio than the file's). The sheet drawing always cover-fits the
 * artwork into its cell, so the file is first drawn at the typed ratio in the browser (stretch.client.ts, the same
 * renderer as the website's order), read back as a design, and then prepared like any other file. The stretched file
 * goes through a canvas: a CMYK original comes out as RGB, and a PDF loses its vector quality.
 * A failure to stretch throws (buildStaffFile reports it as a build error).
 */
async function prepareStretched(design: DesignSource, spec: StickerSpec): Promise<ReturnType<typeof prepareOriginalArtwork>> {
  const file = await stretchedUpload(design, spec, MAX_STAFF_FILE_BYTES);
  const decoded = await decodeDesign(file, { shape: spec.shape, maxBytes: MAX_STAFF_FILE_BYTES });
  if (!decoded.ok) throw new Error(`stretched design did not decode: ${decoded.error}`);
  try {
    return await prepareOriginalArtwork(decoded.source, spec);
  } finally {
    try {
      URL.revokeObjectURL(decoded.source.previewUrl);
    } catch {
      /* ignore */
    }
  }
}

/**
 * One design's PDF: prepare its artwork, then build a one-page PDF. pdf-lib is loaded only here
 * (dynamic import). `fileName` is the name the PDF will be saved under.
 */
export async function buildStaffFile(
  card: StaffCardState,
  fileName: string,
  layoutSettings: LayoutSettings,
  now: Date = new Date(),
): Promise<StaffFileResult> {
  const failed = { cardId: card.id, fileName: card.file.name } as const;
  try {
    const spec = cardSpec(card);
    if (!spec || !card.design) return { ok: false, reason: 'build', ...failed };
    const outcome = safeLayout(spec, layoutSettings);
    if (!outcome.ok) return { ok: false, reason: 'build', ...failed };
    const prepared = cardStretched(card) ? await prepareStretched(card.design, spec) : await prepareOriginalArtwork(card.design, spec);
    if (!prepared.ok) {
      // prepareOriginalArtwork (like prepareArtwork) turns every throw (canvas too big, toBlob, memory) into 'corrupt'; this design already decoded on this page.
      // The one exception: a failed load of the pdf-lib chunk throws out of it on purpose and lands in the catch below ('build').
      if (prepared.error === 'corrupt') {
        reportClientError(new Error('staff prepare failed: corrupt'), {
          where: 'staff.prepare',
          extra: { fileSize: card.file.size, kind: card.design.kind },
        });
      }
      return { ok: false, reason: 'prepare', ...failed, error: prepared.error };
    }
    const { buildStaffPdf } = await import('@/lib/pdf/build-staff-pdf');
    const bytes = await buildStaffPdf([{ layout: outcome.layout, artwork: prepared.artwork }], now);
    return { ok: true, bytes, fileName };
  } catch (e) {
    // Building a staff PDF threw (no file name or design data goes along).
    reportClientError(e, { where: 'staff.buildPdf', extra: { fileSize: card.file.size } });
    return { ok: false, reason: 'build', ...failed };
  }
}

export interface StaffDownloadOptions {
  /** Hands one finished file to the browser. */
  save: (bytes: Uint8Array, fileName: string) => void;
  /** Called before each file is prepared (1-based). */
  onProgress?: (n: number, total: number) => void;
  now?: Date;
  /** Pause between two saves (tests pass a no-op). */
  wait?: (ms: number) => Promise<void>;
}

export interface StaffDownloadSummary {
  saved: string[];
  failed: Exclude<StaffFileResult, { ok: true }>[];
}

/**
 * One PDF per design, in card order, one after another: each file is prepared, built and saved
 * before the next starts (phone memory), with a pause between saves. A design that fails is
 * reported and the others carry on; files already saved stay saved.
 */
export async function downloadStaffFiles(
  cards: readonly StaffCardState[],
  layoutSettings: LayoutSettings,
  opts: StaffDownloadOptions,
): Promise<StaffDownloadSummary> {
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? new Date();
  const names = staffPdfNames(cards);
  const summary: StaffDownloadSummary = { saved: [], failed: [] };
  let savedAny = false;
  for (let i = 0; i < cards.length; i++) {
    opts.onProgress?.(i + 1, cards.length);
    const out = await buildStaffFile(cards[i], names[i], layoutSettings, now);
    if (!out.ok) {
      summary.failed.push(out);
      continue;
    }
    if (savedAny) await wait(SAVE_GAP_MS);
    try {
      opts.save(out.bytes, out.fileName);
      summary.saved.push(out.fileName);
      savedAny = true;
    } catch (e) {
      reportClientError(e, { where: 'staff.savePdf' });
      summary.failed.push({ ok: false, reason: 'build', cardId: cards[i].id, fileName: cards[i].file.name });
    }
  }
  return summary;
}
