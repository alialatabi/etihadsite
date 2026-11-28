import { MAX_DESIGNS } from '@/config/defaults';
import type { AttemptContext, ExtraUpload, SubmitInput } from './submitFlow';

/**
 * sessionStorage key of the in-flight order attempt `{ v, orderId, fingerprint, savedAt, uploadId?, rastered? }` (this tab only).
 * `uploadId` / `rastered` are optional (older records have none): the server replays a saved order only for the upload it
 * was saved with, so a retry after a reload must send that same upload id and not upload the file again.
 */
export const ATTEMPT_KEY = 'ub:order-attempt:v1';
/** A stored attempt older than this is ignored (a new order id is made). */
export const ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * What defines an order, as two strings. `design` covers only the picked file (and the seed upload),
 * `order` covers everything. The rasterised JPG of the needs_raster path is NOT part of it: that
 * path swaps `ctx.uploadId` but leaves `input.design.file` alone, so the fingerprint stays stable.
 */
export interface AttemptFingerprint {
  order: string;
  design: string;
}

export function attemptFingerprint(input: SubmitInput, seedUploadId?: string): AttemptFingerprint {
  const f = input.design.file;
  // A multi-design order also stands for its extra files and their sizes; a single-design order's strings stay as they were.
  const extras = input.extras?.length ? input.extras : null;
  const design = JSON.stringify([
    f.name,
    f.size,
    f.lastModified,
    seedUploadId ?? null,
    ...(extras ? [extras.map((e) => [e.design.file.name, e.design.file.size, e.design.file.lastModified])] : []),
    // A stretched design uploads another file (drawn for this size): the size is part of what the upload is for.
    // Only a stretched order adds it, so every other order's strings stay as they were.
    ...(input.stretch ? [['stretch', input.stretch.widthUm, input.stretch.heightUm]] : []),
  ]);
  // The WhatsApp-offers box is session-only (never restored after a reload), so it must not decide the order id: a
  // reload that finds it unticked would otherwise get a NEW id and could duplicate an order that already landed.
  // A replayed order keeps the choice it was first saved with.
  const customer = { ...input.customer, marketingOptIn: undefined };
  const order = JSON.stringify([
    input.spec,
    input.material,
    input.stickers,
    input.sheets,
    customer,
    design,
    ...(extras ? [extras.map((e) => [e.widthUm, e.heightUm])] : []),
  ]);
  return { order, design };
}

/** The attempt kept in memory: its context and what it was made for. */
export interface KeptAttempt {
  ctx: AttemptContext;
  fp: AttemptFingerprint;
}

export interface StoredAttempt {
  orderId: string;
  /** `AttemptFingerprint.order` of the attempt. */
  fingerprint: string;
  /** The upload this attempt's order was sent with (the file, the AI seed or the rasterised JPG), once there was one. */
  uploadId?: string;
  /** `uploadId` is the rasterised JPG of a PDF. */
  rastered?: boolean;
  /** Multi-design orders only: the finished uploads of designs 2..N, in order (no gaps). */
  extraUploads?: ExtraUpload[];
}

/** Parse what sessionStorage holds; anything unreadable, malformed or expired gives null. */
export function parseStoredAttempt(raw: unknown, now: number): StoredAttempt | null {
  if (typeof raw !== 'string') return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown> | null;
    if (!o || typeof o !== 'object' || o.v !== 1) return null;
    if (typeof o.orderId !== 'string' || !o.orderId || typeof o.fingerprint !== 'string' || !o.fingerprint) return null;
    if (typeof o.savedAt !== 'number' || !Number.isFinite(o.savedAt) || Math.abs(now - o.savedAt) > ATTEMPT_TTL_MS) return null;
    const stored: StoredAttempt = { orderId: o.orderId, fingerprint: o.fingerprint };
    if (typeof o.uploadId === 'string' && o.uploadId) {
      stored.uploadId = o.uploadId;
      if (o.rastered === true) stored.rastered = true;
      const extra = parseExtraUploads(o.extraUploads);
      if (extra) stored.extraUploads = extra;
    }
    return stored;
  } catch {
    return null;
  }
}

/** The saved extra uploads: entries with an id, up to MAX_DESIGNS - 1, cut at the first unusable one. null when none. */
function parseExtraUploads(raw: unknown): ExtraUpload[] | null {
  if (!Array.isArray(raw)) return null;
  const out: ExtraUpload[] = [];
  for (const e of raw.slice(0, MAX_DESIGNS - 1)) {
    const x = e as { uploadId?: unknown; rastered?: unknown } | null;
    if (!x || typeof x.uploadId !== 'string' || !x.uploadId) break;
    out.push({ uploadId: x.uploadId, ...(x.rastered === true ? { rastered: true as const } : {}) });
  }
  return out.length > 0 ? out : null;
}

/** The extra uploads of a context as they are saved: the whole entries up to the first gap. */
function savableExtraUploads(list: (ExtraUpload | null)[] | undefined): ExtraUpload[] {
  const out: ExtraUpload[] = [];
  for (const e of list ?? []) {
    if (!e) break;
    out.push(e);
  }
  return out;
}

export function serialiseAttempt(
  orderId: string,
  fingerprint: string,
  now: number,
  upload?: { uploadId?: string; rastered?: boolean; extraUploads?: (ExtraUpload | null)[] },
): string {
  const extra = upload?.uploadId ? savableExtraUploads(upload.extraUploads) : [];
  return JSON.stringify({
    v: 1,
    orderId,
    fingerprint,
    savedAt: now,
    ...(upload?.uploadId ? { uploadId: upload.uploadId, ...(upload.rastered ? { rastered: true } : {}) } : {}),
    ...(extra.length > 0 ? { extraUploads: extra } : {}),
  });
}

/** A fresh context for a new order id; `seedUploadId` is the accepted AI design's upload, when it is the design. */
function freshContext(orderId: string, seedUploadId?: string): AttemptContext {
  return { orderId, rastered: false, ...(seedUploadId ? { uploadId: seedUploadId, seeded: true } : {}) };
}

/**
 * Which context this submit runs with.
 * - Same order as the kept attempt: the kept context (same id, finished upload).
 * - The order changed: a fresh id. The finished upload is kept only when the design did not change and
 *   it is not a rasterised JPG (that was drawn for the old sticker size).
 * - Nothing kept in memory (first submit, or after a reload): the stored id when its fingerprint matches
 *   (the server's idempotency then returns the order it already saved), otherwise a fresh id.
 */
export function resolveAttempt(args: {
  kept: KeptAttempt | null;
  stored: StoredAttempt | null;
  fp: AttemptFingerprint;
  seedUploadId?: string;
  newId: () => string;
}): AttemptContext {
  const { kept, stored, fp, seedUploadId, newId } = args;
  if (kept) {
    if (kept.fp.order === fp.order) return kept.ctx;
    const next = freshContext(newId(), seedUploadId);
    if (kept.fp.design === fp.design && !kept.ctx.rastered && kept.ctx.uploadId) {
      next.uploadId = kept.ctx.uploadId;
      if (kept.ctx.seeded) next.seeded = true;
      else delete next.seeded;
    }
    // Multi-design: the same files keep their finished uploads (a rasterised JPG was drawn for the old size: not kept).
    if (kept.fp.design === fp.design && kept.ctx.extraUploads) {
      next.extraUploads = kept.ctx.extraUploads.map((e) => (e && !e.rastered ? e : null));
    }
    return next;
  }
  if (stored && stored.fingerprint === fp.order) {
    // The server may already have saved this order with the stored upload, and it replays only for that same upload id.
    // `seeded` also marks it as "upload the file once if the server no longer has it" (the flow then starts over, not rastered).
    if (stored.uploadId) {
      return {
        orderId: stored.orderId,
        uploadId: stored.uploadId,
        rastered: stored.rastered === true,
        seeded: true,
        ...(stored.extraUploads ? { extraUploads: stored.extraUploads } : {}),
      };
    }
    return freshContext(stored.orderId, seedUploadId);
  }
  return freshContext(newId(), seedUploadId);
}

/** After a failed answer: only `rate_limited` keeps the attempt (the same id may already be saved on the server). */
export function keepAttemptAfterError(code: string): boolean {
  return code === 'rate_limited';
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStore(): Store | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Best effort: a blocked or full sessionStorage just means no survival across a reload. */
export function loadStoredAttempt(now: number = Date.now(), store: Store | null = defaultStore()): StoredAttempt | null {
  try {
    return store ? parseStoredAttempt(store.getItem(ATTEMPT_KEY), now) : null;
  } catch {
    return null;
  }
}

export function saveStoredAttempt(
  orderId: string,
  fingerprint: string,
  now: number = Date.now(),
  store: Store | null = defaultStore(),
  upload?: { uploadId?: string; rastered?: boolean; extraUploads?: (ExtraUpload | null)[] },
): void {
  try {
    store?.setItem(ATTEMPT_KEY, serialiseAttempt(orderId, fingerprint, now, upload));
  } catch {
    /* ignore */
  }
}

/**
 * Wraps the upload step so a finished upload is written to the stored attempt right away: a reload after this point
 * (an answer lost, the tab closed) then resends the SAME upload id, which is the only one the server replays a saved order for.
 */
export function rememberUpload<A extends unknown[], R extends { ok: boolean; uploadId?: string }>(
  upload: (...args: A) => Promise<R>,
  ctx: AttemptContext,
  fingerprint: string,
  store: Store | null = defaultStore(),
): (...args: A) => Promise<R> {
  return async (...args: A) => {
    const up = await upload(...args);
    if (up.ok && up.uploadId) saveStoredAttempt(ctx.orderId, fingerprint, Date.now(), store, { uploadId: up.uploadId, rastered: ctx.rastered });
    return up;
  };
}

export function clearStoredAttempt(store: Store | null = defaultStore()): void {
  try {
    store?.removeItem(ATTEMPT_KEY);
  } catch {
    /* ignore */
  }
}
