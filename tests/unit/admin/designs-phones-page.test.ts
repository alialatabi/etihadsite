/** /admin/designs/phones, the phone filter of /admin/designs and the phone on a design card. No JSX (the glob is *.test.ts). */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { admin } from '@/content/ar';
import type { AiGenerationRecord, AiLeadRecord } from '@/lib/types';

const store = vi.hoisted(() => ({
  hasLeads: true,
  aiListLeads: vi.fn(),
  aiListGenerations: vi.fn(),
  blocks: [] as { ipKey: string; ip: string; createdAt: string }[],
}));
const requireAdmin = vi.hoisted(() => vi.fn());

vi.mock('@/lib/auth/guard', () => ({ requireAdmin: () => requireAdmin() }));
vi.mock('@/lib/settings', () => ({
  getSettings: async () => ({ retentionDays: 30, ai: { perIpDailyLimit: 5, siteDailyLimit: 100 } }),
}));
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({
    ...(store.hasLeads ? { aiListLeads: store.aiListLeads } : {}),
    aiListGenerations: store.aiListGenerations,
    aiListBlocks: async () => store.blocks,
    aiUsage: async () => [],
    listOrders: async () => [],
    getOrder: async () => null,
  }),
}));
vi.mock('@/app/admin/designs/actions', () => ({
  blockIpAction: vi.fn(),
  unblockIpAction: vi.fn(),
  blockPhoneAction: vi.fn(),
  unblockPhoneAction: vi.fn(),
  deleteDesignAction: vi.fn(),
}));

vi.mock('@/app/admin/orders/WhatsappPicker', async () => (await import('./whatsapp-spy')).pickerMock());

import { DesignGrid } from '@/app/admin/designs/DesignGrid';
import DesignsPage from '@/app/admin/designs/page';
import PhonesPage from '@/app/admin/designs/phones/page';
import { spy } from './whatsapp-spy';

const d = admin.designs;
const p = d.phones;
const KEY_A = 'ab'.repeat(32);
const KEY_B = 'cd'.repeat(32);
const PHONE = '9647701234567';

const lead = (over: Partial<AiLeadRecord> = {}): AiLeadRecord => ({
  phone: PHONE,
  firstAt: '2026-11-30T10:00:00.000Z',
  lastAt: '2026-12-01T10:00:00.000Z',
  designs: 3,
  blocked: false,
  blockedAt: null,
  ips: [
    { ipKey: KEY_A, ip: '1.2.3.4', firstAt: '2026-11-30T10:00:00.000Z', lastAt: '2026-12-01T10:00:00.000Z', count: 2 },
    { ipKey: KEY_B, ip: '5.6.7.8', firstAt: '2026-11-30T11:00:00.000Z', lastAt: '2026-11-30T11:00:00.000Z', count: 1 },
  ],
  ...over,
});

const renderPhones = async (sp: Record<string, string | string[] | undefined> = {}) =>
  renderToStaticMarkup(await PhonesPage({ searchParams: Promise.resolve(sp) }));
const renderDesigns = async (sp: Record<string, string | string[] | undefined> = {}) =>
  renderToStaticMarkup(await DesignsPage({ searchParams: Promise.resolve(sp) }));

beforeEach(() => {
  spy.reset();
  store.hasLeads = true;
  store.blocks = [];
  requireAdmin.mockReset().mockResolvedValue(undefined);
  store.aiListLeads.mockReset().mockResolvedValue([lead()]);
  store.aiListGenerations.mockReset().mockResolvedValue({ rows: [], total: 0 });
});

describe('PhonesPage', () => {
  it('requires admin first and reads nothing when it refuses', async () => {
    requireAdmin.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(renderPhones()).rejects.toThrow('NEXT_REDIRECT');
    expect(store.aiListLeads).not.toHaveBeenCalled();
  });

  it('lists a lead: local phone, designs, its IPs, the actions', async () => {
    const html = await renderPhones();
    expect(html).toContain(p.title);
    expect(html).toContain('0770 123 4567');
    expect(html).toContain('1.2.3.4');
    expect(html).toContain('5.6.7.8');
    expect(html).toContain(`/admin/designs?phone=${PHONE}`);
    // The WhatsApp button opens the picker for this phone (no wa.me link on the page itself).
    expect(spy.buttons.map((b) => b.order)).toEqual([{ phone: PHONE }]);
    expect(html).not.toContain('wa.me');
    expect(html).toContain(p.blockPhone);
    expect(html).not.toContain(p.unblockPhone);
    expect(html).toContain(p.ipsNote);
    // an unblocked IP gets the block button, with its key and ip
    expect(html).toContain(`name="ipKey" value="${KEY_A}"`);
    expect(html).toContain(d.block);
    expect(html).not.toContain(p.notReady);
  });

  it('shows the unblock button and badge of a blocked phone, and unblock for an already blocked IP', async () => {
    store.aiListLeads.mockResolvedValue([lead({ blocked: true, blockedAt: '2026-12-01T12:00:00.000Z' })]);
    store.blocks = [{ ipKey: KEY_A, ip: '1.2.3.4', createdAt: '2026-12-01T12:00:00.000Z' }];
    const html = await renderPhones();
    expect(html).toContain(p.blockedBadge);
    expect(html).toContain(p.unblockPhone);
    expect(html).not.toContain(p.blockPhone);
    expect(html).toContain(d.unblock);
    expect(html).toContain(d.block); // KEY_B is still not blocked
  });

  it('passes the typed search and the cap to storage, even a search too short to match (never the unfiltered list)', async () => {
    await renderPhones({ q: '0770 123 4' });
    expect(store.aiListLeads).toHaveBeenCalledWith({ limit: 200, search: '0770 123 4' });
    store.aiListLeads.mockClear();
    await renderPhones({ q: '07' });
    expect(store.aiListLeads).toHaveBeenCalledWith({ limit: 200, search: '07' });
    store.aiListLeads.mockClear();
    await renderPhones({});
    expect(store.aiListLeads).toHaveBeenCalledWith({ limit: 200 });
  });

  it('a storage without the method shows the notice and the empty state, not an error', async () => {
    store.hasLeads = false;
    const html = await renderPhones();
    expect(html).toContain(p.notReady);
    expect(html).toContain(p.empty);
  });

  it('a failing storage call (missing table) shows the notice and an empty list', async () => {
    store.aiListLeads.mockRejectedValue(new Error('relation "ai_leads" does not exist'));
    const html = await renderPhones();
    expect(html).toContain(p.notReady);
    expect(html).toContain(p.empty);
  });

  it('shows the notice an action left behind, and ignores an unknown one', async () => {
    expect(await renderPhones({ error: 'failed' })).toContain(p.blockFailed);
    expect(await renderPhones({ error: 'invalid' })).toContain(p.invalid);
    expect(await renderPhones({ error: 'bogus' })).not.toContain(p.blockFailed);
  });

  it('an empty list is the empty state', async () => {
    store.aiListLeads.mockResolvedValue([]);
    expect(await renderPhones()).toContain(p.empty);
  });
});

describe('DesignsPage phone filter and link', () => {
  it('links to the phones page', async () => {
    expect(await renderDesigns()).toContain('href="/admin/designs/phones"');
  });

  it('asks storage for the normalised phone and keeps it in the form and the "all" link', async () => {
    const html = await renderDesigns({ phone: '07701234567' });
    expect(store.aiListGenerations).toHaveBeenCalledWith(expect.objectContaining({ phone: PHONE }));
    expect(html).toContain('value="0770 123 4567"');
    expect(html).toContain(d.all);
  });

  it('ignores an invalid phone', async () => {
    await renderDesigns({ phone: '0770' });
    expect(store.aiListGenerations.mock.calls[0][0]).not.toHaveProperty('phone');
  });
});

describe('DesignGrid phone on a card', () => {
  const row = (over: Partial<AiGenerationRecord> = {}): AiGenerationRecord => ({
    id: 'gen_00000001',
    createdAt: '2026-11-27T20:00:00.000Z',
    day: '2026-11-27',
    ip: '1.2.3.4',
    ipKey: KEY_A,
    shape: 'circle',
    corners: 'sharp',
    widthUm: 50000,
    heightUm: 50000,
    idea: 'فكرة',
    lines: [],
    hasRefs: false,
    model: 'm',
    uploadId: 'up_00000001',
    orderId: null,
    ...over,
  });
  const render = (rows: AiGenerationRecord[], orders = {}) =>
    renderToStaticMarkup(createElement(DesignGrid, { rows, orders, nowMs: Date.parse('2026-11-28T00:00:00Z') }));

  it('an unordered design with a phone shows it, a lead WhatsApp link and the phone filter link', () => {
    const html = render([row({ phone: PHONE })]);
    expect(html).toContain(d.card.phone);
    expect(html).toContain('0770 123 4567');
    expect(spy.buttons.map((b) => b.order)).toEqual([{ phone: PHONE }]);
    expect(html).toContain(`href="/admin/designs?phone=${PHONE}"`);
    expect(html).toContain(d.card.phoneDesigns);
  });

  it('no phone, no phone block', () => {
    const html = render([row()]);
    expect(html).not.toContain(d.card.phoneDesigns);
    expect(html).not.toContain('wa.me');
    expect(spy.buttons).toHaveLength(0);
  });

  it('an ordered design keeps today display: the order customer, no lead block', () => {
    const html = render([row({ phone: PHONE, orderId: 'order_00000001' })], {
      order_00000001: { displayNo: 'EP-1', customerName: 'علي', phone: '9647709999999', totalIqd: 1000, pdfAvailable: false },
    });
    expect(html).not.toContain(d.card.phoneDesigns);
    expect(html).not.toContain(d.card.phone + ':');
    expect(spy.buttons.map((b) => b.order.phone)).toEqual(['9647709999999']);
  });
});
