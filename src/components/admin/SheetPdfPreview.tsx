'use client';

import { useEffect, useRef, useState } from 'react';
import { admin, fill } from '@/content/ar';
import { canvasToBlob, releaseCanvas } from '@/lib/design/canvas.client';
import { loadPdfjs, type PdfjsModule } from '@/lib/design/decode.client';
import { reportClientError } from '@/lib/monitoring/report.client';
import { cn } from '@/lib/utils';
import {
  SHEET_ASPECT,
  createJobSignal,
  createSerialQueue,
  previewCanvasWidth,
  type PreviewVariant,
} from './sheet-preview-logic';

type PdfDocument = Awaited<ReturnType<PdfjsModule['getDocument']>['promise']>;

/** One PDF is fetched + rasterised at a time across the whole page (the orders list can hold hundreds). */
const renderQueue = createSerialQueue();

/** Start loading a card preview when its box is within this distance of the viewport. */
const NEAR_VIEWPORT = '300px';

/**
 * Draws page 1 of an order's stored sheet PDF (GET /api/admin/files/<orderId>/pdf) onto a canvas.
 * The URL is fetched per render and never cached: on cloud storage it redirects to a 60 s signed link.
 * `card` waits until it is near the viewport; `large` starts at once. Never throws: failure shows a short message.
 * A `card` keeps a small JPEG of the drawing and frees the canvas at once: a list of hundreds of cards would
 * otherwise hold about 1.8 MB of pixels per drawn card for as long as the page lives, and a phone browser
 * that runs out of canvas memory answers with a null context. `large` (one per page) keeps its canvas.
 */
export function SheetPdfPreview({
  orderId,
  displayNo,
  variant,
  className,
}: {
  orderId: string;
  displayNo: string;
  variant: PreviewVariant;
  className?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(variant === 'large');
  // The orderId the result belongs to; null while loading.
  // `url` is the card's JPEG (an object URL), absent for `large`.
  const [done, setDone] = useState<{ orderId: string; ok: boolean; url?: string } | null>(null);

  // Set once this box's job has begun running; from then on leaving the viewport no longer cancels it.
  const startedRef = useRef(false);

  useEffect(() => {
    if (variant === 'large') return;
    const el = boxRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (!last) return;
        // Entering queues the job; leaving before its turn un-queues it (the effect below aborts it).
        if (last.isIntersecting) setNear(true);
        else if (!startedRef.current) setNear(false);
      },
      { rootMargin: NEAR_VIEWPORT },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [variant]);

  useEffect(() => {
    if (!near) return;
    startedRef.current = false;
    const ac = new AbortController();
    const { signal } = ac;
    renderQueue(async (): Promise<Blob | boolean> => {
      startedRef.current = true;
      const job = createJobSignal(signal);
      const js = job.signal;
      let pdf: PdfDocument | null = null;
      try {
        const canvas = canvasRef.current;
        if (!canvas) throw new Error('no canvas');
        const res = await fetch(`/api/admin/files/${encodeURIComponent(orderId)}/pdf`, { cache: 'no-store', signal: js });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = new Uint8Array(await res.arrayBuffer());
        if (signal.aborted) return false;
        if (js.aborted) throw new Error('timeout');
        const pdfjs = await loadPdfjs();
        const loading = pdfjs.getDocument({ data, isEvalSupported: false });
        const onLoadAbort = () => void loading.destroy().catch(() => undefined);
        js.addEventListener('abort', onLoadAbort);
        try {
          pdf = await loading.promise;
        } finally {
          js.removeEventListener('abort', onLoadAbort);
        }
        if (signal.aborted) return false;
        if (js.aborted) throw new Error('timeout');
        const page = await pdf.getPage(1);
        const base = page.getViewport({ scale: 1 });
        const scale = previewCanvasWidth(variant, window.devicePixelRatio) / base.width;
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const task = page.render({ canvas, canvasContext: ctx, viewport });
        const onAbort = () => task.cancel();
        js.addEventListener('abort', onAbort);
        try {
          await task.promise;
        } finally {
          js.removeEventListener('abort', onAbort);
        }
        if (signal.aborted) return false;
        // The white background is painted, so JPEG is safe.
        return variant === 'card' ? await canvasToBlob(canvas, 'image/jpeg', 0.85) : true;
      } finally {
        if (variant === 'card' && canvasRef.current) releaseCanvas(canvasRef.current);
        job.dispose();
        if (pdf) await pdf.destroy().catch(() => undefined);
      }
    }, signal).then(
      (result) => {
        // The object URL is made only now, after the abort check, so an aborted job leaks none.
        if (signal.aborted || !result) return;
        setDone({ orderId, ok: true, url: result instanceof Blob ? URL.createObjectURL(result) : undefined });
      },
      (e) => {
        if (signal.aborted) return;
        // A timeout, a cancelled fetch or an HTTP error (the server reports its own 5xx) is not reported; a chunk/worker load failure or a render error is ours to know about.
        if (e instanceof Error && e.name !== 'AbortError' && e.message !== 'timeout' && !e.message.startsWith('HTTP ')) {
          reportClientError(e, { where: 'admin.sheetPreview', tags: { orderId } });
        }
        setDone({ orderId, ok: false });
      },
    );
    return () => ac.abort();
  }, [near, orderId, variant]);

  const doneUrl = done?.url;
  useEffect(() => {
    if (!doneUrl) return;
    return () => URL.revokeObjectURL(doneUrl);
  }, [doneUrl]);

  const state = done && done.orderId === orderId ? (done.ok ? 'ready' : 'error') : 'loading';
  const baseLabel = fill(admin.preview.label, { no: displayNo });
  const label = state === 'error' ? `${baseLabel} - ${admin.preview.error}` : baseLabel;
  const card = variant === 'card';

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={label}
      aria-busy={state === 'loading'}
      style={{ aspectRatio: `${SHEET_ASPECT.width} / ${SHEET_ASPECT.height}` }}
      className={cn(
        'relative w-full overflow-hidden bg-white',
        card ? 'mx-auto max-w-[120px] rounded-sm shadow-card' : 'mx-auto max-w-[720px] rounded-sm shadow-raised',
        className,
      )}
    >
      <canvas
        ref={canvasRef}
        className={cn('absolute inset-0 block size-full', (state !== 'ready' || doneUrl) && 'invisible')}
        aria-hidden="true"
      />
      {state === 'ready' && doneUrl && done?.orderId === orderId ? (
        // eslint-disable-next-line @next/next/no-img-element -- a blob: URL made here; next/image has nothing to optimise
        <img src={doneUrl} alt="" decoding="async" aria-hidden="true" className="absolute inset-0 block size-full" />
      ) : null}
      {state !== 'ready' ? (
        <div
          className={cn(
            'absolute inset-0 flex items-center justify-center p-2 text-center font-sans text-ink-muted',
            // The card box is only 120px wide: 14px text, tight leading, long words may break, so the message fits.
            card ? 'break-words text-[14px] leading-[1.3]' : 'text-sm',
            state === 'loading' && 'animate-pulse bg-ground',
          )}
        >
          {state === 'error' ? admin.preview.error : admin.preview.loading}
        </div>
      ) : null}
    </div>
  );
}
