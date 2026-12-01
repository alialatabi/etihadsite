/**
 * /admin pages its orders in storage: filters and offsets reach `listOrdersPage`, the chips are counted under the
 * other filters, a page past the end redirects, and every link keeps the filters. Static markup only (no JSX here:
 * the glob is *.test.ts). `listOrders` throws in the fake, so reading the whole list would fail every test.
 */
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderRecord } from '@/lib/types';
import type { PageQuery } from './fake-orders-storage';

let orders: OrderRecord[] = [];
let failCounts = false;
const calls = vi.hoisted(() => [] as PageQuery[]);
const events = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/auth/guard', () => ({
  requireAdmin: async () => {
    events.push('requireAdmin');
  },
}));
vi.mock('@/lib/storage', async () => {
  const { fakeOrdersStorage } = await import('./fake-orders-storage');
  return {
    getStorage: () => {
      events.push('getStorage');
      const fake = fakeOrdersStorage(() => orders, calls);
      return {
        ...fake,
        listOrdersPage: async (q: PageQuery) => {
          if (failCounts && q.limit === 0) throw new Error('count failed');
          return fake.listOrdersPage(q);
        },
      };
    },
  };
});
vi.mock('@/lib/settings', () => ({ getSettings: async () => ({ retentionDays: 3650, whatsappMessages: [] }) }));
vi.mock('@/components/admin/SheetPdfPreview', () => ({ SheetPdfPreview: () => null }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  // OrderStatusControl refreshes the router after a failed save; static markup has no app router mounted.
  useRouter: () => ({ refresh() {} }),
}));

import OrdersPage from '@/app/admin/page';
import { ORDERS_PAGE_SIZE } from '@/config/defaults';
import { admin, order } from '@/content/ar';
import { ordersList } from '@/content/ar/orders-list';

const ids = (i: number) => `order-${String(i).padStart(6, '0')}`;
const NO = (i: number) => `EP-261201-${String(1000 + i)}`;

function record(i: number, over: Record<string, unknown> = {}): OrderRecord {
  return {
    orderId: ids(i),
    displayNo: NO(i),
    // newest first = highest i first
    createdAt: new Date(Date.UTC(2026, 10, 1, 10, 0, i)).toISOString(),
    status: 'new',
    spec: { shape: 'circle', widthUm: 30000, heightUm: 30000 },
    layout: { cols: 6, rows: 9, countPerSheet: 54, rotated: false, cellWidthUm: 30000, cellHeightUm: 30000, gapXUm: 2000, gapYUm: 0 },
    design: { kind: 'png', originalName: 'a.png', bytes: 3, pxWidth: 10, pxHeight: 10, effectiveDpi: 300 },
    price: { material: 'paper', sheets: 20, unitBaseIqd: 1000, discountPercent: 0, unitPriceIqd: 1000, subtotalIqd: 20000, deliveryFeeIqd: 5000, totalIqd: 25000, totalStickers: 1080, perStickerIqd: 20 },
    customer: { name: `زبون ${i}`, phone: '9647701234567', governorate: 'بغداد', district: 'x', landmark: 'y' },
    files: { designPath: `uploads/${ids(i)}.bin`, pdfPath: `orders/${ids(i)}.pdf` },
    notified: { telegram: 'skipped' },
    ...over,
  } as unknown as OrderRecord;
}

const many = (n: number, over: (i: number) => Record<string, unknown> = () => ({})) =>
  Array.from({ length: n }, (_, i) => record(i, over(i)));

const html = async (sp: Record<string, string | string[]> = {}) =>
  renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve(sp) }));
const articles = (out: string) => out.split('<article').length - 1;
/** The numbers of the orders shown, in order. */
const shown = (out: string) => [...out.matchAll(/EP-261201-(\d+)/g)].map((m) => Number(m[1]) - 1000).filter((n, i, a) => a.indexOf(n) === i);
const hrefs = (out: string) => [...out.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!.replace(/&amp;/g, '&'));

beforeEach(() => {
  orders = [];
  failCounts = false;
  calls.length = 0;
  events.length = 0;
});

describe('paging in storage', () => {
  it('asks for page 1 with the page size, no filter, and never reads the whole list', async () => {
    orders = many(30);
    const out = await html();
    expect(calls[0]).toEqual({ limit: ORDERS_PAGE_SIZE, offset: 0 });
    expect(articles(out)).toBe(ORDERS_PAGE_SIZE);
    // newest first
    expect(shown(out).slice(0, 3)).toEqual([29, 28, 27]);
  });

  it('page 2 starts at the page size, page 3 holds the rest', async () => {
    orders = many(30);
    await html({ page: '2' });
    expect(calls[0]).toEqual({ limit: ORDERS_PAGE_SIZE, offset: ORDERS_PAGE_SIZE });
    const out = await html({ page: '3' });
    expect(articles(out)).toBe(30 - 2 * ORDERS_PAGE_SIZE);
    expect(shown(out)).toEqual([5, 4, 3, 2, 1, 0]);
  });

  it('a bad page number is page 1', async () => {
    orders = many(30);
    for (const page of ['abc', '0', '-3', '1.5', '']) {
      calls.length = 0;
      await html({ page });
      expect(calls[0]?.offset, page).toBe(0);
    }
  });

  it('requireAdmin runs before storage is touched', async () => {
    orders = many(3);
    await html();
    expect(events[0]).toBe('requireAdmin');
    expect(events.indexOf('getStorage')).toBeGreaterThan(0);
  });

  it('a page past the end redirects to the last page with the same filters', async () => {
    orders = many(30, (i) => ({ status: i % 2 ? 'done' : 'new' })); // 15 done
    await expect(html({ page: '9', status: 'done', q: 'زبون' })).rejects.toThrow('REDIRECT /admin?q=%D8%B2%D8%A8%D9%88%D9%86&status=done&page=2');
    await expect(html({ page: '9' })).rejects.toThrow('REDIRECT /admin?page=3');
  });

  it('an empty result on page 2 goes to the first page, which shows the empty state', async () => {
    orders = [];
    await expect(html({ page: '2' })).rejects.toThrow('REDIRECT /admin');
    await expect(html({ page: '2' })).rejects.not.toThrow('page=');
  });

  it('the last page itself does not redirect', async () => {
    orders = many(24);
    expect(articles(await html({ page: '2' }))).toBe(12);
  });
});

describe('filters reach storage', () => {
  it('every filter becomes the storage filter, with the offset', async () => {
    orders = many(3);
    // nothing matches, so the page redirects; the request it made is what counts here
    await html({ q: ' علي  ', status: 'printing', from: '2026-11-01', to: '2026-11-30', material: 'plastic', gov: 'البصرة', tg: 'unsent', page: '2' }).catch(() => '');
    expect(calls[0]).toMatchObject({
      limit: ORDERS_PAGE_SIZE,
      offset: ORDERS_PAGE_SIZE,
      search: 'علي',
      status: 'printing',
      material: 'plastic',
      governorate: 'البصرة',
      telegram: 'unsent',
    });
    expect(calls[0]?.since).toMatch(/^2026-10-31T21:00:00\.000Z$/);
    expect(calls[0]?.until).toMatch(/^2026-11-30T21:00:00\.000Z$/);
  });

  it('bad values are dropped before they reach storage', async () => {
    orders = many(3);
    await html({ status: 'x', material: 'x', gov: 'x', tg: 'x', from: 'x', to: '2026-02-31' });
    expect(calls[0]).toEqual({ limit: ORDERS_PAGE_SIZE, offset: 0 });
  });

  it('searches by customer name', async () => {
    orders = many(30);
    const out = await html({ q: 'زبون 7' });
    expect(shown(out)).toEqual([7]);
  });

  it('an empty search box is no search at all', async () => {
    orders = many(3);
    await html({ q: '   ' });
    expect(calls[0]).toEqual({ limit: ORDERS_PAGE_SIZE, offset: 0 });
  });
});

describe('status chips and counts', () => {
  it('counts «all» and each status with count-only requests under the OTHER filters (never the status one)', async () => {
    orders = many(10, (i) => ({ status: i < 4 ? 'done' : 'new', price: { material: i % 2 ? 'plastic' : 'paper', sheets: 1, totalIqd: 1 } }));
    const out = await html({ status: 'done', material: 'paper' });
    const counting = calls.filter((c) => c.limit === 0);
    expect(counting).toHaveLength(5);
    for (const c of counting) expect(c).toMatchObject({ offset: 0, material: 'paper' });
    expect(counting.map((c) => c.status).sort()).toEqual(['cancelled', 'done', 'new', 'printing', undefined]);
    // the main request keeps the status
    expect(calls.find((c) => c.limit === ORDERS_PAGE_SIZE)).toMatchObject({ status: 'done', material: 'paper' });
    // the numbers: paper orders are the even ones (0,2,4,6,8): done among them 0,2 -> 2; new 4,6,8 -> 3; all 5
    const nav = out.slice(out.indexOf('<nav'), out.indexOf('</nav>'));
    expect(nav).toMatch(/aria-current="true"[^>]*>مكتمل<bdi[^>]*>2</);
    expect(nav).toMatch(/>جديد<bdi[^>]*>3</);
    expect(nav).toMatch(/>الكل<bdi[^>]*>5</);
  });

  it('chips are links that keep the other filters, switch the status and drop the page', async () => {
    orders = many(40, () => ({ notified: { telegram: 'sent' } }));
    const out = await html({ q: 'زبون', status: 'new', page: '2', tg: 'sent' });
    const nav = out.slice(out.indexOf('<nav'), out.indexOf('</nav>'));
    const links = hrefs(nav);
    expect(links).toEqual([
      '/admin?q=%D8%B2%D8%A8%D9%88%D9%86&tg=sent',
      '/admin?q=%D8%B2%D8%A8%D9%88%D9%86&status=new&tg=sent',
      '/admin?q=%D8%B2%D8%A8%D9%88%D9%86&status=printing&tg=sent',
      '/admin?q=%D8%B2%D8%A8%D9%88%D9%86&status=done&tg=sent',
      '/admin?q=%D8%B2%D8%A8%D9%88%D9%86&status=cancelled&tg=sent',
    ]);
    for (const s of ['new', 'printing', 'done', 'cancelled'] as const) expect(nav).toContain(order.status[s]);
    expect(nav.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it('with no status chosen «الكل» is the current one', async () => {
    orders = many(3);
    const out = await html();
    const nav = out.slice(out.indexOf('<nav'), out.indexOf('</nav>'));
    expect(nav).toMatch(/aria-current="true"[^>]*>الكل</);
  });

  it('a failed count only hides its number', async () => {
    orders = many(3);
    failCounts = true;
    const out = await html();
    expect(articles(out)).toBe(3);
    const nav = out.slice(out.indexOf('<nav'), out.indexOf('</nav>'));
    expect(nav).toContain(order.status.new);
    expect(nav).not.toMatch(/<bdi/);
  });
});

describe('search form and filter box', () => {
  const form = (out: string) => out.slice(out.indexOf('<form'), out.indexOf('</form>'));

  it('a plain GET form to /admin: search box, submit, no client script', async () => {
    orders = many(3);
    const f = form(await html({ q: 'علي' }));
    expect(f).toContain('method="get"');
    expect(f).toContain('action="/admin"');
    expect(f).not.toContain('<script');
    expect(f).toMatch(/<input[^>]*type="search"[^>]*name="q"[^>]*value="علي"/);
    expect(f).toContain(admin.designs.filters.submit);
  });

  it('the status chip travels with a search; page does not', async () => {
    orders = many(30);
    expect(form(await html({ status: 'done', page: '1' }))).toMatch(/<input[^>]*type="hidden"[^>]*name="status"[^>]*value="done"/);
    expect(form(await html())).not.toMatch(/type="hidden"/);
    expect(form(await html({ page: '2' }))).not.toContain('name="page"');
  });

  it('the filters sit in a <details>: closed with none active, open with the number of active ones', async () => {
    orders = many(3);
    const closed = form(await html({ status: 'done', q: 'x' }));
    expect(closed).toMatch(/<details(?![^>]*\bopen\b)/);
    expect(closed).not.toMatch(/rounded-pill bg-ink/);
    const open = form(await html({ material: 'paper', tg: 'sent', from: '2026-11-01', to: '2026-11-02' }));
    expect(open).toMatch(/<details[^>]*\bopen\b/);
    expect(open).toMatch(/rounded-pill bg-ink[^>]*><bdi[^>]*>3</);
  });

  it('every filter control is in the form with the current value selected', async () => {
    orders = many(3);
    const f = form(await html({ material: 'plastic', gov: 'ذي قار', tg: 'unsent', from: '2026-11-01', to: '2026-11-09' }));
    expect(f).toMatch(/<option value="plastic" selected/);
    expect(f).toMatch(/<option value="ذي قار" selected/);
    expect(f).toMatch(/<option value="unsent" selected/);
    expect(f).toMatch(/<input[^>]*type="date"[^>]*name="from"[^>]*value="2026-11-01"/);
    expect(f).toMatch(/<input[^>]*type="date"[^>]*name="to"[^>]*value="2026-11-09"/);
  });

  it('swapped dates are shown the right way round', async () => {
    orders = many(3);
    const f = form(await html({ from: '2026-11-09', to: '2026-11-01' }));
    expect(f).toMatch(/name="from"[^>]*value="2026-11-01"/);
    expect(f).toMatch(/name="to"[^>]*value="2026-11-09"/);
  });

  it('hostile search text is escaped in the box and cannot add a field', async () => {
    orders = many(3);
    const f = form(await html({ q: '"><script>alert(1)</script>' }));
    expect(f).not.toContain('<script>');
    expect(f).toContain('&quot;&gt;&lt;script&gt;');
  });
});

describe('results line and empty states', () => {
  it('no line when nothing is active', async () => {
    orders = many(3);
    const out = await html();
    expect(out).not.toContain('لقينا');
  });

  it('says how many orders were found, with a clear link, when a filter is active', async () => {
    orders = many(30);
    const out = await html({ status: 'new' });
    expect(out).toMatch(/لقينا\s*<bdi[^>]*>30<\/bdi>\s*طلب/);
    expect(hrefs(out)).toContain('/admin');
    expect(out).toContain(admin.designs.filters.clear);
  });

  it('no orders at all: the old empty state, no filter bar', async () => {
    orders = [];
    const out = await html();
    expect(out).toContain(admin.orders.empty);
    expect(out).not.toContain('<form');
    expect(out).not.toContain(ordersList.noResult);
  });

  it('no result for the filters: its own empty state with a clear link, and the filter bar stays', async () => {
    orders = many(5);
    const out = await html({ q: 'ما موجود' });
    expect(out).toContain(ordersList.noResult);
    expect(out).toContain(ordersList.noResultHint);
    expect(out).not.toContain(admin.orders.empty);
    expect(out).toContain('<form');
    expect(hrefs(out.slice(out.indexOf(ordersList.noResult)))).toContain('/admin');
  });

  it('a search of punctuation only is no result, never the whole list', async () => {
    orders = many(5);
    const out = await html({ q: '???' });
    expect(articles(out)).toBe(0);
    expect(out).toContain(ordersList.noResult);
  });
});

describe('pager', () => {
  const pager = (out: string) => out.slice(out.lastIndexOf('<nav'));

  it('one page: no pager', async () => {
    orders = many(5);
    expect(await html()).not.toContain(ordersList.pager);
  });

  it('first page: only «next»; last page: only «previous»; middle: both; the links keep every filter', async () => {
    orders = many(30);
    const first = pager(await html({ q: 'زبون' }));
    expect(hrefs(first)).toEqual(['/admin?q=%D8%B2%D8%A8%D9%88%D9%86&page=2']);
    expect(first).toContain(admin.designs.next);
    expect(first).not.toContain(admin.designs.prev);
    expect(first).toContain('1 / 3');
    const mid = pager(await html({ q: 'زبون', page: '2' }));
    expect(hrefs(mid)).toEqual(['/admin?q=%D8%B2%D8%A8%D9%88%D9%86', '/admin?q=%D8%B2%D8%A8%D9%88%D9%86&page=3']);
    const last = pager(await html({ q: 'زبون', status: 'new', page: '3' }));
    expect(hrefs(last)).toEqual(['/admin?q=%D8%B2%D8%A8%D9%88%D9%86&status=new&page=2']);
    expect(last).toContain(admin.designs.prev);
    expect(last).not.toContain(admin.designs.next);
  });

  it('«next» points left and «previous» right (RTL)', async () => {
    orders = many(30);
    const mid = pager(await html({ page: '2' }));
    expect(mid.indexOf('lucide-arrow-right')).toBeGreaterThan(-1);
    expect(mid.indexOf('lucide-arrow-right')).toBeLessThan(mid.indexOf('lucide-arrow-left'));
  });

  it('every link of the filter bar and the pager has prefetch off (the page is dynamic and counts orders)', () => {
    for (const f of ['OrdersFilterBar.tsx', 'OrdersPager.tsx']) {
      const src = readFileSync(`src/app/admin/orders/${f}`, 'utf8');
      const links = src.match(/<Link\b/g)?.length ?? 0;
      const off = src.match(/prefetch=\{false\}/g)?.length ?? 0;
      expect(links, f).toBeGreaterThan(0);
      expect(off, f).toBe(links);
    }
    const page = readFileSync('src/app/admin/page.tsx', 'utf8');
    expect(page.match(/<Link\b/g)?.length).toBe(page.match(/prefetch=\{false\}/g)?.length);
  });
});

describe('the note for a card that left the list', () => {
  it('its live region is always on the page, above the cards and in the no-result state too', async () => {
    orders = many(3);
    const withCards = await html();
    const region = /<div[^>]*role="status"[^>]*aria-live="polite"[^>]*tabindex="-1"/;
    expect(withCards).toMatch(region);
    expect(withCards.search(region)).toBeLessThan(withCards.indexOf('<ul'));
    const none = await html({ q: 'ما موجود' });
    expect(none).toMatch(region);
    expect(none.search(region)).toBeLessThan(none.indexOf(ordersList.noResult));
  });

  it('every card carries its order id for the focus check', async () => {
    orders = many(3);
    const out = await html();
    for (let i = 0; i < 3; i++) expect(out).toContain(`data-order-id="${ids(i)}"`);
  });
});

describe('review fixes', () => {
  it('the search form turns autocomplete off (Back must not put old values over the page)', async () => {
    orders = many(3);
    expect(await html()).toMatch(/<form[^>]*role="search"[^>]*autoComplete="off"|<form[^>]*autoComplete="off"[^>]*role="search"/i);
  });

  it('the status chips wrap instead of scrolling sideways, so the current one is always on screen', async () => {
    orders = many(3);
    const out = await html({ status: 'done' });
    const nav = out.slice(out.indexOf('<nav'), out.indexOf('</nav>'));
    expect(nav).toContain('flex-wrap');
    expect(nav).not.toContain('overflow-x-auto');
  });

  it('the dates get their own row below the selects until lg, and stack under 360px', async () => {
    orders = many(3);
    const out = await html({ from: '2026-11-01' });
    expect(out).toContain('sm:grid-cols-3 lg:grid-cols-5');
    expect(out).toContain('grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:col-span-3 lg:col-span-2');
  });

  it('a status or a date range with no result does not talk about a search word', async () => {
    orders = many(5);
    for (const sp of [{ status: 'done' }, { status: 'done', from: '2020-01-01', to: '2020-02-01' }] as Array<Record<string, string>>) {
      const out = await html(sp);
      expect(out).toContain(ordersList.noResult);
      expect(ordersList.noResult + ordersList.noResultHint).not.toContain('كلمة');
    }
  });

  it('the live region is visually hidden (not display:none) while it holds no note', async () => {
    orders = many(3);
    const out = await html();
    const region = /<div[^>]*role="status"[^>]*aria-live="polite"[^>]*>/.exec(out)?.[0] ?? '';
    expect(region).toContain('class="sr-only"');
    expect(region).not.toContain('hidden');
  });

  it('the size of an order stays in one piece', async () => {
    orders = many(1);
    expect(await html()).toMatch(/<bdi dir="ltr" class="tabular-nums inline-block">[^<]*×[^<]*<\/bdi>/);
  });
});
