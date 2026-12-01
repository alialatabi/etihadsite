'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useId, useState, useTransition } from 'react';
import { btn, field } from '@/components/admin/kit';
import { admin, order } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import { ORDER_STATUSES, type OrderStatus } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useOrdersNotice } from './OrdersNotice';
import { setOrderStatusAction, type SetOrderStatusResult } from './status-action';

const FAILURE: Record<Exclude<SetOrderStatusResult['status'], 'saved'>, string> = {
  invalid: whatsapp.statusFailed,
  missing: admin.orders.telegramNotFound,
  failed: whatsapp.statusFailed,
};

/**
 * Status of one order card: a native select (a base-ui Select per card would be heavy on 1000 cards) and a
 * button. Not a form action: React resets an uncontrolled form after an action, which would put the select
 * back. `pick` is what the owner chose and has not saved yet; the select shows the server's value otherwise,
 * so after a save (the action revalidates the list) it follows the stored status. A pick is dropped when the
 * server status changes under it (another device, another card's save refreshing the list).
 * `orderNo` is for the note above the list that confirms a save whose card then leaves a filtered list.
 */
export function OrderStatusControl({ orderId, orderNo, status }: { orderId: string; orderNo: string; status: OrderStatus }) {
  const notice = useOrdersNotice();
  const [pick, setPick] = useState<OrderStatus | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [seen, setSeen] = useState(status);
  if (seen !== status) {
    // The stored status changed: a pick made against the old one no longer means anything. `message` stays, so
    // the «saved» text does not vanish when the revalidated list arrives.
    setSeen(status);
    setPick(null);
  }
  const [pending, startSave] = useTransition();
  const router = useRouter();
  const selectId = useId();
  const value = pick ?? status;

  const save = () => {
    if (value === status || pending) return;
    setMessage(null);
    startSave(async () => {
      try {
        const res = await setOrderStatusAction(orderId, value);
        if (res.status === 'saved') {
          // Before the refreshed list can arrive: the page decides there whether this card is still on it.
          notice.remember(orderId, { kind: 'status', no: orderNo });
          // State set after an await is urgent unless wrapped: Next resolves the action before it applies the
          // refreshed list, so without this the select would show the OLD status next to «saved» until the
          // whole list had rendered. In a transition they commit together with the new list.
          startTransition(() => {
            setPick(null);
            setMessage({ ok: true, text: whatsapp.statusSaved });
          });
        } else {
          setMessage({ ok: false, text: FAILURE[res.status] });
        }
      } catch (e) {
        setMessage({ ok: false, text: whatsapp.statusFailed });
        // A TypeError is a request that never got an answer (offline): a refresh then would swap the list for the
        // browser's error page. Anything else was answered, usually by the proxy's redirect of an expired session
        // (the POST is replayed and answered with JSON): the refresh sends the page to the login.
        if (!(e instanceof TypeError)) router.refresh();
      }
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={selectId} className={field.label}>
        {admin.detail.status}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          id={selectId}
          value={value}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.value as OrderStatus;
            setMessage(null);
            // Choosing the stored status again withdraws the pick.
            setPick(next === status ? null : next);
          }}
          className={cn(
            field.input,
            'min-w-0 border text-ink sm:flex-1 focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink',
          )}
        >
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {order.status[s]}
            </option>
          ))}
        </select>
        <button type="button" onClick={save} disabled={value === status || pending} className={cn(btn.outline, 'sm:shrink-0')}>
          {admin.orders.changeStatus}
        </button>
      </div>
      <p
        role="status"
        aria-live="polite"
        className={cn('text-[14px] leading-[1.4] empty:hidden', message?.ok ? 'text-ink' : 'text-brand-ink')}
      >
        {message?.text}
      </p>
    </div>
  );
}
