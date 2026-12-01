'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, MessageCircle } from 'lucide-react';
import { builder, common } from '@/content/ar';
import { Button } from '@/components/ui/button';
import { btnCls, Card, ctaCls, SectionTitle } from '@/components/curves';
import { cn } from '@/lib/utils';
import { whatsappHref } from '@/components/shell/whatsapp';
import { stretchedUpload } from '@/lib/design/stretch.client';
import { postProtectedStretch } from './orderApi';
import type { ShopSettings } from '@/lib/types';
import { MobilePreview, PreviewPanel } from './PreviewPanels';
import { RestoreSkeleton } from './RestoreSkeleton';
import { Stepper } from './Stepper';
import { DesignStep } from './steps/DesignStep';
import { DetailsStep } from './steps/DetailsStep';
import { QuantityStep } from './steps/QuantityStep';
import { SizeStep } from './steps/SizeStep';
import { StartStep } from './steps/StartStep';
import { stretchSubmit } from './size-lock';
import { useAiDesign } from './ai/useAiDesign';
import { aiBusy, phoneGateOpen, resultShown, showViewResult } from './ai/ai-logic';
import { PhoneGateDialog } from './ai/PhoneGateDialog';
import { CUSTOMER_FIELD_IDS, STEPS, seedUploadId, toCustomerInfo } from './logic';
import { submitExtras } from './multi-logic';
import { useBuilder } from './useBuilder';
import { useSubmitOrder } from './useSubmitOrder';

const TITLES = {
  shape: builder.ai.title,
  design: builder.upload.title,
  size: builder.size.title,
  quantity: builder.quantity.title,
  details: builder.details.title,
} as const;

/** Height (px) of the bottom screen strip the floating WhatsApp button occupies (h-12 + bottom-4 + air). */
const FLOAT_STRIP_PX = 88;

/** The validated customer fields in form order (the key order of CUSTOMER_FIELD_IDS). */
const CUSTOMER_FIELD_KEYS = Object.keys(CUSTOMER_FIELD_IDS) as (keyof typeof CUSTOMER_FIELD_IDS)[];

/** `aiReady`: the server can design now (switch on, OpenAI key, secret); false shows the notice from the start. */
export function Builder({ settings, aiReady = true }: { settings: ShopSettings; aiReady?: boolean }) {
  const b = useBuilder(settings);
  const ai = useAiDesign(b, aiReady);
  const sub = useSubmitOrder(settings.maxUploadBytes);
  const { consumeRestoredStep } = b;
  // The phone gate: an AI result is on screen and this device has not given a phone yet. While it is open the dialog owns
  // focus (no step-heading focus below), and accept / retry are off (AiResult).
  const gateOpen = phoneGateOpen({ resultShown: ai.result !== undefined && resultShown(ai.phase, true), hasLead: b.hasLead });
  const gateOpenRef = useRef(gateOpen);
  useEffect(() => {
    gateOpenRef.current = gateOpen;
  }, [gateOpen]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const navRowRef = useRef<HTMLDivElement>(null);
  // The floating WhatsApp button sits at the start (right) edge, where Back lives, so at every screen
  // width it steps aside while the Back/Next row is inside the bottom strip of the screen, and also at
  // the very end of the page so it never hides the last lines of the footer.
  const [overNav, setOverNav] = useState(false);
  const [atPageEnd, setAtPageEnd] = useState(false);
  const floatHidden = overNav || atPageEnd;

  useEffect(() => {
    const row = navRowRef.current;
    if (!row || typeof IntersectionObserver === 'undefined') return;
    let io: IntersectionObserver | undefined;
    const watch = () => {
      io?.disconnect();
      io = new IntersectionObserver(([e]) => setOverNav(e.isIntersecting), {
        rootMargin: `${-Math.max(0, window.innerHeight - FLOAT_STRIP_PX)}px 0px 0px 0px`,
      });
      io.observe(row);
    };
    const measureEnd = () =>
      setAtPageEnd(window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - FLOAT_STRIP_PX);
    const onResize = () => {
      watch();
      measureEnd();
    };
    watch();
    measureEnd();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', measureEnd, { passive: true });
    return () => {
      io?.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', measureEnd);
    };
  }, []);

  // Move focus to the new step's heading when the step changes (not on first paint).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (consumeRestoredStep()) return; // a reload put the customer back on this step: do not scroll to it
    if (gateOpenRef.current) return; // the phone gate's focus trap is active
    headingRef.current?.focus({ preventScroll: false });
  }, [b.step, consumeRestoredStep]);

  const handleSubmit = () => {
    b.setShowErrors(true);
    const { errors, phoneE164 } = b.validation;
    const firstBad = CUSTOMER_FIELD_KEYS.find((k) => errors[k]);
    if (firstBad) {
      document.getElementById(CUSTOMER_FIELD_IDS[firstBad])?.focus();
      return;
    }
    if (!b.design || !b.spec || !b.material || b.stickers === null || b.sheets === null || b.quantityError || !b.layoutOk || !phoneE164) return;
    // Several designs: design 1 stays `design` / `spec`, the others go along with their own sizes. A single-design
    // order passes no `extras`, so its input (and request) are exactly what they were.
    const extras = b.multiActive ? submitExtras(b.extras, b.spec.shape) : undefined;
    if (extras === null) return;
    // The accepted AI design is already on the server: reuse its upload while it is still the design.
    const seed = seedUploadId({ aiUploadId: b.aiUploadId, aiFileId: b.aiFileId, fileId: b.fileId });
    // The lock is open and the typed ratio is not the design's: the stretched picture is what gets uploaded (made on
    // first use, here at submit), so that upload is never the accepted AI one. That generation is named for the «ordered» mark.
    const design = b.design;
    const spec = b.spec;
    // A protected AI design (the browser holds only a watermarked preview): the print file never leaves the server, so a
    // stretched copy is made there from the accepted upload, and no flow uploads `design.file`.
    const protectedAi = b.aiProtected;
    const plan = stretchSubmit({
      stretch: b.stretch,
      spec,
      seed,
      protectedAi,
      prepare: protectedAi ? () => Promise.reject(new Error('protected design is never stretched in the browser')) : () => stretchedUpload(design, spec, settings.maxUploadBytes),
      ...(protectedAi && seed ? { prepareProtected: () => postProtectedStretch({ uploadId: seed, shape: spec.shape, widthUm: spec.widthUm, heightUm: spec.heightUm }) } : {}),
    });
    void sub.submit(
      {
        design,
        spec,
        material: b.material,
        stickers: b.stickers,
        sheets: b.sheets,
        customer: toCustomerInfo(b.fields, phoneE164, b.marketingOptIn),
        ...(extras ? { extras } : {}),
        ...plan.add,
      },
      plan.seed,
    );
  };

  const isLast = b.step === STEPS.length - 1;
  // The AI path moves on through its own buttons («ولّد التصميم», «أكمل بهذا»): no generic Next while nothing is
  // accepted, nor while a try runs or a result (kept after a failed retry too) waits for «أكمل بهذا».
  const aiPending =
    b.mode === 'ai' &&
    ((b.stepId === 'shape' && !b.design) || (b.stepId === 'design' && showViewResult(ai.phase, ai.result !== undefined)));
  const showBack = b.step > 0 && !aiBusy(ai.phase, false);
  const hasNav = showBack || (!isLast && !aiPending);
  const title = b.stepId === 'design' && b.mode === 'ai' ? builder.steps.design : TITLES[b.stepId];
  const showStrip = b.stepId === 'size' || b.stepId === 'quantity';
  const inquiry = whatsappHref(settings.whatsapp);

  return (
    <div id="builder">{/* #builder links land below the sticky header: html scroll-padding-top (globals.css) */}
      <div className="mx-auto max-w-6xl px-4 pb-28 pt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10">
        <div className={cn('min-w-0 space-y-6', b.restoring && 'invisible relative')} aria-busy={b.restoring || undefined}>
          {b.restoring && <RestoreSkeleton />}
          <Stepper b={b} />

          {showStrip && <MobilePreview b={b} />}

          <Card>
            <SectionTitle ref={headingRef} tabIndex={-1} className="mb-6 outline-none">
              {title}
            </SectionTitle>

            {b.stepId === 'shape' && <StartStep b={b} ai={ai} />}
            {b.stepId === 'design' && <DesignStep b={b} ai={ai} />}
            {b.stepId === 'size' && <SizeStep b={b} />}
            {b.stepId === 'quantity' && <QuantityStep b={b} />}
            {b.stepId === 'details' && <DetailsStep b={b} submit={sub.state} onSubmit={handleSubmit} />}

            <div className={cn('mt-8 border-t border-line', !hasNav && 'hidden')} aria-hidden />
            <div ref={navRowRef} className={cn('mt-6 flex items-center justify-between gap-3', !hasNav && 'hidden')}>
              {/* While a try runs (counted and paid) the page stays on the progress: no Back. */}
              {showBack ? (
                <Button type="button" variant="outline" className={btnCls('outline')} onClick={b.back}>
                  <ArrowRight className="size-5" aria-hidden />
                  {common.actions.back}
                </Button>
              ) : (
                <span />
              )}
              {!isLast && !aiPending && (
                <Button
                  type="button"
                  disabled={!b.stepOk[b.stepId]}
                  onClick={b.next}
                  className={ctaCls('md')}
                >
                  {common.actions.next}
                  <ArrowLeft className="size-5" aria-hidden />
                </Button>
              )}
            </div>
          </Card>
        </div>

        <PreviewPanel b={b} />
      </div>

      {/* Public builder only (the /team designer has its own page). Cannot be closed: it ends when the phone is remembered. */}
      <PhoneGateDialog open={gateOpen} uploadId={ai.result?.uploadId} onRemember={b.rememberLead} />

      {inquiry && (
        <a
          href={inquiry}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'fixed bottom-4 start-4 z-40 inline-flex h-12 items-center gap-2 rounded-pill bg-[#25D366] px-5 text-sm font-semibold text-[#052e16] shadow-float transition-opacity focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink',
            floatHidden && 'pointer-events-none opacity-0',
          )}
          tabIndex={floatHidden ? -1 : undefined}
          aria-hidden={floatHidden ? true : undefined}
        >
          <MessageCircle className="size-5" aria-hidden />
          {common.nav.inquiry}
        </a>
      )}
    </div>
  );
}
