import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SearchX } from 'lucide-react';
import { AdminPageHeader, EmptyState, btn } from '@/components/admin/kit';
import { fillLtr } from '@/components/fill-ltr';
import { ORDERS_PAGE_SIZE } from '@/config/defaults';
import { admin } from '@/content/ar';
import { ordersList } from '@/content/ar/orders-list';
import { requireAdmin } from '@/lib/auth/guard';
import { count } from '@/lib/plural';
import { getSettings } from '@/lib/settings';
import { getStorage } from '@/lib/storage';
import { ORDER_STATUSES } from '@/lib/types';
import type { OrderListFilter, StorageAdapter } from '@/lib/types';
import { isPdfPurged } from './_lib';
import { ordersHref, ordersQuery, parseOrderFilters } from './orders/filters';
import { OrderCard } from './orders/OrderCard';
import { OrdersFilterBar, type StatusCounts } from './orders/OrdersFilterBar';
import { OrdersNoticeProvider } from './orders/OrdersNotice';
import { OrdersPager } from './orders/OrdersPager';
import { WhatsappPickerProvider } from './orders/WhatsappPicker';

export const dynamic = 'force-dynamic';
/** The "send to Telegram" button runs resendTelegramAction under this page's limit (sendTelegram aborts after 25 s). */
export const maxDuration = 60;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * How many orders each status chip shows: «all» and each status, under the OTHER active filters (the status one is
 * what the chip changes). Count-only requests (`limit: 0`); a failed one only hides its number.
 */
async function statusCounts(storage: StorageAdapter, filter: OrderListFilter): Promise<StatusCounts> {
  const others: OrderListFilter = { ...filter };
  delete others.status;
  const total = (status?: (typeof ORDER_STATUSES)[number]) =>
    storage.listOrdersPage({ limit: 0, offset: 0, ...others, ...(status ? { status } : {}) }).then(
      (r) => r.total,
      () => null,
    );
  const [all, ...each] = await Promise.all([total(), ...ORDER_STATUSES.map((s) => total(s))]);
  return { all, ...Object.fromEntries(ORDER_STATUSES.map((s, i) => [s, each[i]])) } as StatusCounts;
}

/**
 * Orders as cards, one page at a time (a phone shows one card per row, a computer two or three). Search, status and
 * the other filters are applied in storage (`listOrdersPage`): the browser only ever gets this page's cards and
 * counts. One client provider owns the single WhatsApp picker dialog and another keeps the «this order left the
 * list» note across the refresh. `isPdfPurged` is decided here so a card stays a plain function.
 */
export default async function OrdersPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const { echo, filter, page, active, detailCount } = parseOrderFilters(sp);
  const storage = getStorage();

  const [result, settings, counts] = await Promise.all([
    storage.listOrdersPage({ limit: ORDERS_PAGE_SIZE, offset: (page - 1) * ORDERS_PAGE_SIZE, ...filter }),
    getSettings(),
    statusCounts(storage, filter),
  ]);

  // A page past the end (orders were deleted or moved by a filter since the link was made): the last page instead.
  const pages = Math.max(1, Math.ceil(result.total / ORDERS_PAGE_SIZE));
  if (page > pages) redirect(ordersHref(echo, { page: pages }));

  const orders = result.rows;
  const retentionDays = settings.retentionDays;
  // Only the messages go to the browser (this page is admin only), never the whole settings object.
  const messages = settings.whatsappMessages ?? [];
  const now = new Date();
  const noOrdersAtAll = !active && result.total === 0;
  /** This list's own query: an order opened from here returns to it. */
  const listQuery = ordersQuery(echo, { page });
  const clear = (
    <Link href="/admin" prefetch={false} className={btn.outline}>
      {admin.designs.filters.clear}
    </Link>
  );

  return (
    <section className="flex flex-col gap-4">
      <AdminPageHeader title={admin.orders.title} className="!mb-2" />

      {noOrdersAtAll ? null : <OrdersFilterBar values={echo} counts={counts} detailCount={detailCount} />}

      {active && orders.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p role="status" className="text-[15px] font-medium text-ink-muted">
            {fillLtr(ordersList.found, { n: result.total, unit: <>{count(result.total, admin.designs.orderPlural)}</> })}
          </p>
          {clear}
        </div>
      ) : null}

      {/* Keyed by the list being shown: a note about an order must not follow the owner to another filter or page. A refresh after a save keeps the key (same query); a redirect to the last page changes it, which the note's own sessionStorage copy covers. */}
      <OrdersNoticeProvider key={listQuery} ids={orders.map((o) => o.orderId)} renderedAt={now.getTime()}>
        {orders.length === 0 ? (
          noOrdersAtAll ? (
            <EmptyState title={admin.orders.empty} />
          ) : (
            <EmptyState icon={SearchX} title={ordersList.noResult}>
              <p>{ordersList.noResultHint}</p>
              <div className="mt-3">{clear}</div>
            </EmptyState>
          )
        ) : (
          <WhatsappPickerProvider messages={messages}>
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {orders.map((o) => (
                <li key={o.orderId} className="min-w-0">
                  <OrderCard o={o} pdfPurged={isPdfPurged(o.createdAt, retentionDays, now)} listQuery={listQuery} />
                </li>
              ))}
            </ul>
          </WhatsappPickerProvider>
        )}
      </OrdersNoticeProvider>

      <OrdersPager values={echo} page={page} pages={pages} />
    </section>
  );
}
