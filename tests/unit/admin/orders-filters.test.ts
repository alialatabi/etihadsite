import { describe, expect, it } from 'vitest';
import { governorates } from '@/content/ar/governorates';
import {
  MAX_ORDER_QUERY_LENGTH,
  backQuery,
  ordersHref,
  ordersQuery,
  parseOrderFilters,
  type OrderFilterEcho,
} from '@/app/admin/orders/filters';
import { shopDayEndIso, shopDayStartIso } from '@/app/admin/designs/filters';

const none: OrderFilterEcho = { q: '', status: '', from: '', to: '', material: '', gov: '', tg: '' };

describe('parseOrderFilters', () => {
  it('no parameters: nothing active, page 1, an empty filter', () => {
    const f = parseOrderFilters({});
    expect(f.echo).toEqual(none);
    expect(f.filter).toEqual({});
    expect(f.page).toBe(1);
    expect(f.active).toBe(false);
    expect(f.detailCount).toBe(0);
  });

  it('reads every valid value into the echo and the storage filter', () => {
    const f = parseOrderFilters({
      q: '  احمد   علي ',
      status: 'printing',
      from: '2026-11-01',
      to: '2026-11-30',
      material: 'plastic',
      gov: 'البصرة',
      tg: 'unsent',
      page: '3',
    });
    expect(f.echo).toEqual({
      q: 'احمد علي',
      status: 'printing',
      from: '2026-11-01',
      to: '2026-11-30',
      material: 'plastic',
      gov: 'البصرة',
      tg: 'unsent',
    });
    expect(f.filter).toEqual({
      search: 'احمد علي',
      status: 'printing',
      since: shopDayStartIso('2026-11-01'),
      until: shopDayEndIso('2026-11-30'),
      material: 'plastic',
      governorate: 'البصرة',
      telegram: 'unsent',
    });
    expect(f.page).toBe(3);
    expect(f.active).toBe(true);
    // material, governorate, Telegram and the date range: four filters inside the details
    expect(f.detailCount).toBe(4);
  });

  it('drops bad values and never throws', () => {
    const f = parseOrderFilters({
      status: 'bogus',
      material: 'gold',
      gov: 'Atlantis',
      tg: 'maybe',
      from: '2026-02-31',
      to: 'tomorrow',
      page: 'abc',
    });
    expect(f.echo).toEqual(none);
    expect(f.filter).toEqual({});
    expect(f.page).toBe(1);
    expect(f.active).toBe(false);
  });

  it('every governorate of the site is accepted, nothing else', () => {
    for (const g of governorates) expect(parseOrderFilters({ gov: g }).filter.governorate).toBe(g);
    expect(parseOrderFilters({ gov: 'بغداد ' }).filter.governorate).toBeUndefined();
    expect(parseOrderFilters({ gov: 'بغ' }).filter.governorate).toBeUndefined();
  });

  it('an empty or blank search is no search (not a search that matches nothing)', () => {
    for (const q of ['', '   ', undefined]) {
      const f = parseOrderFilters({ q });
      expect(f.filter.search).toBeUndefined();
      expect(f.active).toBe(false);
    }
  });

  it('a punctuation-only search is kept: storage answers it with no rows', () => {
    const f = parseOrderFilters({ q: '???' });
    expect(f.filter.search).toBe('???');
    expect(f.active).toBe(true);
  });

  it('cuts a long search at MAX_ORDER_QUERY_LENGTH', () => {
    const f = parseOrderFilters({ q: 'ا'.repeat(500) });
    expect(f.echo.q).toHaveLength(MAX_ORDER_QUERY_LENGTH);
    expect(f.filter.search).toHaveLength(MAX_ORDER_QUERY_LENGTH);
  });

  it('a repeated parameter uses its first value', () => {
    const f = parseOrderFilters({ status: ['done', 'new'], q: ['a', 'b'], page: ['2', '9'] });
    expect(f.echo.status).toBe('done');
    expect(f.echo.q).toBe('a');
    expect(f.page).toBe(2);
  });

  it('from after to: the days are swapped before they become instants (the end is the start of the NEXT day)', () => {
    const f = parseOrderFilters({ from: '2026-11-30', to: '2026-11-01' });
    expect(f.echo.from).toBe('2026-11-01');
    expect(f.echo.to).toBe('2026-11-30');
    expect(f.filter.since).toBe(shopDayStartIso('2026-11-01'));
    expect(f.filter.until).toBe(shopDayEndIso('2026-11-30'));
  });

  it('one day only: from = to is that whole day', () => {
    const f = parseOrderFilters({ from: '2026-11-05', to: '2026-11-05' });
    expect(f.filter.since).toBe(shopDayStartIso('2026-11-05'));
    expect(f.filter.until).toBe(shopDayEndIso('2026-11-05'));
    expect(f.detailCount).toBe(1);
  });

  it('only one end of the range', () => {
    expect(parseOrderFilters({ from: '2026-11-05' }).filter).toEqual({ since: shopDayStartIso('2026-11-05') });
    expect(parseOrderFilters({ to: '2026-11-05' }).filter).toEqual({ until: shopDayEndIso('2026-11-05') });
  });

  it('a status alone is active but is not one of the filters inside the details', () => {
    const f = parseOrderFilters({ status: 'done' });
    expect(f.active).toBe(true);
    expect(f.detailCount).toBe(0);
  });
});

describe('ordersQuery / ordersHref', () => {
  it('no filters: the bare list', () => {
    expect(ordersQuery(none)).toBe('');
    expect(ordersHref(none)).toBe('/admin');
  });

  it('keeps every filter and adds page only above 1', () => {
    const e = { q: 'علي', status: 'new', from: '2026-11-01', to: '2026-11-30', material: 'paper', gov: 'بغداد', tg: 'sent' } as const;
    const q = new URLSearchParams(ordersQuery(e));
    expect(Object.fromEntries(q)).toEqual({ ...e });
    expect(ordersQuery(e, { page: 1 })).toBe(ordersQuery(e));
    expect(new URLSearchParams(ordersQuery(e, { page: 4 })).get('page')).toBe('4');
  });

  it('a status override replaces the status and DROPS the page', () => {
    const e = { ...none, q: 'x', status: 'new' } as const;
    expect(ordersHref(e, { status: 'done', page: 5 })).toBe('/admin?q=x&status=done');
    expect(ordersHref(e, { status: '' })).toBe('/admin?q=x');
  });

  it('round trip: what is written is read back', () => {
    const e: OrderFilterEcho = { q: 'ص&م=#', status: 'done', from: '2026-11-01', to: '', material: 'plastic', gov: 'ذي قار', tg: 'unsent' };
    const url = new URL(`http://x${ordersHref(e, { page: 2 })}`);
    const back = parseOrderFilters(Object.fromEntries(url.searchParams));
    expect(back.echo).toEqual(e);
    expect(back.page).toBe(2);
  });
});

describe('backQuery', () => {
  it('rebuilds the list query from validated values only', () => {
    expect(backQuery('status=new&page=2&material=plastic')).toBe('status=new&material=plastic&page=2');
    expect(backQuery(['status=done', 'status=new'])).toBe('status=done');
    expect(backQuery('q=%D8%B2&evil=1&or=(a)')).toBe('q=%D8%B2');
  });

  it('nothing, junk and hostile values give no list state', () => {
    for (const bad of [undefined, '', 'https://evil.example/', '//evil.example', 'javascript:alert(1)', 'status=bogus&page=-3&gov=x', 'a'.repeat(2001)]) {
      expect(backQuery(bad as string | undefined), String(bad)).toBe('');
    }
  });
});
