import { builder, common, fill, order } from '@/content/ar';
import type {
  CustomerInfo,
  DesignSource,
  Material,
  OrderError,
  OrderRequest,
  OrderResponse,
  StickerSpec,
  UploadError,
  UploadResponse,
} from '@/lib/types';
import type { OrderOk } from './logic';
import type { StretchIdResult } from './orderApi';

export interface SubmitInput {
  design: DesignSource;
  spec: StickerSpec;
  material: Material;
  /** What the customer typed. The server works out the sheets from it. */
  stickers: number;
  /** ceil(stickers / countPerSheet) from this page's layout; sent for an older server, which ignores `stickers`. */
  sheets: number;
  customer: CustomerInfo;
  /**
   * Multi-design orders only: designs 2..N, each with its own size (design 1 is `design` / `spec`). Absent on a
   * single-design order, which then runs submitOrderFlow exactly as before; present, submitMultiFlow runs.
   */
  extras?: SubmitExtra[];
  /**
   * The size step's lock is open and the typed ratio differs from the design's: the design must reach the server
   * already stretched to the ordered size. `prepare` makes that file (on first use, cached by the caller) and it is
   * uploaded INSTEAD of `design.file`, which stays the original (it identifies the order, see attemptFingerprint).
   * Absent (the default) = the file itself is uploaded and the request is exactly what it was.
   */
  stretch?: {
    widthUm: number;
    heightUm: number;
    prepare: () => Promise<File>;
    /**
     * A protected design stretches on the server (the browser has only a preview): makes the stretched upload from the
     * stored print file and answers its id. Absent on a protected design = it cannot be stretched, the order stops.
     */
    prepareProtected?: () => Promise<StretchIdResult>;
  };
  /**
   * The design is a customer's protected AI preview: NO browser file may ever be uploaded for it (the print file is the
   * accepted AI upload, or the server-stretched one). Any path that would upload `design.file` stops with design_expired.
   */
  protectedAi?: true;
  /** Upload id of the accepted AI design when it is stretched (the stretched file has another upload id): the server marks that generation ordered. */
  aiUploadId?: string;
}

/** One extra design of a multi-design order: the decoded design and the size ordered for it (µm; a circle has equal sides). */
export interface SubmitExtra {
  design: DesignSource;
  widthUm: number;
  heightUm: number;
}

/** The upload of one extra design kept in the attempt (`rastered`: it is the JPG of a PDF). */
export interface ExtraUpload {
  uploadId: string;
  rastered?: true;
}

/** Mutable per-attempt context: keeps the idempotency key (and finished upload) across retries. */
export interface AttemptContext {
  orderId: string;
  uploadId?: string;
  rastered: boolean;
  /** `uploadId` came from an accepted AI design (not this attempt's upload): if the server no longer has it, upload the file once. */
  seeded?: boolean;
  /**
   * Multi-design orders only: the finished uploads of designs 2..N (index i is design i + 2; null = not uploaded).
   * `uploadId` / `rastered` above stay design 1's. A retry of the same order reuses every one of them.
   */
  extraUploads?: (ExtraUpload | null)[];
}

export type FlowResult =
  | { kind: 'ok'; response: OrderOk }
  /** A problem the customer can fix (message is Arabic). */
  | { kind: 'error'; code: OrderError | 'upload_error' | 'design_expired'; message: string }
  /** Network / server failure: offer the WhatsApp fallback. */
  | { kind: 'degraded'; reason: string; /** The thrown value, when there was one (for error reporting; never stored or sent to the API). */ error?: unknown };

export interface FlowDeps {
  upload: (file: File, onProgress: (fraction: number) => void) => Promise<UploadResponse>;
  postOrder: (body: OrderRequest) => Promise<OrderResponse>;
  /** Page 1 of a PDF as a JPEG at `dpi`, sized for the ordered sticker (`target`). */
  rasterise: (file: File, dpi: number, target?: { widthUm: number; heightUm: number }) => Promise<Blob>;
  onPhase: (phase: 'uploading' | 'processing') => void;
  onProgress: (fraction: number) => void;
  targetDpi: number;
  /** The shop upload limit in whole MB (settings.maxUploadBytes), for the too-large message. */
  maxUploadMb: number;
  /** Multi-design flow only: called after every finished upload so the attempt (all upload ids) can be saved. */
  remember?: (ctx: AttemptContext) => void;
}

/** Copy for an upload the customer can fix ('server_error' degrades instead). */
export const uploadErrorCopy = (maxUploadMb: number): Record<Exclude<UploadError, 'server_error'>, string> => ({
  too_large: fill(builder.upload.errors.too_large, { mb: maxUploadMb }),
  unsupported_type: order.errors.unsupported_type,
  corrupt: order.errors.corrupt,
  unsafe: order.errors.unsafe,
  rate_limited: common.errors.rateLimited,
});

/** The upload → order sequence, free of React so it can be unit-tested. */
export async function submitOrderFlow(input: SubmitInput, ctx: AttemptContext, deps: FlowDeps): Promise<FlowResult> {
  try {
    const doUpload = async (file: File): Promise<FlowResult | null> => {
      deps.onPhase('uploading');
      const up = await deps.upload(file, deps.onProgress);
      if (!up.ok) {
        if (up.error === 'server_error') return { kind: 'degraded', reason: `upload:${up.error}` };
        // The `??` fallbacks cover codes a newer server may send that this bundle does not know.
        const message = uploadErrorCopy(deps.maxUploadMb)[up.error] ?? common.errors.generic;
        return { kind: 'error', code: 'upload_error', message };
      }
      ctx.uploadId = up.uploadId;
      return null;
    };

    // A protected design whose print file is gone (or never was known here): the customer makes a new design. Nothing is uploaded.
    const expired = (): FlowResult => ({ kind: 'error', code: 'design_expired', message: builder.ai.errors.design_expired });

    // A protected, stretched design: the server makes the stretched upload from the stored print file (no file leaves the browser).
    const makeProtectedStretch = async (): Promise<FlowResult | null> => {
      const prepare = input.stretch?.prepareProtected;
      if (!prepare) return expired();
      deps.onPhase('uploading');
      const made = await prepare();
      if (!made.ok) {
        if (made.error === 'upload_missing') return expired();
        if (made.error === 'rate_limited') return { kind: 'error', code: 'rate_limited', message: common.errors.rateLimited };
        return { kind: 'degraded', reason: `stretch:${made.error}` };
      }
      ctx.uploadId = made.uploadId;
      deps.remember?.(ctx); // a retry after a reload sends this same upload id (the server replays an order only for it)
      return null;
    };

    const body = (): OrderRequest => ({
      orderId: ctx.orderId,
      uploadId: ctx.uploadId as string,
      spec: input.spec,
      material: input.material,
      stickers: input.stickers,
      sheets: input.sheets,
      customer: input.customer,
      ...(input.aiUploadId ? { aiUploadId: input.aiUploadId } : {}),
    });

    // The file that is sent: the stretched design when the size is stretched (made now, at the first send), else the file itself.
    const fileToSend = (): Promise<File> | File => (input.stretch ? input.stretch.prepare() : input.design.file);

    if (!ctx.uploadId) {
      // A stretched file is drawn for this size only: marked like the rasterised JPG so a changed size never reuses it.
      if (input.stretch) ctx.rastered = true;
      if (input.protectedAi) {
        // Never `design.file`: it is only the preview.
        if (!input.stretch) return expired();
        const failed = await makeProtectedStretch();
        if (failed) return failed;
      } else {
        const failed = await doUpload(await fileToSend());
        if (failed) return failed;
      }
    }

    deps.onPhase('processing');
    let res = await deps.postOrder(body());

    if (!res.ok && res.error === 'upload_missing' && input.protectedAi) {
      // The stored upload is gone. Only a server-stretched copy can be made again (once), from the original; otherwise the design expired.
      if (!input.stretch?.prepareProtected || !input.aiUploadId || ctx.uploadId === input.aiUploadId) return expired();
      ctx.uploadId = undefined;
      ctx.rastered = true;
      const failed = await makeProtectedStretch();
      if (failed) return failed;
      deps.onPhase('processing');
      res = await deps.postOrder(body());
      if (!res.ok && res.error === 'upload_missing') return expired();
    } else if (!res.ok && res.error === 'upload_missing' && ctx.seeded) {
      // The AI design's (or an earlier attempt's) upload is gone (purged): send the design file itself, once.
      ctx.seeded = false;
      ctx.rastered = Boolean(input.stretch);
      ctx.uploadId = undefined;
      const failed = await doUpload(await fileToSend());
      if (failed) return failed;
      deps.onPhase('processing');
      res = await deps.postOrder(body());
    }

    if (!res.ok && res.error === 'needs_raster' && !ctx.rastered && input.design.kind === 'pdf' && !input.protectedAi) {
      ctx.rastered = true;
      let blob = await deps.rasterise(input.design.file, deps.targetDpi, input.spec);
      // A very detailed page at the pixel cap can still be over the upload limit: render once more
      // with the pixel count scaled down (about 0.8 x limit / size) so the upload is not refused.
      const limit = deps.maxUploadMb * 1024 * 1024;
      if (blob.size > limit) {
        blob = await deps.rasterise(input.design.file, deps.targetDpi * Math.sqrt((0.8 * limit) / blob.size), input.spec);
      }
      const jpg = new File([blob], input.design.file.name.replace(/\.pdf$/i, '') + '.jpg', { type: 'image/jpeg' });
      const failed = await doUpload(jpg);
      if (failed) return failed;
      deps.onPhase('processing');
      res = await deps.postOrder(body());
    }

    if (res.ok) return { kind: 'ok', response: res };
    if (res.error === 'server_error') return { kind: 'degraded', reason: 'order:server_error' };
    // The order route's guard (a protected design only prints from its own upload): not in OrderError, which the contract does not list.
    if ((res.error as string) === 'design_expired') return expired();
    const message =
      res.error === 'invalid_quantity' ? builder.quantity.errors.invalid_quantity : (order.errors[res.error] ?? res.message ?? common.errors.generic);
    return { kind: 'error', code: res.error, message };
  } catch (e) {
    return { kind: 'degraded', reason: e instanceof Error ? e.message : 'unknown', error: e };
  }
}
