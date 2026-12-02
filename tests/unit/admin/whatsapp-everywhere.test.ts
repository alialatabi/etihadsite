/**
 * Every WhatsApp button in /admin opens the orders list's message picker. This file checks what each screen hands the
 * picker (name, order number and total only when that target really has them) and that nothing else in /admin builds
 * a wa.me link. No JSX (the glob is *.test.ts).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { admin } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import type { AiGenerationRecord, OrderRecord, WhatsappMessage } from '@/lib/types';
import { spy } from './whatsapp-spy';

const store = vi.hoisted(() => ({
  customers: [] as unknown[],
  orders: [] as unknown[],
  leads: [] as unknown[],
  generations: [] as unknown[],
}));
const MESSAGES: WhatsappMessage[] = [{ name: 'ترحيب', text: 'هلا {الاسم}' }];

vi.mock('@/app/admin/orders/WhatsappPicker', async () => (await import('./whatsapp-spy')).pickerMock());
vi.mock('@/lib/auth/guard', () => ({ requireAdmin: async () => undefined }));
vi.mock('@/lib/settings', () => ({
  getSettings: async () => ({ retentionDays: 3650, whatsappMessages: MESSAGES, ai: { perIpDailyLimit: 5, siteDailyLimit: 100 } }),
}));
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({
    listCustomers: async () => store.customers,
    listOrders: async () => store.orders,
    getOrder: async (id: string) => (store.orders as OrderRecord[]).find((o) => o.orderId === id) ?? null,
    aiListLeads: async () => store.leads,
    aiListGenerations: async () => ({ rows: store.generations, total: store.generations.length }),
    aiListBlocks: async () => [],
    aiUsage: async () => [],
  }),
}));
vi.mock('@/app/admin/designs/actions', () => ({
  blockIpAction: vi.fn(),
  unblockIpAction: vi.fn(),
  blockPhoneAction: vi.fn(),
  unblockPhoneAction: vi.fn(),
  deleteDesignAction: vi.fn(),
}));
vi.mock('@/app/admin/designs/SheetDownloadButton', () => ({ SheetDownloadButton: () => null }));
vi.mock('@/components/admin/SheetPdfPreview', () => ({ SheetPdfPreview: () => null }));
vi.mock('@/app/admin/orders/[orderId]/StatusForm', () => ({ StatusForm: () => null }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  useRouter: () => ({ refresh() {} }),
}));

import CustomersPage from '@/app/admin/customers/page';
import { CustomersTable } from '@/app/admin/customers/CustomersTable';
import type { CustomerRow } from '@/app/admin/customers/filter';
import { DesignGrid, type DesignOrderInfo } from '@/app/admin/designs/DesignGrid';
import DesignsPage from '@/app/admin/designs/page';
import PhonesPage from '@/app/admin/designs/phones/page';
import OrderDetailPage from '@/app/admin/orders/[orderId]/page';

const PHONE = '9647701234567';
const LEAD_PHONE = '9647709876543';

beforeEach(() => {
  spy.reset();
  store.customers = [];
  store.orders = [];
  store.leads = [];
  store.generations = [];
});

function orderRecord(id: string, o: { name?: string; total: number | null }): OrderRecord {
  return {
    orderId: id,
    displayNo: `EP-261201-${id.slice(-4)}`,
    createdAt: '2026-12-01T10:00:00.000Z',
    status: 'new',
    spec: { shape: 'circle', widthUm: 30000, heightUm: 30000 },
    layout: { cols: 6, rows: 9, countPerSheet: 54, rotated: false, cellWidthUm: 30000, cellHeightUm: 30000, gapXUm: 2000, gapYUm: 0 },
    design: { kind: 'png', originalName: 'a.png', bytes: 3, pxWidth: 10, pxHeight: 10, effectiveDpi: 300 },
    price: {
      material: 'paper',
      sheets: 20,
      unitBaseIqd: 1000,
      discountPercent: 0,
      unitPriceIqd: 1000,
      subtotalIqd: 20000,
      deliveryFeeIqd: 5000,
      ...(o.total === null ? {} : { totalIqd: o.total }),
      totalStickers: 1080,
      perStickerIqd: 20,
    },
    customer: { name: o.name ?? '', phone: PHONE, governorate: 'بغداد', district: 'x', landmark: 'y' },
    files: { designPath: 'uploads/1.bin', pdfPath: 'orders/1.pdf' },
    notified: { telegram: 'skipped' },
  } as unknown as OrderRecord;
}

const generation = (id: string, over: Partial<AiGenerationRecord> = {}): AiGenerationRecord => ({
  id: `gen_${id}`,
  createdAt: '2026-12-01T10:00:00Z',
  day: '2026-12-01',
  ip: '192.0.2.10',
  ipKey: 'ab'.repeat(32),
  shape: 'circle',
  corners: 'rounded',
  widthUm: 30_000,
  heightUm: 30_000,
  idea: 'فكرة',
  lines: [],
  hasRefs: false,
  model: 'm',
  uploadId: `upload_${id}12345`,
  orderId: null,
  ...over,
});

describe('no admin file builds a WhatsApp link except the picker', () => {
  const root = path.join(process.cwd(), 'src', 'app', 'admin');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const f = path.join(dir, n);
      return statSync(f).isDirectory() ? files(f) : /\.(ts|tsx)$/.test(n) ? [f] : [];
    });

  it('whatsappUrl and wa.me appear in WhatsappPicker.tsx only', () => {
    const picker = path.join(root, 'orders', 'WhatsappPicker.tsx');
    const offenders = files(root)
      .filter((f) => f !== picker)
      .filter((f) => /whatsappUrl|wa\.me/.test(readFileSync(f, 'utf8')))
      .map((f) => path.relative(root, f));
    expect(offenders).toEqual([]);
  });
});

describe('DesignGrid', () => {
  const NOW = Date.parse('2026-12-02T12:00:00Z');
  const info: DesignOrderInfo = {
    displayNo: 'EP-261120-AB3C',
    customerName: 'علي',
    phone: PHONE,
    totalIqd: 25_000,
    pdfAvailable: true,
  };
  const render = (rows: AiGenerationRecord[], orders?: Record<string, DesignOrderInfo>) =>
    renderToStaticMarkup(createElement(DesignGrid, { rows, orders, nowMs: NOW }));

  it('an ordered card hands the picker the customer name, the order number and the total, in the card button size', () => {
    const html = render([generation('a', { orderId: 'order_12345678' })], { order_12345678: info });
    expect(spy.buttons).toHaveLength(1);
    expect(spy.buttons[0].order).toEqual({ phone: PHONE, name: 'علي', orderNo: 'EP-261120-AB3C', totalIqd: 25_000 });
    expect(spy.buttons[0].label).toBe(admin.designs.card.whatsapp);
    expect(spy.buttons[0].className).toContain('min-h-11');
    expect(html).not.toContain('wa.me');
  });

  it('a lead card (phone, no order) hands the picker the phone only', () => {
    const html = render([generation('b', { phone: LEAD_PHONE })]);
    expect(spy.buttons).toHaveLength(1);
    expect(spy.buttons[0].order).toEqual({ phone: LEAD_PHONE });
    expect(html).not.toContain('wa.me');
  });

  it('an order without a name: the placeholder is shown but never passed as a name', () => {
    const html = render([generation('c', { orderId: 'order_12345678' })], { order_12345678: { ...info, customerName: '' } });
    expect(spy.buttons[0].order.name).toBeUndefined();
    expect(html).toContain(admin.orders.noName);
  });

  it('a legacy order total (null) reaches the picker as null', () => {
    render([generation('d', { orderId: 'order_12345678' })], { order_12345678: { ...info, totalIqd: null } });
    expect(spy.buttons[0].order.totalIqd).toBeNull();
  });

  it('no WhatsApp button on an unordered card without a phone, or an ordered one whose order did not load', () => {
    render([generation('e'), generation('f', { orderId: 'order_12345678' })], {});
    expect(spy.buttons).toHaveLength(0);
  });
});

describe('designs page', () => {
  it('wraps the grid in ONE picker provider with the saved messages and passes the order total', async () => {
    store.generations = [generation('1', { orderId: 'order_12345678' })];
    store.orders = [orderRecord('order_12345678', { name: 'سعد', total: 31_000 })];
    const html = renderToStaticMarkup(await DesignsPage({ searchParams: Promise.resolve({}) }));
    expect(spy.providers).toEqual([MESSAGES]);
    expect(html.match(/data-wa-provider/g)).toHaveLength(1);
    expect(spy.buttons).toHaveLength(1);
    expect(spy.buttons[0].order).toMatchObject({ phone: PHONE, name: 'سعد', totalIqd: 31_000 });
    expect(html).not.toContain('wa.me');
  });
});

describe('phones page', () => {
  it('each phone card has the picker button with the full label and the phone only', async () => {
    store.leads = [
      {
        phone: LEAD_PHONE,
        firstAt: '2026-12-01T10:00:00.000Z',
        lastAt: '2026-12-01T10:00:00.000Z',
        designs: 1,
        blocked: false,
        blockedAt: null,
        ips: [],
      },
    ];
    const html = renderToStaticMarkup(await PhonesPage({ searchParams: Promise.resolve({}) }));
    expect(spy.providers).toEqual([MESSAGES]);
    expect(spy.buttons).toHaveLength(1);
    expect(spy.buttons[0].order).toEqual({ phone: LEAD_PHONE });
    expect(spy.buttons[0].label ?? whatsapp.send).toBe(whatsapp.send);
    expect(html).not.toContain('wa.me');
  });
});

describe('order detail page', () => {
  const detail = async (o: OrderRecord) => {
    store.orders = [o];
    return renderToStaticMarkup(
      await OrderDetailPage({ params: Promise.resolve({ orderId: o.orderId }), searchParams: Promise.resolve({}) }),
    );
  };

  it('one provider with the saved messages; the button gets name, order number and total, with the full label', async () => {
    const html = await detail(orderRecord('order_00000001', { name: 'زينب', total: 25_000 }));
    expect(spy.providers).toEqual([MESSAGES]);
    expect(spy.buttons).toHaveLength(1);
    expect(spy.buttons[0].order).toEqual({ phone: PHONE, name: 'زينب', orderNo: 'EP-261201-0001', totalIqd: 25_000 });
    expect(spy.buttons[0].label ?? whatsapp.send).toBe(whatsapp.send);
    expect(html).not.toContain('wa.me');
  });

  it('a legacy order without a name or a total: no name, total null', async () => {
    await detail(orderRecord('order_00000002', { total: null }));
    expect(spy.buttons[0].order.name).toBeUndefined();
    expect(spy.buttons[0].order.totalIqd).toBeNull();
  });
});

describe('customers', () => {
  const rowOf = (over: Partial<CustomerRow> = {}): CustomerRow => ({
    phone: PHONE,
    name: 'كريم',
    governorate: 'بغداد',
    district: 'الكرادة',
    landmark: 'قرب الجسر',
    ordersCount: 3,
    totalIqd: 90_000,
    lastLabel: '2026-12-01',
    lastDisplayNo: 'EP-261201-AAAA',
    lastOrderId: 'order_00000001',
    lastTotalIqd: 30_000,
    marketingOptIn: false,
    ...over,
  });
  const table = (rows: CustomerRow[]) => renderToStaticMarkup(createElement(CustomersTable, { rows }));

  it('mobile card and desktop row both open the picker: name, last order number, the LAST order total, short label', () => {
    const html = table([rowOf()]);
    expect(spy.buttons).toHaveLength(2);
    for (const b of spy.buttons) {
      expect(b.order).toEqual({ phone: PHONE, name: 'كريم', orderNo: 'EP-261201-AAAA', totalIqd: 30_000 });
      expect(b.label).toBe(admin.customers.whatsapp);
    }
    expect(html).not.toContain('wa.me');
  });

  it('a customer without a name: the placeholder is never passed as a name', () => {
    table([rowOf({ name: '' })]);
    expect(spy.buttons.every((b) => b.order.name === undefined)).toBe(true);
  });

  it('an unknown last order: no total (never the lifetime total)', () => {
    table([rowOf({ lastTotalIqd: undefined })]);
    expect(spy.buttons.every((b) => b.order.totalIqd === undefined)).toBe(true);
    expect(JSON.stringify(spy.buttons)).not.toContain('90000');
  });

  it('the page takes the last order total from listOrders and gives the table the saved messages once', async () => {
    store.customers = [
      {
        phone: PHONE,
        name: 'كريم',
        governorate: 'بغداد',
        district: 'x',
        landmark: 'y',
        ordersCount: 3,
        totalIqd: 90_000,
        lastOrderAt: '2026-12-01T10:00:00.000Z',
        lastDisplayNo: 'EP-261201-0001',
        lastOrderId: 'order_00000001',
      },
      {
        phone: LEAD_PHONE,
        name: 'نور',
        governorate: 'بغداد',
        district: 'x',
        landmark: 'y',
        ordersCount: 1,
        totalIqd: 12_000,
        lastOrderAt: '2026-12-01T10:00:00.000Z',
        lastDisplayNo: 'EP-261201-0002',
        lastOrderId: 'order_gone0000',
      },
    ];
    store.orders = [orderRecord('order_00000001', { name: 'كريم', total: 30_000 })];
    renderToStaticMarkup(await CustomersPage());
    expect(spy.providers).toEqual([MESSAGES]);
    const byPhone = (p: string) => spy.buttons.filter((b) => b.order.phone === p).map((b) => b.order);
    expect(byPhone(PHONE)[0]).toMatchObject({ orderNo: 'EP-261201-0001', totalIqd: 30_000 });
    // The last order was deleted: its total is unknown, and the lifetime total is NOT used instead.
    expect(byPhone(LEAD_PHONE)[0].totalIqd).toBeUndefined();
  });
});
