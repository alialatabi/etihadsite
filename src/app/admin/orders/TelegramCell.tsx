'use client';

import { useActionState, useEffect, useRef, type Ref } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { btn } from '@/components/admin/kit';
import { admin } from '@/content/ar';
import { cn } from '@/lib/utils';
import { useOrdersNotice } from './OrdersNotice';
import { resendTelegramAction, type TelegramResendState } from './telegram-action';

const c = admin.orders;

/**
 * Owner's decision (2026-11-21): a delivered order shows a plain GREEN check. This overrides
 * the Softy rule "green only for WhatsApp". `text-success` (#166534) is 7:1 on white.
 */
export function TelegramSentMark({ markRef }: { markRef?: Ref<HTMLSpanElement> }) {
  return (
    <span ref={markRef} tabIndex={markRef ? -1 : undefined} title={c.telegramSent} className="inline-flex items-center outline-offset-2">
      <CheckCircle2 aria-hidden className="size-6 text-success" />
      <span className="sr-only">{c.telegramSent}</span>
    </span>
  );
}

const MESSAGES: Record<Exclude<TelegramResendState['status'], 'idle' | 'sent'>, string> = {
  failed: c.telegramResendFailed,
  not_configured: c.telegramNotConfigured,
  missing_file: c.telegramFileMissing,
  not_found: c.telegramNotFound,
};

/**
 * Telegram block of an order card for an order that has NOT reached Telegram: why, and a button to send
 * the print PDF now. `pdfPurged` (older than the retention) replaces the button with a note: the file is
 * gone. The card has its own «تنزيل ورقة A4», so there is no second download here.
 * `orderNo` is for the note above the list that confirms a send whose card then leaves a filtered list.
 */
export function TelegramCell({
  orderId,
  orderNo,
  reason,
  pdfPurged,
}: {
  orderId: string;
  orderNo: string;
  reason: string;
  pdfPurged: boolean;
}) {
  const notice = useOrdersNotice();
  const [state, action, pending] = useActionState<TelegramResendState, FormData>(
    async (prev, formData) => {
      const res = await resendTelegramAction(prev, formData);
      // Before the refreshed list can arrive (and remove this card from a «not sent» filter).
      if (res.status === 'sent') notice.remember(orderId, { kind: 'telegram', no: orderNo });
      return res;
    },
    { status: 'idle' },
  );

  // After a successful send the form (and the focused button) is removed: move focus to the
  // check mark, whose sr-only text is then read out. The status region below stays mounted.
  const sent = state.status === 'sent';
  const markRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (sent) markRef.current?.focus();
  }, [sent]);

  const message = state.status === 'idle' || state.status === 'sent' ? null : MESSAGES[state.status];
  return (
    <div className="flex w-full flex-col gap-2 whitespace-normal">
      {sent ? (
        <TelegramSentMark markRef={markRef} />
      ) : (
        <>
          <span className="text-[14px] leading-[1.4] text-ink-soft">{reason}</span>
          {pdfPurged ? (
            <span className="text-[14px] leading-[1.4] text-brand-ink">{c.telegramFileMissing}</span>
          ) : (
            <form action={action} className="flex flex-col gap-2">
              <input type="hidden" name="orderId" value={orderId} />
              <button type="submit" disabled={pending} className={cn(btn.ink, 'w-full')}>
                {pending ? c.telegramSending : c.telegramResend}
              </button>
            </form>
          )}
        </>
      )}
      <p role="status" aria-live="polite" className="text-[14px] leading-[1.4] text-brand-ink empty:hidden">
        {message}
      </p>
    </div>
  );
}
