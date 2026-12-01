/**
 * An order opened from the list returns to that list: the card links carry `back`, the order page rebuilds it from
 * validated values only, and saving a status there keeps it. No JSX here (the glob is *.test.ts).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderRecord } from '@/lib/types';

let orders: OrderRecord[] = [];
const updated: unknown[][] = [];
vi.mock('@/lib/auth/guard', () => ({ requireAdmin: async () => undefined }));
vi.mock('@/lib/storage', async () => {
  const { fakeOrdersStorage } = await import('./fake-orders-storage');
  return {
    getStorage: () => ({
      ...fakeOrdersStorage(() => orders),
      getOrder: async (id: string) => orders.find((o) => o.orderId === id) ?? null,
      updateOrder: async (...a: unknown[]) => {
        updated.push(a);
        return null;
      },
    }),
  };
});
vi.mock('@/lib/settings', () => ({ getSettings: async () => ({ retentionDays: 3650, whatsappMessages: [] }) }));
vi.mock('@/components/admin/SheetPdfPreview', () => ({ SheetPdfPreview: () => null }));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  useRouter: () => ({ refresh() {} }),
}));
// The real form is a client component with a select; only the hidden `back` field matters here.
vi.mock('@/app/admin/orders/[orderId]/StatusForm', () => ({
  StatusForm: ({ back }: { back?: string }) => `STATUSFORM[${back ?? ''}]`,
}));

import OrdersPage from '@/app/admin/page';
import OrderDetailPage from '@/app/admin/orders/[orderId]/page';
import { updateOrderStatus } from '@/app/admin/actions';
import { admin } from '@/content/ar';

const record = (i: number): OrderRecord =>
  ({
    orderId: `order-${String(i).padStart(6, '0')}`,
    displayNo: `EP-261201-${1000 + i}`,
    createdAt: new Date(Date.UTC(2026, 10, 1, 10, 0, i)).toISOString(),
    status: 'new',
    spec: { shape: 'circle', widthUm: 30000, heightUm: 30000 },
    layout: { cols: 6, rows: 9, countPerSheet: 54, rotated: false, cellWidthUm: 30000, cellHeightUm: 30000, gapXUm: 2000, gapYUm: 0 },
    design: { kind: 'png', originalName: 'a.png', bytes: 3, pxWidth: 10, pxHeight: 10, effectiveDpi: 300 },
    price: { material: 'paper', sheets: 20, unitBaseIqd: 1000, discountPercent: 0, unitPriceIqd: 1000, subtotalIqd: 20000, deliveryFeeIqd: 5000, totalIqd: 25000, totalStickers: 1080, perStickerIqd: 20 },
    customer: { name: `زبون ${i}`, phone: '9647701234567', governorate: 'بغداد', district: 'x', landmark: 'y' },
    files: { designPath: `uploads/${i}.bin`, pdfPath: `orders/${i}.pdf` },
    notified: { telegram: 'skipped' },
  }) as unknown as OrderRecord;

beforeEach(() => {
  orders = [record(1), record(2)];
  updated.length = 0;
});

const list = async (sp: Record<string, string> = {}) => renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve(sp) }));
const detail = async (back?: string | string[]) =>
  renderToStaticMarkup(
    await OrderDetailPage({ params: Promise.resolve({ orderId: orders[0].orderId }), searchParams: Promise.resolve(back === undefined ? {} : { back }) }),
  );
/** The href of the anchor that holds the «back» label (class names can hold `>`, so cut by position, not by tag pattern). */
const hrefOfBack = (out: string) => {
  const at = out.indexOf(admin.detail.back);
  const open = out.lastIndexOf('<a ', at);
  return /href="([^"]*)"/.exec(out.slice(open, at))?.[1].replace(/&amp;/g, '&');
};

describe('card links', () => {
  it('the plain list links to the plain order page', async () => {
    const out = await list();
    expect(out).toContain(`href="/admin/orders/${orders[0].orderId}"`);
    expect(out).not.toContain('back=');
  });

  it('a filtered page links to the order page with its own query', async () => {
    const out = await list({ status: 'new', q: 'زبون' });
    const back = encodeURIComponent(new URLSearchParams({ q: 'زبون', status: 'new' }).toString());
    expect(out).toContain(`href="/admin/orders/${orders[0].orderId}?back=${back}"`);
  });
});

describe('the order page back link', () => {
  it('without back: plain /admin', async () => {
    expect(hrefOfBack(await detail())).toBe('/admin');
  });

  it('with back: the same list, rebuilt from validated values', async () => {
    const out = await detail('status=new&page=2&material=plastic&q=%D8%B2');
    expect(hrefOfBack(out)).toBe('/admin?q=%D8%B2&status=new&material=plastic&page=2');
    expect(out).toContain('STATUSFORM[q=%D8%B2&amp;status=new&amp;material=plastic&amp;page=2]');
  });

  it('a hostile back is reduced to nothing or to known values', async () => {
    for (const bad of ['https://evil.example/', '//evil.example', '/admin/login', 'javascript:alert(1)', 'status=bogus&page=-3&gov=المريخ']) {
      const out = await detail(bad);
      expect(hrefOfBack(out), bad).toBe('/admin');
      expect(out, bad).toContain('STATUSFORM[]');
    }
    expect(hrefOfBack(await detail(['status=done', 'status=new']))).toBe('/admin?status=done');
    expect(hrefOfBack(await detail('page=2&evil=1&or=(a)'))).toBe('/admin?page=2');
  });
});

describe('updateOrderStatus keeps the list', () => {
  const run = async (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    try {
      await updateOrderStatus(f);
    } catch (e) {
      return (e as Error).message;
    }
    return 'returned';
  };

  it('without back the redirect is the old one, byte for byte', async () => {
    expect(await run({ orderId: 'order-000001', status: 'done' })).toBe('REDIRECT /admin/orders/order-000001?updated=1');
    expect(updated).toEqual([['order-000001', { status: 'done' }]]);
  });

  it('with back the validated list query is added', async () => {
    const q = 'q=%D8%B2&status=new&page=2';
    expect(await run({ orderId: 'order-000001', status: 'done', back: 'status=new&q=%D8%B2&page=2&evil=1' })).toBe(
      `REDIRECT /admin/orders/order-000001?updated=1&back=${encodeURIComponent(new URLSearchParams(q).toString())}`,
    );
  });

  it('a hostile back adds nothing', async () => {
    expect(await run({ orderId: 'order-000001', status: 'done', back: 'https://evil.example/' })).toBe(
      'REDIRECT /admin/orders/order-000001?updated=1',
    );
  });
});
