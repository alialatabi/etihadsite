/**
 * An in-memory stand-in for the part of the storage adapter the orders list page uses. Shared by the page tests
 * (it is not a *.test.ts file, so vitest does not run it). `listOrders` throws: the page must page in storage and
 * never read the whole list. `listOrdersPage` uses the same filter functions as the real adapters, and `calls`
 * records every query it received.
 */
import { matchesOrderFilter, resolveOrderFilter } from '@/lib/storage/order-filter';
import type { OrderListFilter, OrderRecord } from '@/lib/types';

export type PageQuery = { limit: number; offset: number } & OrderListFilter;

export function fakeOrdersStorage(get: () => OrderRecord[], calls: PageQuery[] = []) {
  return {
    listOrders: async (): Promise<OrderRecord[]> => {
      throw new Error('the orders page must not read listOrders');
    },
    listOrdersPage: async (q: PageQuery) => {
      calls.push(q);
      const r = resolveOrderFilter(q);
      if (!r) return { rows: [] as OrderRecord[], total: 0 };
      const list = get()
        .filter((o) => matchesOrderFilter(o, r))
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.orderId < b.orderId ? 1 : -1));
      return { rows: q.limit >= 1 ? list.slice(q.offset, q.offset + q.limit) : [], total: list.length };
    },
  };
}
