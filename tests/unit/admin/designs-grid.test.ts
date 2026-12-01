import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { admin } from '@/content/ar';
import type { AiGenerationRecord } from '@/lib/types';

vi.mock('@/app/admin/designs/actions', () => ({ deleteDesignAction: vi.fn() }));
// The sheet button is client code that fetches the route; here it only has to point at the right route.
vi.mock('@/app/admin/designs/SheetDownloadButton', () => ({
  SheetDownloadButton: ({ href }: { href: string }) => createElement('a', { href }, 'sheet'),
}));

vi.mock('@/app/admin/orders/WhatsappPicker', async () => (await import('./whatsapp-spy')).pickerMock());

import { DesignGrid, type DesignOrderInfo } from '@/app/admin/designs/DesignGrid';
import { spy } from './whatsapp-spy';

const NOW = Date.parse('2026-11-26T12:00:00Z');
const row = (id: string, over: Partial<AiGenerationRecord> = {}): AiGenerationRecord => ({
  id: `gen_${id}`,
  createdAt: '2026-11-24T10:00:00Z',
  day: '2026-11-24',
  ip: '1.2.3.4',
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
const render = (rows: AiGenerationRecord[], orders?: Record<string, DesignOrderInfo>) =>
  renderToStaticMarkup(createElement(DesignGrid, { rows, orders, nowMs: NOW }));

const info: DesignOrderInfo = { displayNo: 'EP-261120-AB3C', customerName: 'علي', phone: '9647701234567', totalIqd: 25_000, pdfAvailable: true };

beforeEach(() => spy.reset());

describe('DesignGrid cards', () => {
  it('unordered: time left pill, delete button, generated sheet link, no WhatsApp', () => {
    const html = render([row('a')]);
    expect(html).toContain('ينحذف بعد');
    expect(html).toContain(admin.designs.card.delete);
    expect(html).toContain('/api/admin/designs/upload_a12345/sheet');
    expect(html).toContain('/api/admin/designs/upload_a12345/image?download=1');
    expect(html).not.toContain('wa.me');
  });

  it('unordered and in its last day: «ينحذف اليوم»', () => {
    // made 11-19 01:00Z: due 11-26 01:00Z, the purge run is 11-26 01:30Z, on the NOW day (Baghdad)
    expect(render([row('a', { createdAt: '2026-11-19T01:00:00Z' })])).toContain(admin.designs.expiresToday);
  });

  it('ordered: no delete, no expiry, the order WhatsApp picker button and the order PDF', () => {
    const html = render([row('b', { orderId: 'order_12345678' })], { order_12345678: info });
    expect(html).not.toContain(admin.designs.card.delete);
    expect(html).not.toContain('ينحذف');
    // The button opens the picker (the page's one dialog); the card itself holds no wa.me link.
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain('wa.me');
    expect(spy.buttons.map((b) => b.order)).toEqual([
      { phone: '9647701234567', name: 'علي', orderNo: 'EP-261120-AB3C', totalIqd: 25_000 },
    ]);
    expect(html).toContain('/api/admin/files/order_12345678/pdf');
    expect(html).not.toContain('/sheet');
  });

  it('ordered but its order did not load, or its PDF was purged: no WhatsApp, the generated sheet instead', () => {
    const noOrder = render([row('b', { orderId: 'order_12345678' })], {});
    expect(noOrder).not.toContain('wa.me');
    expect(noOrder).toContain('/api/admin/designs/upload_b12345/sheet');
    expect(noOrder).not.toContain(admin.designs.card.delete);

    const purged = render([row('b', { orderId: 'order_12345678' })], { order_12345678: { ...info, pdfAvailable: false } });
    expect(purged).toContain('aria-haspopup="dialog"');
    expect(purged).toContain('/api/admin/designs/upload_b12345/sheet');
    expect(purged).not.toContain('/api/admin/files/');
  });
});
