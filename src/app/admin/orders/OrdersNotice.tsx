'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fillLtr } from '@/components/fill-ltr';
import { ordersList } from '@/content/ar/orders-list';
import { cn } from '@/lib/utils';
import {
  NOTICE_STORE_KEY,
  parseStored,
  serializeStored,
  settleNotices,
  type GoneNotice,
  type PendingNotice,
  type StoredNotice,
} from './notice-logic';

interface NoticeApi {
  /** An action on this order just succeeded: say so above the list if the refreshed page no longer holds it. */
  remember: (orderId: string, notice: PendingNotice) => void;
}

const NOOP: NoticeApi = { remember: () => undefined };
const NoticeContext = createContext<NoticeApi>(NOOP);

/** Used by the status control and the Telegram block of a card. Outside the provider it does nothing. */
export function useOrdersNotice(): NoticeApi {
  return useContext(NoticeContext);
}

/** sessionStorage can be missing or throw (private window, blocked site data): the note then only works without a redirect. */
function readStore(): StoredNotice[] {
  try {
    return parseStored(window.sessionStorage.getItem(NOTICE_STORE_KEY), Date.now());
  } catch {
    return [];
  }
}
function writeStore(items: readonly StoredNotice[]): void {
  try {
    if (items.length === 0) window.sessionStorage.removeItem(NOTICE_STORE_KEY);
    else window.sessionStorage.setItem(NOTICE_STORE_KEY, serializeStored(items, Date.now()));
  } catch {
    // best effort
  }
}

const TEXT: Record<PendingNotice['kind'], string> = {
  status: ordersList.statusSavedGone,
  telegram: ordersList.telegramSentGone,
};

/**
 * Confirms a save or a Telegram send whose card left the list: under a filter a saved status can stop matching,
 * and then the card (with its «saved» line) is gone. A note ABOVE the results says so in a live region, and takes
 * focus when focus was inside the card that left (otherwise it would fall to the page start). While the card stays,
 * nothing happens here and the card keeps its own message.
 *
 * It must stay mounted across the refresh, so the page puts it around the whole result area (cards AND the empty
 * state: the card that left may have been the last one). `ids` are the orders of the page that rendered;
 * `renderedAt` changes on every server render, so a refresh that kept the same cards is noticed too.
 * When the saved card was the last one of the last page, the refresh redirects to the page before it, which mounts
 * a NEW provider: what it was told is therefore also kept in sessionStorage for a few seconds (and removed as soon
 * as it is settled), and a new provider reads it first.
 */
export function OrdersNoticeProvider({
  ids,
  renderedAt,
  children,
}: {
  ids: readonly string[];
  renderedAt: number;
  children: ReactNode;
}) {
  const pending = useRef(new Map<string, PendingNotice>());
  const focusedOrder = useRef<string | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const takeFocus = useRef(false);
  const [note, setNote] = useState<GoneNotice | null>(null);

  // Which card holds focus: the last focus event decides (a card that is removed fires no useful blur).
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target instanceof Element ? e.target.closest('[data-order-id]') : null;
      focusedOrder.current = el?.getAttribute('data-order-id') ?? null;
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  // A new render arrived (or a page mounted after a redirect): decide, for every order acted on, whether it is still here.
  const loaded = useRef(false);
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      for (const it of readStore()) {
        pending.current.set(it.orderId, { kind: it.kind, no: it.no });
        if (it.focused && focusedOrder.current === null) focusedOrder.current = it.orderId;
      }
    }
    if (pending.current.size === 0) return;
    const active = document.activeElement;
    const r = settleNotices(pending.current, ids, {
      focusedOrderId: focusedOrder.current,
      focusLost: !active || active === document.body,
    });
    pending.current.clear();
    writeStore([]);
    const last = r.gone[r.gone.length - 1];
    if (!last) return;
    takeFocus.current = r.focus;
    setNote(last);
  }, [renderedAt, ids]);

  // The note is in the DOM now: move focus to it when the card that held focus is gone.
  useEffect(() => {
    if (note && takeFocus.current) {
      takeFocus.current = false;
      noteRef.current?.focus();
    }
  }, [note]);

  const api = useMemo<NoticeApi>(
    () => ({
      remember: (orderId, notice) => {
        pending.current.set(orderId, notice);
        writeStore(
          [...pending.current].map(([id, n]) => ({ orderId: id, ...n, focused: focusedOrder.current === id })),
        );
      },
    }),
    [],
  );

  return (
    <NoticeContext.Provider value={api}>
      {/* The live region is always mounted (a region added together with its text is often not announced). */}
      <div
        ref={noteRef}
        role="status"
        aria-live="polite"
        tabIndex={-1}
        className={cn(
          'squircle rounded-xl bg-white px-4 py-3 text-[15px] font-medium leading-normal text-ink ring-1 ring-line empty:hidden',
          'focus:outline-solid focus:outline-[3px] focus:outline-offset-2 focus:outline-ink',
        )}
      >
        {note ? fillLtr(TEXT[note.kind], { no: note.no }) : null}
      </div>
      {children}
    </NoticeContext.Provider>
  );
}
