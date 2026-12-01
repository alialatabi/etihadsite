/** setOrderStatusAction: the order cards change a status without leaving the list. Storage is mocked. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderRecord } from '@/lib/types';

const revalidated: unknown[][] = [];
let loggedIn = true;
vi.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => void revalidated.push(a) }));
vi.mock('@/lib/auth/guard', () => ({
  requireAdmin: async () => {
    if (!loggedIn) throw new Error('NEXT_REDIRECT /admin/login');
  },
}));

const ORDER_ID = 'order-aaaaaaaaaaaaaaaaaa';
let result: OrderRecord | null | Error = null;
const updateOrder = vi.fn(async (...args: [string, { status?: string }]) => {
  void args;
  if (result instanceof Error) throw result;
  return result;
});
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({ updateOrder: (...a: [string, { status?: string }]) => updateOrder(...a) }),
}));

import { setOrderStatusAction } from '@/app/admin/orders/status-action';

const stored = { orderId: ORDER_ID, status: 'printing' } as unknown as OrderRecord;
const call = (orderId: unknown, status: unknown) => setOrderStatusAction(orderId as string, status as string);

beforeEach(() => {
  revalidated.length = 0;
  loggedIn = true;
  result = stored;
  updateOrder.mockClear();
  vi.restoreAllMocks();
});

describe('setOrderStatusAction', () => {
  it('saves a known status and refreshes the list and the order page', async () => {
    expect(await call(ORDER_ID, 'printing')).toEqual({ status: 'saved' });
    expect(updateOrder).toHaveBeenCalledWith(ORDER_ID, { status: 'printing' });
    expect(revalidated).toEqual([['/admin'], [`/admin/orders/${ORDER_ID}`]]);
  });

  it('accepts every status of the workflow', async () => {
    for (const s of ['new', 'printing', 'done', 'cancelled']) {
      expect(await call(ORDER_ID, s)).toEqual({ status: 'saved' });
    }
  });

  it('without a session it rejects (the guard redirects) and touches nothing', async () => {
    loggedIn = false;
    await expect(call(ORDER_ID, 'done')).rejects.toThrow('NEXT_REDIRECT');
    expect(updateOrder).not.toHaveBeenCalled();
    expect(revalidated).toEqual([]);
  });

  it('a redirect from the guard is not turned into "failed"', async () => {
    loggedIn = false;
    await expect(call(ORDER_ID, 'done')).rejects.toBeInstanceOf(Error);
  });

  it('arguments come from the browser: anything that is not a known id and status is invalid', async () => {
    for (const [id, status] of [
      [undefined, 'done'],
      [ORDER_ID, undefined],
      [null, null],
      [{ toString: () => ORDER_ID }, 'done'],
      [ORDER_ID, ['done']],
      [42, 'done'],
      ['../etc', 'done'],
      ['', 'done'],
      [ORDER_ID, 'shipped'],
      [ORDER_ID, ''],
      [ORDER_ID, 'constructor'],
    ] as const) {
      expect(await call(id, status)).toEqual({ status: 'invalid' });
    }
    expect(updateOrder).not.toHaveBeenCalled();
    expect(revalidated).toEqual([]);
  });

  it('an order that is not stored is "missing" and nothing is refreshed', async () => {
    result = null;
    expect(await call(ORDER_ID, 'done')).toEqual({ status: 'missing' });
    expect(revalidated).toEqual([]);
  });

  it('a storage error is "failed"; the log holds the order id and nothing else', async () => {
    result = new Error('secret detail 9647701234567');
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await call(ORDER_ID, 'done')).toEqual({ status: 'failed' });
    expect(revalidated).toEqual([]);
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain(ORDER_ID);
    expect(logged).not.toContain('secret detail');
    expect(logged).not.toContain('9647701234567');
  });
});
