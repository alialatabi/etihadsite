/** /admin/designs/phones, the phone filter of /admin/designs and the phone on a design card. No JSX (the glob is *.test.ts). */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { admin } from '@/content/ar';
import type { AiGenerationRecord, AiLeadRecord } from '@/lib/types';

const store = vi.hoisted(() => ({
  hasAll: true,
  hasLeads: true,
  hasDays: true,
  hasUsage: true,
  aiListAllLeads: vi.fn(),
  aiListLeads: vi.fn(),
  aiGetLead: vi.fn(),
  aiPhoneDays: vi.fn(),
  aiUsage: vi.fn(),
  aiListGenerations: vi.fn(),
  blocks: [] as { ipKey: string; ip: string; createdAt: string }[],
}));
const requireAdmin = vi.hoisted(() => vi.fn());
const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
);

vi.mock('@/lib/auth/guard', () => ({ requireAdmin: () => requireAdmin() }));
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) }));
vi.mock('@/lib/settings', () => ({
  getSettings: async () => ({
    retentionDays: 30,
    ai: { perIpDailyLimit: 5, siteDailyLimit: 100 },
    whatsappMessages: [{ id: 'm1', name: 'مرحبا', text: 'أهلاً {الاسم}' }],
  }),
}));
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({
    ...(store.hasAll ? { aiListAllLeads: store.aiListAllLeads } : {}),
    ...(store.hasLeads ? { aiListLeads: store.aiListLeads, aiGetLead: store.aiGetLead } : {}),
    ...(store.hasDays ? { aiPhoneDays: store.aiPhoneDays } : {}),
    ...(store.hasUsage ? { aiUsage: store.aiUsage } : {}),
    aiListGenerations: store.aiListGenerations,
    aiListBlocks: async () => store.blocks,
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
import { PHONES_LOAD_CAP } from '@/app/admin/designs/phones-params';
import PhonesPage from '@/app/admin/designs/phones/page';
import { phonesList } from '@/content/ar/phones-list';
import { spy } from './whatsapp-spy';

const d = admin.designs;
const p = d.phones;
const L = phonesList;
const KEY_A = 'ab'.repeat(32);
const KEY_B = 'cd'.repeat(32);
const KEY_C = 'ef'.repeat(32);
const KEY_D = '12'.repeat(32);
// Invented phones and documentation IPs only (RFC 5737 / RFC 3849).
const PHONE = '9647700000001'; // heavy today, two IPs
const PHONE_B = '9647700000002'; // normal, shares KEY_A with PHONE
const PHONE_C = '9647700000003'; // blocked, IPv6
const TODAY = '2026-12-02';

const ipRow = (ipKey: string, ip: string, lastAt: string, count = 1) => ({ ipKey, ip, firstAt: lastAt, lastAt, count });
const lead = (over: Partial<AiLeadRecord> = {}): AiLeadRecord => ({
  phone: PHONE,
  firstAt: '2026-11-30T10:00:00.000Z',
  lastAt: '2026-12-02T09:00:00.000Z',
  designs: 6,
  blocked: false,
  blockedAt: null,
  ips: [ipRow(KEY_A, '192.0.2.50', '2026-12-02T09:00:00.000Z', 4), ipRow(KEY_B, '198.51.100.7', '2026-12-01T11:00:00.000Z')],
  ...over,
});
const leadB = (): AiLeadRecord =>
  lead({ phone: PHONE_B, designs: 1, lastAt: '2026-12-01T10:00:00.000Z', ips: [ipRow(KEY_A, '192.0.2.50', '2026-12-01T10:00:00.000Z')] });
const leadC = (): AiLeadRecord =>
  lead({
    phone: PHONE_C,
    designs: 2,
    lastAt: '2026-11-25T10:00:00.000Z',
    blocked: true,
    blockedAt: '2026-11-26T10:00:00.000Z',
    ips: [ipRow(KEY_C, '2001:db8::7', '2026-11-25T10:00:00.000Z')],
  });
const usageRow = (ipKey: string, ip: string, day: string, count: number) => ({
  day,
  ipKey,
  ip,
  kind: 'image' as const,
  count,
  lastAt: `${day}T10:00:00.000Z`,
});

type SP = Record<string, string | string[] | undefined>;
const renderPhones = async (sp: SP = {}) => renderToStaticMarkup(await PhonesPage({ searchParams: Promise.resolve(sp) }));
const renderDesigns = async (sp: SP = {}) => renderToStaticMarkup(await DesignsPage({ searchParams: Promise.resolve(sp) }));
/** One string per phone / IP card, in page order (a card is an <article>). */
const cards = (html: string) => html.split('<article').slice(1);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
  spy.reset();
  store.hasAll = true;
  store.hasLeads = true;
  store.hasDays = true;
  store.hasUsage = true;
  store.blocks = [];
  requireAdmin.mockReset().mockResolvedValue(undefined);
  redirect.mockClear();
  store.aiListAllLeads.mockReset().mockResolvedValue({ leads: [lead(), leadB(), leadC()], capped: false });
  store.aiListLeads.mockReset().mockResolvedValue([lead()]);
  store.aiGetLead.mockReset().mockResolvedValue(null);
  store.aiPhoneDays.mockReset().mockResolvedValue([
    { phone: PHONE, day: TODAY, count: 5 },
    { phone: PHONE_B, day: '2026-12-01', count: 1 },
  ]);
  store.aiUsage.mockReset().mockResolvedValue([usageRow(KEY_A, '192.0.2.50', TODAY, 5), usageRow(KEY_B, '198.51.100.7', '2026-12-01', 1)]);
  store.aiListGenerations.mockReset().mockResolvedValue({ rows: [], total: 0 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('PhonesPage', () => {
  it('requires admin first and reads nothing when it refuses', async () => {
    requireAdmin.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(renderPhones()).rejects.toThrow('NEXT_REDIRECT');
    expect(store.aiListAllLeads).not.toHaveBeenCalled();
    expect(store.aiPhoneDays).not.toHaveBeenCalled();
    expect(store.aiUsage).not.toHaveBeenCalled();
  });

  it('reads every lead up to the cap, and the usage of ONE window start (the same day for phones and IPs)', async () => {
    await renderPhones();
    expect(store.aiListAllLeads).toHaveBeenCalledWith(PHONES_LOAD_CAP);
    expect(store.aiPhoneDays).toHaveBeenCalledWith('2026-11-26');
    expect(store.aiUsage).toHaveBeenCalledWith('2026-11-26', 'image');
    expect(store.aiListLeads).not.toHaveBeenCalled();
  });

  it('lists a lead: local phone, designs, its IPs, the actions', async () => {
    const html = await renderPhones();
    expect(html).toContain(p.title);
    expect(html).toContain('0770 000 0001');
    expect(html).toContain('192.0.2.50');
    expect(html).toContain('198.51.100.7');
    expect(html).toContain(`/admin/designs?phone=${PHONE}`);
    expect(html).toContain(`/admin/designs?ip=${KEY_A}`);
    // One WhatsApp button per phone, all opening the one picker (no wa.me link on the page itself).
    expect(spy.buttons.map((b) => b.order)).toEqual([{ phone: PHONE }, { phone: PHONE_B }, { phone: PHONE_C }]);
    expect(spy.providers).toHaveLength(1);
    expect(spy.providers[0]).toHaveLength(1);
    expect(html).not.toContain('wa.me');
    expect(html).toContain(p.blockPhone);
    expect(html).toContain(p.unblockPhone); // PHONE_C is blocked
    expect(html).toContain(p.ipsNote);
    expect(html).toContain(`name="ipKey" value="${KEY_A}"`);
    expect(html).not.toContain(p.notReady);
  });

  it('a heavy phone is listed FIRST even when storage gives it later, and its card is red with a labelled pill', async () => {
    store.aiListAllLeads.mockResolvedValue({ leads: [leadB(), leadC(), lead()], capped: false });
    const list = cards(await renderPhones());
    expect(list).toHaveLength(3);
    expect(list[0]).toContain('0770 000 0001');
    expect(list[0]).toContain('data-heavy="true"');
    expect(list[0]).toMatch(/class="[^"]*\bbg-brand\b[^"]*\btext-white\b/);
    expect(list[0]).toContain(L.heavyBadge);
    expect(list[0]).toContain('اليوم'); // the reason in words
    for (const c of list.slice(1)) {
      expect(c).not.toContain('data-heavy');
      expect(c).not.toContain(L.heavyBadge);
      expect(c).not.toMatch(/\bbg-brand(?![-\w])/);
    }
  });

  it('the red card draws pure white text only and keeps the lists and buttons on a white inner panel', async () => {
    const [heavy] = cards(await renderPhones());
    expect(heavy).not.toMatch(/text-white\/\d/);
    expect(heavy).toContain('data-inner');
    const head = heavy.slice(0, heavy.indexOf('data-inner'));
    expect(head).not.toContain('text-ink-muted');
    expect(head).not.toContain('<button');
    expect(head).not.toContain('<a ');
  });

  it('a carrier IP shared by many phones is heavy in the IP view but does not make its phones heavy', async () => {
    store.aiPhoneDays.mockResolvedValue([
      { phone: PHONE, day: TODAY, count: 1 },
      { phone: PHONE_B, day: TODAY, count: 1 },
    ]);
    expect(await renderPhones()).not.toContain('data-heavy');
    const list = cards(await renderPhones({ view: 'ip' }));
    expect(list[0]).toContain('data-heavy="true"');
    expect(list[0]).toContain('192.0.2.50');
    expect(list[0]).toContain('0770 000 0001');
    expect(list[0]).toContain('0770 000 0002');
  });

  it('the IP view lists IPs from leads, usage and blocks, even an IP with no phone, with links to the phones', async () => {
    store.blocks = [{ ipKey: KEY_D, ip: '203.0.113.9', createdAt: '2026-12-01T12:00:00.000Z' }];
    const html = await renderPhones({ view: 'ip' });
    expect(html).toContain('203.0.113.9');
    expect(html).toContain(L.noPhonesBadge);
    expect(html).toContain('2001:db8::7');
    expect(html).toContain(`phone=${PHONE}`);
    expect(html).toContain(`/admin/designs?ip=${KEY_A}`);
    expect(html).toContain(L.unblockIp);
    expect(html).toContain(L.blockIp);
    // the WhatsApp buttons of the IP view are the linked phones'
    expect(new Set(spy.buttons.map((b) => b.order.phone))).toEqual(new Set([PHONE, PHONE_B, PHONE_C]));
  });

  it('the phone card links each IP to the IP view filtered by that exact IP', async () => {
    const html = await renderPhones();
    expect(html).toContain(`view=ip&amp;ip=${KEY_A}`);
    expect(html).toContain(`view=ip&amp;ip=${KEY_B}`);
  });

  it('the block form carries a `back` value that rebuilds this list (view, filters, page), from validated values only', async () => {
    const html = await renderPhones({ q: '0770', usage: 'heavy', bogus: 'x', page: '1' });
    expect(html).toContain('name="back" value="q=0770&amp;usage=heavy"');
    expect(html).not.toContain('bogus');
  });

  it('shows the unblock button and badge of a blocked phone, and unblock for an already blocked IP', async () => {
    store.blocks = [{ ipKey: KEY_A, ip: '192.0.2.50', createdAt: '2026-12-01T12:00:00.000Z' }];
    const html = await renderPhones();
    expect(html).toContain(p.blockedBadge);
    expect(html).toContain(d.unblock);
    expect(html).toContain(d.block); // KEY_B is still not blocked
  });

  it('search: a phone in any spelling, an IP fragment, IPv6, Arabic digits; «0» / «964» / hostile text match nothing', async () => {
    expect(cards(await renderPhones({ q: '0770 000 0002' }))).toHaveLength(1);
    expect(cards(await renderPhones({ q: '+964 7700000003' }))).toHaveLength(1);
    expect(cards(await renderPhones({ q: '٠٧٧٠٠٠٠٠٠٠٢' }))).toHaveLength(1);
    expect(cards(await renderPhones({ q: '2001:DB8' }))).toHaveLength(1);
    expect(cards(await renderPhones({ q: '198.51' }))).toHaveLength(1);
    expect(cards(await renderPhones({ q: '192.0.2' }))).toHaveLength(2); // the shared IP's two phones
    for (const q of ['0', '964', '<script>alert(1)</script>', 'zzz']) {
      const html = await renderPhones({ q });
      expect(cards(html)).toHaveLength(0);
      expect(html).toContain(L.noResult);
      expect(html).not.toContain('<script>alert');
    }
  });

  it('search in the IP view: an IP fragment or a phone finds IP cards', async () => {
    expect(cards(await renderPhones({ view: 'ip', q: '198.51' }))).toHaveLength(1);
    expect(cards(await renderPhones({ view: 'ip', q: '0770 000 0001' }))).toHaveLength(2); // PHONE used KEY_A and KEY_B
  });

  it('filters: state, usage, links, dates', async () => {
    expect(cards(await renderPhones({ state: 'blocked' }))).toHaveLength(1);
    expect(cards(await renderPhones({ state: 'active' }))).toHaveLength(2);
    expect(cards(await renderPhones({ usage: 'heavy' }))).toHaveLength(1);
    expect(cards(await renderPhones({ usage: 'today' }))).toHaveLength(1);
    expect(cards(await renderPhones({ links: 'multi' }))).toHaveLength(1);
    expect(cards(await renderPhones({ from: '2026-12-02' }))).toHaveLength(1);
    expect(cards(await renderPhones({ to: '2026-12-01' }))).toHaveLength(2);
    expect(cards(await renderPhones({ view: 'ip', links: 'none' }))).toHaveLength(0);
  });

  it('chips are links with counts that keep the other filters', async () => {
    const html = await renderPhones({ q: '0770' });
    expect(html).toContain(L.chips.all);
    expect(html).toContain(L.chips.heavy);
    expect(html).toContain(L.chips.blocked);
    expect(html).toContain('usage=heavy');
    expect(html).toContain('state=blocked');
    expect(html).toContain('q=0770');
  });

  it('an exact IP filter from a link shows its removable note and the matching phones only', async () => {
    const html = await renderPhones({ ip: KEY_B });
    expect(cards(html)).toHaveLength(1);
    expect(html).toContain(L.exactIp);
    expect(html).toContain(L.exactRemove);
  });

  it('pages of 24: the pager keeps the filters, and a page past the end goes to the last page', async () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      lead({
        phone: `964770${String(100 + i).padStart(7, '0')}`,
        designs: 1,
        lastAt: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}T10:00:00.000Z`,
        ips: [],
      }),
    );
    store.aiListAllLeads.mockResolvedValue({ leads: many, capped: false });
    store.aiPhoneDays.mockResolvedValue([]);
    const first = await renderPhones();
    expect(cards(first)).toHaveLength(24);
    expect(first).toContain('page=2');
    expect(first).toContain(`aria-label="${L.pager}"`);
    expect(cards(await renderPhones({ page: '2' }))).toHaveLength(6);
    await expect(renderPhones({ page: '9', state: 'active' })).rejects.toThrow('NEXT_REDIRECT:/admin/designs/phones?state=active&page=2');
  });

  it('a capped list says so', async () => {
    store.aiListAllLeads.mockResolvedValue({ leads: [lead()], capped: true });
    expect(await renderPhones()).toContain('5000');
  });

  it('failing usage loads: the list still shows, with no red marks and a notice', async () => {
    store.aiPhoneDays.mockRejectedValue(new Error(`boom ${PHONE}`));
    store.aiUsage.mockRejectedValue(new Error('boom'));
    for (const view of ['phone', 'ip']) {
      const html = await renderPhones({ view });
      expect(cards(html).length).toBeGreaterThan(0);
      expect(html).not.toContain('data-heavy');
      expect(html).toContain(L.usageFailed);
    }
    // a usage filter is ignored then, not an empty list
    expect(cards(await renderPhones({ usage: 'heavy' }))).toHaveLength(3);
  });

  it('a storage without the usage methods is the same as a failed load (never «no usage»)', async () => {
    store.hasDays = false;
    store.hasUsage = false;
    const html = await renderPhones();
    expect(cards(html)).toHaveLength(3);
    expect(html).toContain(L.usageFailed);
    expect(html).not.toContain('data-heavy');
  });

  it('a storage without aiListAllLeads falls back to aiListLeads, and the list still works', async () => {
    store.hasAll = false;
    const html = await renderPhones();
    expect(store.aiListLeads).toHaveBeenCalledWith({ limit: 500 });
    expect(cards(html)).toHaveLength(1);
    expect(html).not.toContain(p.notReady);
  });

  it('a storage with neither method shows the notice and the empty state, not an error', async () => {
    store.hasAll = false;
    store.hasLeads = false;
    const html = await renderPhones();
    expect(html).toContain(p.notReady);
    expect(html).toContain(p.empty);
  });

  it('a failing storage call (missing table) shows the notice and an empty list, and never prints the error', async () => {
    store.aiListAllLeads.mockRejectedValue(new Error(`relation "ai_leads" does not exist ${PHONE}`));
    const html = await renderPhones();
    expect(html).toContain(p.notReady);
    expect(html).toContain(p.empty);
    expect(html).not.toContain(PHONE);
  });

  it('shows the notice an action left behind, and ignores an unknown one', async () => {
    expect(await renderPhones({ error: 'failed' })).toContain(p.blockFailed);
    expect(await renderPhones({ error: 'invalid' })).toContain(p.invalid);
    expect(await renderPhones({ error: 'bogus' })).not.toContain(p.blockFailed);
  });

  it('an empty list is the empty state', async () => {
    store.aiListAllLeads.mockResolvedValue({ leads: [], capped: false });
    expect(await renderPhones()).toContain(p.empty);
  });

  it('long IP texts wrap (break-all) and cards can shrink (min-w-0)', async () => {
    store.aiListAllLeads.mockResolvedValue({
      leads: [lead({ ips: [ipRow(KEY_C, '2001:0db8:85a3:08d3:1319:8a2e:0370:7344', '2026-12-02T09:00:00.000Z')] })],
      capped: false,
    });
    const html = await renderPhones();
    expect(html).toMatch(/break-all[^"]*"[^>]*>2001:0db8:85a3/);
    expect(html).toContain('min-w-0');
  });
});

describe('DesignsPage phone filter and link', () => {
  it('links to the phones page', async () => {
    expect(await renderDesigns()).toContain('href="/admin/designs/phones"');
  });

  it('asks storage for the normalised phone and keeps it in the form and the "all" link', async () => {
    const html = await renderDesigns({ phone: '07700000001' });
    expect(store.aiListGenerations).toHaveBeenCalledWith(expect.objectContaining({ phone: PHONE }));
    expect(html).toContain('value="0770 000 0001"');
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
    ip: '192.0.2.1',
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
    expect(html).toContain('0770 000 0001');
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
      order_00000001: { displayNo: 'EP-1', customerName: 'علي', phone: '9647700000009', totalIqd: 1000, pdfAvailable: false },
    });
    expect(html).not.toContain(d.card.phoneDesigns);
    expect(html).not.toContain(d.card.phone + ':');
    expect(spy.buttons.map((b) => b.order.phone)).toEqual(['9647700000009']);
  });
});

describe('PhonesPage: review fixes', () => {
  const PHONES_HREF = '/admin/designs/phones';

  it('the clear link keeps the IP view (with a result count and in the no-result box)', async () => {
    const withCount = await renderPhones({ view: 'ip', q: '192.0.2' });
    expect(withCount).toContain(`href="${PHONES_HREF}?view=ip"`);
    const none = await renderPhones({ view: 'ip', q: '203.0.113.99' });
    expect(none).toContain(L.noResult);
    expect(none).toContain(`href="${PHONES_HREF}?view=ip"`);
    expect(await renderPhones({ q: '198.51' })).toContain(`href="${PHONES_HREF}"`);
  });

  describe('more leads than the cap', () => {
    const OLD = '9647700000099';
    const oldBlocked = () =>
      lead({ phone: OLD, blocked: true, blockedAt: '2026-10-01T10:00:00.000Z', lastAt: '2026-10-01T10:00:00.000Z', ips: [] });
    beforeEach(() => {
      store.aiListAllLeads.mockResolvedValue({ leads: [lead(), leadB()], capped: true });
      store.aiListLeads.mockResolvedValue([oldBlocked()]);
      store.aiGetLead.mockResolvedValue(oldBlocked());
    });

    it('a phone typed in the search that is past the cap is looked up in storage and can be unblocked', async () => {
      const html = await renderPhones({ q: '07700000099' });
      expect(store.aiListLeads).toHaveBeenCalledWith({ limit: 500, search: '7700000099' });
      expect(cards(html)).toHaveLength(1);
      expect(html).toContain('0770 000 0099');
      expect(html).toContain(p.unblockPhone);
    });

    it('the exact phone filter past the cap asks storage for that phone', async () => {
      const html = await renderPhones({ phone: OLD });
      expect(store.aiGetLead).toHaveBeenCalledWith(OLD);
      expect(cards(html)).toHaveLength(1);
      expect(html).toContain('0770 000 0099');
    });

    it('a lead found twice is listed once, and nothing is asked when the list is not capped or the text is no phone', async () => {
      store.aiListLeads.mockResolvedValue([lead(), oldBlocked()]);
      expect(cards(await renderPhones({ q: '0770' }))).toHaveLength(3);
      store.aiListLeads.mockClear();
      await renderPhones({ q: '2001:db8' });
      await renderPhones({});
      expect(store.aiListLeads).not.toHaveBeenCalled();
      store.aiListAllLeads.mockResolvedValue({ leads: [lead()], capped: false });
      await renderPhones({ q: '07700000099' });
      expect(store.aiListLeads).not.toHaveBeenCalled();
    });

    it('a failing lookup keeps the list and prints no error or phone', async () => {
      store.aiListLeads.mockRejectedValue(new Error(`boom ${OLD}`));
      const html = await renderPhones({ q: '07700000099' });
      expect(html).not.toContain('boom');
      expect(html).toContain(L.noResult);
    });
  });

  describe('the leads could not be read, or there are none', () => {
    it('failed leads: the view links stay, and the IP view is reachable from the default page', async () => {
      store.aiListAllLeads.mockRejectedValue(new Error('timeout'));
      const html = await renderPhones();
      expect(html).toContain(p.notReady);
      expect(html).toContain('view=ip');
      expect(html).toContain('name="q"');
      const ipView = await renderPhones({ view: 'ip' });
      expect(cards(ipView).length).toBeGreaterThan(0);
    });

    it('no leads but a used IP: the view links stay on the empty phone list; the empty text still shows', async () => {
      store.aiListAllLeads.mockResolvedValue({ leads: [], capped: false });
      const html = await renderPhones();
      expect(html).toContain(p.empty);
      expect(html).toContain('view=ip');
    });

    it('nothing at all (no leads, no IPs): no bar, just the empty text', async () => {
      store.aiListAllLeads.mockResolvedValue({ leads: [], capped: false });
      store.aiUsage.mockResolvedValue([]);
      const html = await renderPhones();
      expect(html).toContain(p.empty);
      expect(html).not.toContain('name="q"');
    });

    it('failed leads: an IP card does not claim «no phone», and the links filter is ignored', async () => {
      store.aiListAllLeads.mockRejectedValue(new Error('timeout'));
      for (const sp of [{ view: 'ip' }, { view: 'ip', links: 'none' }]) {
        const html = await renderPhones(sp);
        expect(cards(html).length).toBeGreaterThan(0);
        // the words of the links filter option are the only «بلا رقم» left (no pill on a card)
        expect(html.split(L.noPhonesBadge)).toHaveLength(2);
        expect(html).not.toContain(L.noPhones);
        expect(html).toContain(L.phonesUnknown);
      }
    });

    it('leads read fine: an IP with no phone still says so', async () => {
      store.blocks = [{ ipKey: KEY_D, ip: '203.0.113.9', createdAt: '2026-12-01T12:00:00.000Z' }];
      const html = await renderPhones({ view: 'ip' });
      expect(html).toContain(L.noPhonesBadge);
      expect(html).not.toContain(L.phonesUnknown);
    });
  });

  it('the search placeholder is drawn right-to-left while a typed phone or IP stays left-to-right', async () => {
    const html = await renderPhones();
    const input = /<input[^>]*name="q"[^>]*>/.exec(html)?.[0] ?? '';
    expect(input).toContain('dir="ltr"');
    expect(input).toContain('placeholder-shown:[direction:rtl]');
  });

  describe('a card with many linked rows stays short', () => {
    const hour = (i: number) => `2026-12-01T${String(10 + (i % 10)).padStart(2, '0')}:00:00.000Z`;
    const many = (n: number): AiLeadRecord[] =>
      Array.from({ length: n }, (_, i) =>
        lead({
          phone: `964770${String(1000 + i).padStart(7, '0')}`,
          lastAt: hour(i),
          ips: [ipRow(KEY_A, '192.0.2.50', hour(i))],
        }),
      );
    const SHOW_REST = L.showRest.split('{')[0].trim();

    it('an IP used by 60 phones shows 5 rows, the next 15 in a native <details>, and a link to all of them', async () => {
      store.aiListAllLeads.mockResolvedValue({ leads: many(60), capped: false });
      const html = await renderPhones({ view: 'ip', ip: KEY_A });
      expect(cards(html)).toHaveLength(1);
      expect(spy.buttons).toHaveLength(20);
      expect(html.match(/<details/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
      expect(html).toContain(SHOW_REST);
      expect(html).toContain(`href="${PHONES_HREF}?ip=${KEY_A}"`);
      // the IP's own actions come BEFORE the linked list
      const own = html.indexOf(L.blockIp);
      expect(own).toBeGreaterThan(-1);
      expect(own).toBeLessThan(html.indexOf(L.phonesOfIp));
      // the first five rows are outside the <details>
      const listAt = html.indexOf(L.phonesOfIp);
      const detailsAt = html.indexOf('<details', listAt);
      expect(html.slice(listAt, detailsAt).match(/data-wa=/g)?.length ?? 0).toBe(5);
    });

    it('an IP with 4 phones has no list <details> and no link', async () => {
      store.aiListAllLeads.mockResolvedValue({ leads: many(4), capped: false });
      const html = await renderPhones({ view: 'ip', ip: KEY_A });
      expect(spy.buttons).toHaveLength(4);
      expect(html).not.toContain(SHOW_REST);
    });

    it('a phone with 30 IPs shows 5 rows, 15 in <details>, and a link to its IP list', async () => {
      const ips30 = Array.from({ length: 30 }, (_, i) =>
        ipRow(String(i + 10).padStart(2, '0').repeat(32), `192.0.2.${i + 1}`, hour(i)),
      );
      store.aiListAllLeads.mockResolvedValue({ leads: [lead({ ips: ips30 })], capped: false });
      const html = await renderPhones({});
      expect(html.match(/name="ipKey"/g)?.length).toBe(20);
      expect(html).toContain(SHOW_REST);
      expect(html).toContain(`href="${PHONES_HREF}?view=ip&amp;phone=${PHONE}"`);
    });
  });
});
