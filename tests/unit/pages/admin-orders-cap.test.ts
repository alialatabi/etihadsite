/**
 * The admin orders list no longer reads listOrders() (so it has no 1000-order cap and no cap notice), and its
 * Telegram column. No JSX here (the glob is *.test.ts).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { OrderRecord } from '@/lib/types';
import type { PageQuery } from './fake-orders-storage';

let orders: OrderRecord[] = [];
const calls = vi.hoisted(() => [] as PageQuery[]);
vi.mock('@/lib/auth/guard', () => ({ requireAdmin: async () => undefined }));
vi.mock('@/lib/storage', async () => {
  const { fakeOrdersStorage } = await import('./fake-orders-storage');
  return { getStorage: () => fakeOrdersStorage(() => orders, calls) };
});
vi.mock('@/lib/settings', () => ({ getSettings: async () => ({ retentionDays: 30 }) }));
vi.mock('@/components/admin/SheetPdfPreview', () => ({ SheetPdfPreview: () => null }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  // OrderStatusControl refreshes the router after a failed save; static markup has no app router mounted.
  useRouter: () => ({ refresh() {} }),
}));

import OrdersPage from '@/app/admin/page';
import { ORDERS_PAGE_SIZE } from '@/config/defaults';
import { admin } from '@/content/ar';

function record(i: number): OrderRecord {
  const id = `order-${String(i).padStart(6, '0')}`;
  return {
    orderId: id,
    displayNo: 'EP-261201-ABCD',
    createdAt: '2026-11-20T10:00:00.000Z',
    status: 'new',
    spec: { shape: 'circle', widthUm: 30000, heightUm: 30000 },
    layout: { cols: 6, rows: 9, countPerSheet: 54, rotated: false, cellWidthUm: 30000, cellHeightUm: 30000, gapXUm: 2000, gapYUm: 0 },
    design: { kind: 'png', originalName: 'a.png', bytes: 3, pxWidth: 10, pxHeight: 10, effectiveDpi: 300 },
    price: {
      material: 'paper',
      sheets: 20,
      unitBaseIqd: null,
      discountPercent: 0,
      unitPriceIqd: null,
      subtotalIqd: null,
      deliveryFeeIqd: 5000,
      totalIqd: null,
      totalStickers: 1080,
      perStickerIqd: null,
    },
    customer: { phone: '9647701234567', governorate: 'بغداد', district: 'x', landmark: 'y' },
    files: { designPath: `uploads/${id}.bin`, pdfPath: `orders/${id}.pdf` },
    notified: { telegram: 'skipped' },
  } as OrderRecord;
}

const html = async (sp: Record<string, string> = {}) =>
  renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve(sp) }));

describe('admin orders list size', () => {
  it('the cap notice is gone: a full thousand orders show one page and no «last 1000» line', async () => {
    expect(admin.orders.capped).toBe('يظهر آخر 1000 طلب فقط.'); // the string stays (pinned), the page no longer shows it
    orders = Array.from({ length: 1000 }, (_, i) => record(i));
    calls.length = 0;
    const out = await html();
    expect(out).not.toContain(admin.orders.capped);
    expect(out.split('<article').length - 1).toBe(ORDERS_PAGE_SIZE);
    expect(calls[0]).toEqual({ limit: ORDERS_PAGE_SIZE, offset: 0 });
  });
});

describe('admin orders list Telegram column', () => {
  const withTelegram = (i: number, telegram: OrderRecord['notified']['telegram'], createdAt?: string) => ({
    ...record(i),
    notified: { telegram },
    ...(createdAt ? { createdAt } : {}),
  });

  it('sent: only the green check text, no buttons', async () => {
    orders = [withTelegram(1, 'sent')];
    const out = await html();
    expect(out).toContain(admin.orders.telegramSent);
    expect(out).not.toContain(admin.orders.telegramResend);
    expect(out).not.toContain(admin.orders.telegramDownload);
  });

  it('not sent: the send button; the PDF link is the card download button, not a second one in the Telegram block', async () => {
    orders = [withTelegram(2, 'failed', new Date().toISOString())];
    const out = await html();
    expect(out).not.toContain(admin.orders.telegramDownload);
    expect(out).toContain(admin.orders.downloadPdf);
    expect(out).toContain(admin.orders.telegramResend);
    expect(out.split(`/api/admin/files/${orders[0]?.orderId}/pdf`)).toHaveLength(2);
    expect(out).toContain(admin.orders.telegramFailed);
  });

  it('PDF older than the retention: no buttons, says the file is gone', async () => {
    orders = [withTelegram(3, 'skipped', '2020-01-01T00:00:00.000Z')];
    const out = await html();
    expect(out).toContain(admin.orders.telegramFileMissing);
    expect(out).not.toContain(admin.orders.telegramResend);
    expect(out).not.toContain(admin.orders.telegramDownload);
  });
});
