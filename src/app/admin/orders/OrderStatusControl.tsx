'use client';

import { useId, useState, useTransition } from 'react';
import { btn, field } from '@/components/admin/kit';
import { admin, order } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import { ORDER_STATUSES, type OrderStatus } from '@/lib/types';
import { cn } from '@/lib/utils';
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
 * so after a save (the action revalidates the list) it follows the stored status.
 */
export function OrderStatusControl({ orderId, status }: { orderId: string; status: OrderStatus }) {
  const [pick, setPick] = useState<OrderStatus | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const selectId = useId();
  const value = pick ?? status;

  const save = () => {
    if (value === status || pending) return;
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await setOrderStatusAction(orderId, value);
        if (res.status === 'saved') {
          setPick(null);
          setMessage({ ok: true, text: whatsapp.statusSaved });
        } else {
          setMessage({ ok: false, text: FAILURE[res.status] });
        }
      } catch {
        setMessage({ ok: false, text: whatsapp.statusFailed });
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
            setMessage(null);
            setPick(e.target.value as OrderStatus);
          }}
          className={cn(
            field.input,
            'min-w-0 flex-1 border text-ink focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink',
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
        className={cn('text-[14px] leading-[1.4] empty:hidden', message?.ok ? 'text-success' : 'text-brand-ink')}
      >
        {message?.text}
      </p>
    </div>
  );
}
