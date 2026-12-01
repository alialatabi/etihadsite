'use client';

import Link from 'next/link';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { btn } from '@/components/admin/kit';
import { iconBtnCls, typeCls } from '@/components/curves';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { whatsapp } from '@/content/ar/whatsapp';
import { whatsappUrl } from '@/lib/parse/phone';
import type { WhatsappMessage } from '@/lib/types';
import { fillWhatsappMessage, hasUnfillableToken } from '@/lib/whatsapp-message';
import { cn } from '@/lib/utils';

/**
 * What the picker needs from the person (and the order, when there is one): nothing else reaches the dialog.
 * `orderNo` and `totalIqd` are `undefined` for a target with NO order (a lead from the phone gate): their tokens are
 * then removed and the dialog says so. A customer whose last order is not in the loaded list keeps its `orderNo` with
 * `totalIqd` `undefined`: only the total token is removed and the dialog says the total is unknown. `totalIqd: null` is
 * an order whose price is unknown (legacy) and still reads «يُحدد عند التأكيد».
 */
export interface PickerOrder {
  /** Normalised digits, "9647XXXXXXXXX". */
  phone: string;
  name?: string;
  orderNo?: string;
  totalIqd?: number | null;
}

const FOCUS = 'focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink';

const CHOICE = cn(
  'block min-h-11 rounded-xl bg-ground p-4 text-start transition-shadow hover:shadow-raised motion-reduce:transition-none',
  FOCUS,
);

/**
 * The list inside the dialog: one link per saved message (its text filled for THIS order, built only
 * now that the dialog is open for it), then the chat without a message. With no saved messages it says so
 * and points to the settings section. Plain links with `target="_blank"`: WhatsApp opens on the customer's chat.
 * Only the message list scrolls (the title row with the close button above and the plain-chat link below stay in
 * view); long words and links in a message break instead of widening the dialog.
 */
export function PickerChoices({
  messages,
  order,
  onChoose,
}: {
  messages: readonly WhatsappMessage[];
  order: PickerOrder;
  /** Called when a link is followed, so the dialog closes. */
  onChoose: () => void;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-3">
      {messages.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-[15px] leading-normal text-ink-soft">{whatsapp.dialog.empty}</p>
          <Link
            href="/admin/settings#whatsapp-messages"
            onClick={onChoose}
            className={cn('inline-flex min-h-11 items-center font-medium text-brand underline-offset-4 hover:underline', FOCUS)}
          >
            {whatsapp.dialog.toSettings}
          </Link>
        </div>
      ) : (
        <ul className="-mx-3 -my-1.5 flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-1.5">
          {messages.map((m) => {
            const filled = fillWhatsappMessage(m.text, {
              name: order.name,
              orderNo: order.orderNo,
              totalIqd: order.totalIqd,
            });
            const short = hasUnfillableToken(m.text, order);
            return (
              <li key={m.name} className="shrink-0">
                <a
                  href={whatsappUrl(order.phone, filled)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onChoose}
                  className={CHOICE}
                >
                  <span className="block text-[16px] font-bold text-ink [overflow-wrap:anywhere]">{m.name}</span>
                  <span className="mt-1 line-clamp-3 whitespace-pre-line text-[15px] leading-normal text-ink-soft [overflow-wrap:anywhere]">
                    {filled}
                  </span>
                </a>
                {short ? (
                  <p className="mt-1.5 px-1 text-[14px] leading-normal text-ink-muted [overflow-wrap:anywhere]">
                    {(order.orderNo?.trim() ?? '') === '' ? whatsapp.dialog.cannotFill : whatsapp.dialog.cannotFillTotal}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <a
        href={whatsappUrl(order.phone)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onChoose}
        className={cn(btn.outline, 'w-full shrink-0')}
      >
        <MessageCircle aria-hidden className="size-5" />
        {whatsapp.dialog.noMessage}
      </a>
    </div>
  );
}

interface PickerApi {
  open: (order: PickerOrder, trigger: HTMLElement) => void;
}
const PickerContext = createContext<PickerApi | null>(null);

/**
 * ONE dialog for the whole orders list (1000 cards must not each carry a dialog). A card's
 * `WhatsappButton` opens it for its order; the filled texts are built for that order only.
 * The messages come from the server page (they are never sent to a visitor, see `toPublicSettings`).
 */
export function WhatsappPickerProvider({
  messages,
  children,
}: {
  messages: readonly WhatsappMessage[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Kept after closing so the content does not vanish during the close animation.
  const [order, setOrder] = useState<PickerOrder | null>(null);
  // The button that opened the dialog: focus goes back to it on close.
  const triggerRef = useRef<HTMLElement | null>(null);

  const openFor = useCallback((next: PickerOrder, trigger: HTMLElement) => {
    triggerRef.current = trigger;
    setOrder(next);
    setOpen(true);
  }, []);
  const api = useMemo<PickerApi>(() => ({ open: openFor }), [openFor]);
  const close = useCallback(() => setOpen(false), []);

  return (
    <PickerContext.Provider value={api}>
      {children}
      <Dialog open={open} onOpenChange={(next) => setOpen(next)}>
        <DialogContent
          dir="rtl"
          showCloseButton={false}
          finalFocus={triggerRef}
          className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-hidden rounded-2xl p-6 shadow-raised ring-0 squircle sm:max-w-md"
        >
          <div className="flex shrink-0 items-start justify-between gap-3">
            <DialogTitle className={typeCls.h3}>{whatsapp.dialog.title}</DialogTitle>
            <DialogClose className={cn(iconBtnCls('ghost'), 'shrink-0')}>
              <X aria-hidden className="size-5" />
              <span className="sr-only">{whatsapp.dialog.close}</span>
            </DialogClose>
          </div>
          {order ? <PickerChoices messages={messages} order={order} onChoose={close} /> : null}
        </DialogContent>
      </Dialog>
    </PickerContext.Provider>
  );
}

/**
 * «إرسال رسالة على الواتساب»: opens the page's one dialog for this target. The same button everywhere in /admin
 * (order cards, the order page, the designs gallery, the phones list, the customers table); a page puts ONE
 * `WhatsappPickerProvider` around its buttons. Where space is tight a screen keeps its own shorter `label` and size:
 * `className` is merged over the full-width capsule, and `bare` drops the capsule for a screen that draws its own look
 * (the customers table link). Nothing else in /admin may build a wa.me link.
 */
export function WhatsappButton({
  order,
  className,
  label = whatsapp.send,
  bare = false,
  iconClassName = 'size-5',
}: {
  order: PickerOrder;
  className?: string;
  label?: string;
  bare?: boolean;
  iconClassName?: string;
}) {
  const picker = useContext(PickerContext);
  if (!picker) throw new Error('WhatsappButton must be inside WhatsappPickerProvider');
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(e) => picker.open(order, e.currentTarget)}
      className={bare ? className : cn(btn.whatsapp, 'w-full', className)}
    >
      <MessageCircle aria-hidden className={iconClassName} />
      {label}
    </button>
  );
}
