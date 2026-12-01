'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth/guard';
import { getStorage } from '@/lib/storage';
import { ID_RE } from '@/lib/storage/paths';
import { ORDER_STATUSES, type OrderStatus } from '@/lib/types';

/** What the browser is told: fixed states only, never the storage error. */
export type SetOrderStatusResult = { status: 'saved' | 'invalid' | 'missing' | 'failed' };

const isOrderStatus = (v: string): v is OrderStatus => (ORDER_STATUSES as readonly string[]).includes(v);

/**
 * Orders list: change one order's status and STAY on the list (`updateOrderStatus` in
 * `../actions.ts` redirects to the order page and is left as it is for the order page's form).
 * Called from a client component with plain arguments, so both come from the browser and are
 * checked here: the session first, then the types, the id shape and the status list.
 */
export async function setOrderStatusAction(orderId: string, status: string): Promise<SetOrderStatusResult> {
  await requireAdmin();
  if (typeof orderId !== 'string' || typeof status !== 'string') return { status: 'invalid' };
  if (!ID_RE.test(orderId) || !isOrderStatus(status)) return { status: 'invalid' };

  let updated;
  try {
    updated = await getStorage().updateOrder(orderId, { status });
  } catch {
    // The order id only: the error text can hold storage details.
    console.error('[order-status] could not save the status', orderId);
    return { status: 'failed' };
  }
  if (!updated) return { status: 'missing' };

  revalidatePath('/admin');
  revalidatePath(`/admin/orders/${orderId}`);
  return { status: 'saved' };
}
