/**
 * /admin lists orders as cards. Static markup only (no JSX here: the glob is *.test.ts).
 * The preview and the dialog are replaced by markers so "one dialog for the whole page" and
 * "a purged order fetches nothing" are real assertions and not vacuous ones (a closed dialog renders
 * no markup, and the real preview renders a canvas only in the browser).
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { OrderRecord } from '@/lib/types';

let orders: OrderRecord[] = [];
let retentionDays = 3650;
const picked = vi.hoisted(() => [] as unknown[]);
vi.mock('@/lib/auth/guard', () => ({ requireAdmin: async () => undefined }));
vi.mock('@/lib/storage', async () => {
  const { fakeOrdersStorage } = await import('./fake-orders-storage');
  return { getStorage: () => fakeOrdersStorage(() => orders) };
});
vi.mock('@/lib/settings', () => ({
  getSettings: async () => ({ retentionDays, whatsappMessages: [{ name: 'ترحيب', text: 'هلا {الاسم}' }] }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  // OrderStatusControl refreshes the router after a failed save; static markup has no app router mounted.
  useRouter: () => ({ refresh() {} }),
}));
// The button renders none of its order data, so record what the card hands it (the real button still renders).
vi.mock('@/app/admin/orders/WhatsappPicker', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/app/admin/orders/WhatsappPicker')>();
  return {
    ...real,
    WhatsappButton: (p: Parameters<typeof real.WhatsappButton>[0]) => {
      picked.push(p.order);
      return createElement(real.WhatsappButton, p);
    },
  };
});
vi.mock('@/components/admin/SheetPdfPreview', () => ({
  SheetPdfPreview: function SheetPdfPreview(p: { orderId: string; variant: string }) {
    return createElement('div', { 'data-preview': p.orderId, 'data-variant': p.variant });
  },
}));
vi.mock('@/components/ui/dialog', () => {
  const part = (tag: string) =>
    function Part(p: { children?: unknown }) {
      return createElement(tag, { 'data-dialog-part': tag }, p.children as never);
    };
  return {
    Dialog: (p: { children?: unknown }) => createElement('div', { 'data-dialog': '' }, p.children as never),
    DialogContent: part('section'),
    DialogTitle: part('h2'),
    DialogDescription: part('p'),
    DialogClose: part('button'),
    DialogTrigger: part('button'),
  };
});

import { formatBaghdad } from '@/app/admin/_lib';
import { ORDERS_PAGE_SIZE } from '@/config/defaults';
import OrdersPage from '@/app/admin/page';
import { btn } from '@/components/admin/kit';
import { admin, common, order } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';

const ids = (i: number) => `order-${String(i).padStart(6, '0')}`;
const NO = (i: number) => `EP-261201-${String(1000 + i)}`;

function record(i: number, over: Record<string, unknown> = {}): OrderRecord {
  return {
    orderId: ids(i),
    displayNo: NO(i),
    createdAt: new Date().toISOString(),
    status: 'new',
    spec: { shape: 'circle', widthUm: 30000, heightUm: 30000 },
    layout: { cols: 6, rows: 9, countPerSheet: 54, rotated: false, cellWidthUm: 30000, cellHeightUm: 30000, gapXUm: 2000, gapYUm: 0 },
    design: { kind: 'png', originalName: 'a.png', bytes: 3, pxWidth: 10, pxHeight: 10, effectiveDpi: 300 },
    price: { material: 'paper', sheets: 20, unitBaseIqd: 1000, discountPercent: 0, unitPriceIqd: 1000, subtotalIqd: 20000, deliveryFeeIqd: 5000, totalIqd: 25000, totalStickers: 1080, perStickerIqd: 20 },
    customer: { name: 'علي', phone: '9647701234567', governorate: 'بغداد', district: 'x', landmark: 'y' },
    files: { designPath: `uploads/${ids(i)}.bin`, pdfPath: `orders/${ids(i)}.pdf` },
    notified: { telegram: 'skipped' },
    ...over,
  } as unknown as OrderRecord;
}

const multi = (i: number): OrderRecord =>
  record(i, {
    layout: { cols: 6, rows: 1, countPerSheet: 18, rotated: false, cellWidthUm: 30000, cellHeightUm: 30000, gapXUm: 2000, gapYUm: 0, designCount: 3, perDesign: 6 },
    designs: [
      { kind: 'png', originalName: 'one.png', bytes: 3, pxWidth: 10, pxHeight: 10, widthUm: 30000, heightUm: 30000 },
      { kind: 'jpeg', originalName: 'two.jpg', bytes: 3, pxWidth: 10, pxHeight: 10, widthUm: 25000, heightUm: 25000 },
      { kind: 'pdf', originalName: 'three.pdf', bytes: 3, pxWidth: 10, pxHeight: 10, widthUm: 40000, heightUm: 40000 },
    ],
    files: { designPath: 'uploads/one.bin', pdfPath: `orders/${ids(i)}.pdf`, designPaths: ['uploads/one.bin', 'uploads/two.bin', 'uploads/three.bin'] },
  });

const html = async (sp: Record<string, string> = {}) =>
  renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve(sp) }));
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const cards = (out: string) => out.split('<li').slice(1);

const text = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
/** Anchors that a screen reader can reach: not aria-hidden; name = aria-label, else the inner text. */
function reachableLinks(card: string): { href: string; name: string }[] {
  const out: { href: string; name: string }[] = [];
  for (const m of card.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    const attrs = m[1] ?? '';
    if (/aria-hidden="true"/.test(attrs)) continue;
    const href = /href="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const label = /aria-label="([^"]*)"/.exec(attrs)?.[1];
    out.push({ href, name: label ?? text(m[2] ?? '') });
  }
  return out;
}

describe('orders list as cards', () => {
  it('is a list of cards: grid classes, one li with a heading per order, no table', async () => {
    orders = [record(1), record(2), record(3)];
    const out = await html();
    expect(out).toContain('grid gap-4 md:grid-cols-2 xl:grid-cols-3');
    expect(out).not.toContain('<table');
    const list = cards(out);
    expect(list).toHaveLength(3);
    for (const c of list) {
      expect(c).toMatch(/<h2\b/);
    }
    expect(out).toContain('min-w-0');
  });

  it('keeps the empty state; no cap notice (the list pages in storage now)', async () => {
    orders = [];
    expect(await html()).toContain(admin.orders.empty);
    orders = Array.from({ length: 1000 }, (_, i) => record(i));
    expect(await html()).not.toContain(admin.orders.capped);
  });

  it('exactly one reachable link is named with the order number, and it opens the order', async () => {
    orders = [record(1), record(2)];
    for (const c of cards(await html())) {
      const no = /EP-261201-\d+/.exec(c)?.[0] ?? '';
      const named = reachableLinks(c).filter((l) => l.name.includes(no));
      expect(named).toHaveLength(1);
      expect(named[0]?.href).toMatch(/^\/admin\/orders\/order-\d+$/);
    }
  });

  it('the preview link is a bigger click target only: aria-hidden and out of the tab order', async () => {
    orders = [record(1)];
    const out = await html();
    const m = /<a\b[^>]*aria-hidden="true"[^>]*>/.exec(out)?.[0] ?? '';
    expect(m).toContain('tabindex="-1"');
    expect(m).toContain(`href="/admin/orders/${ids(1)}"`);
    expect(out).toContain(`data-preview="${ids(1)}"`);
    expect(out).toContain('data-variant="card"');
  });

  it('shows the customer, phone, governorate, shape and size, sheets, material and total', async () => {
    orders = [record(1)];
    const out = await html();
    expect(out).toContain('علي');
    expect(out).toContain('+9647701234567');
    expect(out).toContain('href="tel:+9647701234567"');
    expect(out).toContain('بغداد');
    expect(out).toContain('3 × 3 سم');
    expect(out).toContain(common.materials.paper);
    expect(out).toContain('25,000');
    expect(out).toContain(order.status.new);
  });

  it('the header holds the status pill (following the order) and the date', async () => {
    const stamp = '2026-11-20T10:00:00.000Z';
    // same createdAt: storage breaks the tie by order id, newest id first, so the second record is listed first
    orders = [record(1, { createdAt: stamp }), record(2, { status: 'done', createdAt: stamp })];
    const [b, a] = cards(await html());
    const head = (c: string | undefined) => (c ?? '').slice((c ?? '').indexOf('<header'), (c ?? '').indexOf('</header>'));
    expect(head(a)).toContain(order.status.new);
    expect(head(a)).toContain(formatBaghdad(stamp));
    // the status select also lists every label, so only the header says which one the order has
    expect(head(b)).toContain(order.status.done);
    expect(head(b)).not.toContain(order.status.new);
  });

  it('the WhatsApp button gets the phone, name, number and total of ITS order (legacy: no name, no total)', async () => {
    orders = [record(1), record(2, { price: undefined, customer: { phone: '9647701234568', governorate: 'x', district: 'x', landmark: 'y' } })];
    picked.length = 0;
    await html();
    // listed newest first: the same createdAt, so the higher order id comes first
    expect(picked).toEqual([
      { phone: '9647701234568', name: undefined, orderNo: NO(2), totalIqd: null },
      { phone: '9647701234567', name: 'علي', orderNo: NO(1), totalIqd: 25000 },
    ]);
  });

  it('every action of the order sits UNDER the preview (single and multi-design)', async () => {
    orders = [record(1), multi(2)];
    for (const c of cards(await html())) {
      const p = c.indexOf('data-preview=');
      expect(p).toBeGreaterThan(-1);
      const after = [
        whatsapp.send,
        admin.orders.call,
        whatsapp.details,
        '/pdf"',
        '/design',
        `>${admin.orders.columns.telegram}</p>`,
        '<select',
        admin.orders.changeStatus,
      ];
      // indexOf gives -1 for a missing item, which fails too
      for (const needle of after) expect(c.indexOf(needle, p), needle).toBeGreaterThan(p);
    }
  });

  it('a multi-design order says «N تصاميم» and has one download per design, no single-design link', async () => {
    orders = [multi(1)];
    const out = await html();
    expect(out).toContain('3 ');
    expect(out).toContain('تصاميم');
    for (const n of [1, 2, 3]) expect(out).toContain(`/api/admin/files/${ids(1)}/design-${n}`);
    expect(out).not.toContain(`/api/admin/files/${ids(1)}/design"`);
    expect(out).not.toContain('3 × 3 سم');
  });

  it('a single-design order has the original-design link', async () => {
    orders = [record(1)];
    const out = await html();
    expect(out).toContain(`/api/admin/files/${ids(1)}/design"`);
    expect(out).not.toContain('design-1');
    expect(out).toContain(admin.orders.downloadDesign);
  });

  it('A4 PDF link and the Telegram block', async () => {
    orders = [record(1)];
    const out = await html();
    expect(out).toContain(`/api/admin/files/${ids(1)}/pdf`);
    expect(out).toContain(admin.orders.downloadPdf);
    expect(out).toContain(`>${admin.orders.columns.telegram}</p>`);
    expect(out).toContain(admin.orders.telegramResend);
    // its own PDF download went: the card has one
    expect(out).not.toContain(admin.orders.telegramDownload);
  });

  it('actions: WhatsApp, call, details; status select and button; no red primary on a card', async () => {
    orders = [record(1)];
    const out = await html();
    expect(out).toContain(whatsapp.send);
    expect(out).toContain(whatsapp.details);
    expect(out).toContain(admin.orders.call);
    expect(out).toContain(`href="/admin/orders/${ids(1)}"`);
    expect(out).toContain('<select');
    for (const s of ['new', 'printing', 'done', 'cancelled'] as const) expect(out).toContain(`>${order.status[s]}</option>`);
    expect(out).toContain(admin.orders.changeStatus);
    expect(out).toMatch(/<option[^>]*selected[^>]*>/);
    expect(out).not.toContain(btn.primary);
    expect(out).not.toContain('rounded-full');
  });

  it('the status select keeps its 48px height on a phone: flex-1 only from sm up (in a column it would set the HEIGHT)', async () => {
    orders = [record(1)];
    const out = await html();
    // the first <select> of the page is a filter; the status select is the one inside the card
    const cls = /<select[^>]*class="([^"]*)"/.exec(out.slice(out.indexOf('<article')))?.[1] ?? '';
    expect(cls.split(/\s+/)).toContain('sm:flex-1');
    expect(cls.split(/\s+/)).not.toContain('flex-1');
    expect(cls.split(/\s+/)).toContain('h-12');
  });

  it('a long unbroken name or governorate wraps instead of widening the page', async () => {
    orders = [record(1, { customer: { name: 'x'.repeat(90), phone: '9647701234567', governorate: 'y'.repeat(55), district: 'x', landmark: 'y' } })];
    const out = await html();
    for (const word of ['x'.repeat(90), 'y'.repeat(55)]) {
      const cls = new RegExp(`<p class="([^"]*)">${word}</p>`).exec(out)?.[1] ?? '';
      expect(cls.split(/\s+/)).toContain('break-words');
    }
  });

  it('no WhatsApp link opens from the card itself: the dialog does that', async () => {
    orders = [record(1)];
    expect(await html()).not.toContain('wa.me');
  });

  it('a full page of cards: ONE dialog on the page and no per-card Select', async () => {
    orders = Array.from({ length: 50 }, (_, i) => record(i));
    const out = await html();
    expect(count(out, /data-dialog=""/g)).toBe(1);
    expect(count(out, /data-slot="select/g)).toBe(0);
    expect(count(out, /<select/g)).toBe(ORDERS_PAGE_SIZE + 3); // one status select per card, plus the filter bar's material / governorate / Telegram selects
    expect(count(out, /data-preview=/g)).toBe(ORDERS_PAGE_SIZE);
  });

  it('a purged order says so and fetches nothing: no preview, no PDF link, no Telegram send', async () => {
    retentionDays = 30;
    try {
      orders = [record(1, { createdAt: '2020-01-01T00:00:00.000Z' })];
      const out = await html();
      expect(out).toContain(admin.orders.pdfPurged);
      expect(out).not.toContain('data-preview=');
      expect(out).not.toContain(`/api/admin/files/${ids(1)}/pdf`);
      expect(out).not.toContain(admin.orders.downloadPdf);
      expect(out).not.toContain(admin.orders.telegramResend);
      expect(out).toContain(admin.orders.telegramFileMissing);
      // the original design is kept
      expect(out).toContain(`/api/admin/files/${ids(1)}/design"`);
    } finally {
      retentionDays = 3650;
    }
  });

  it('a legacy order (no price, no name) reads well: no null / undefined / NaN anywhere', async () => {
    const legacy = record(1, {
      price: undefined,
      customer: { phone: '9647701234567', governorate: 'بغداد', district: 'x', landmark: 'y' },
      offer: { sheets: 7 },
    });
    orders = [legacy];
    // React's form-replay <script> holds the word null: look at the markup only.
    const out = (await html()).replace(/<script>[\s\S]*?<\/script>/g, '');
    expect(out).not.toMatch(/\bnull\b|undefined|NaN/);
    expect(out).toContain(admin.orders.noName);
    expect(out).toContain(admin.orders.missing);
  });

  it('a Telegram-sent order shows the green check and no buttons', async () => {
    orders = [record(1, { notified: { telegram: 'sent' } })];
    const out = await html();
    expect(out).toContain(admin.orders.telegramSent);
    expect(out).not.toContain(admin.orders.telegramResend);
  });
});

describe('card preview next to the facts (one panel, 120px)', () => {
  const panel = (c: string) => c.slice(c.indexOf('<dl'), c.indexOf('</dl>') + 5);

  it('the preview link sits right after the facts, in the same panel, 120 CSS px wide and not shrinking', async () => {
    orders = [record(1)];
    const [c = ''] = cards(await html());
    const afterFacts = c.slice(c.indexOf('</dl>') + 5);
    // nothing but the link opens between the facts and the preview: no closing div, so the same flex row
    const between = afterFacts.slice(0, afterFacts.indexOf('data-preview='));
    expect(between).not.toContain('</div>');
    const link = /<a\b[^>]*aria-hidden="true"[^>]*>/.exec(between)?.[0] ?? '';
    expect(link).toContain('w-[120px]');
    expect(link).toContain('max-w-[120px]');
    expect(link).toContain('shrink-0');
    expect(link).not.toContain('280');
    // the facts column may shrink and wraps its words
    expect(c.slice(c.indexOf('<dl') - 200, c.indexOf('<dl') + 60)).toMatch(/items-start/);
    expect(c.slice(c.indexOf('<dl'), c.indexOf('<dl') + 80)).toContain('min-w-0');
  });

  it('the facts come first (inline start) so the preview is at the inline end in RTL', async () => {
    orders = [record(1)];
    const [c = ''] = cards(await html());
    expect(c.indexOf('<dl')).toBeLessThan(c.indexOf('data-preview='));
    for (const label of [admin.orders.columns.spec, admin.orders.columns.sheets, admin.orders.columns.material, admin.orders.columns.total]) {
      expect(c.indexOf(`>${label}</dt>`), label).toBeGreaterThan(-1);
      expect(c.indexOf(`>${label}</dt>`), label).toBeLessThan(c.indexOf('data-preview='));
    }
  });

  it('a purged order: the facts, then the note, no preview box', async () => {
    retentionDays = 30;
    try {
      orders = [record(1, { createdAt: '2020-01-01T00:00:00.000Z' })];
      const [c = ''] = cards(await html());
      expect(c).not.toContain('data-preview=');
      expect(c).not.toContain('aria-hidden="true" class="block w-[120px]');
      expect(c.indexOf('</dl>')).toBeLessThan(c.indexOf(admin.orders.pdfPurged));
      expect(panel(c)).not.toContain(admin.orders.pdfPurged);
    } finally {
      retentionDays = 3650;
    }
  });

  it('facts wrap long words instead of widening the card', async () => {
    orders = [record(1)];
    const [c = ''] = cards(await html());
    for (const dd of c.matchAll(/<dd class="([^"]*)"/g)) expect((dd[1] ?? '').split(/\s+/)).toContain('break-words');
  });
});
