import { describe, expect, it } from 'vitest';
import {
  MAX_PHONE_QUERY_LENGTH,
  PHONES_PAGE_SIZE,
  PHONES_PATH,
  parsePhonesParams,
  phonesBack,
  phonesHref,
  phonesQuery,
  type PhonesEcho,
} from '@/app/admin/designs/phones-params';

const KEY = 'ab'.repeat(32);
const PHONE = '9647700000001';
const NONE: PhonesEcho = { view: 'phone', q: '', state: '', usage: '', links: '', from: '', to: '', ip: '', phone: '' };

describe('parsePhonesParams', () => {
  it('no params: the phone view, nothing set, page 1, no notice', () => {
    const p = parsePhonesParams({});
    expect(p.echo).toEqual(NONE);
    expect(p).toMatchObject({ page: 1, error: null, active: false, detailCount: 0 });
  });

  it('the view is phone or ip; anything else is the phone view', () => {
    expect(parsePhonesParams({ view: 'ip' }).echo.view).toBe('ip');
    expect(parsePhonesParams({ view: 'phone' }).echo.view).toBe('phone');
    expect(parsePhonesParams({ view: 'IP' }).echo.view).toBe('phone');
    expect(parsePhonesParams({ view: '<b>' }).echo.view).toBe('phone');
    expect(parsePhonesParams({ view: ['ip', 'phone'] }).echo.view).toBe('ip');
  });

  it('the search keeps its text (spaces squeezed) and is cut at the longest IPv6 text, never at 30', () => {
    expect(parsePhonesParams({ q: ' 0770  123 ' }).echo.q).toBe('0770 123');
    expect(MAX_PHONE_QUERY_LENGTH).toBeGreaterThanOrEqual(45);
    const v6 = '2001:db8:85a3:8d3:1319:8a2e:370:7344';
    expect(parsePhonesParams({ q: v6 }).echo.q).toBe(v6);
    expect(parsePhonesParams({ q: '7'.repeat(500) }).echo.q).toHaveLength(MAX_PHONE_QUERY_LENGTH);
    expect(parsePhonesParams({ q: '   ' }).echo.q).toBe('');
    // invisible marks are removed BEFORE the length cut, so a pasted full IPv6 text with marks is not cut short
    expect(parsePhonesParams({ q: '\u202a0770 123 4567\u202c' }).echo.q).toBe('0770 123 4567');
    expect(parsePhonesParams({ q: `\u202a${v6}\u202c` }).echo.q).toBe(v6);
    expect(parsePhonesParams({ q: '\u200e\u200f' }).echo.q).toBe('');
  });

  it('state, usage and links accept only their values', () => {
    expect(parsePhonesParams({ state: 'blocked', usage: 'heavy', links: 'multi' }).echo).toMatchObject({
      state: 'blocked',
      usage: 'heavy',
      links: 'multi',
    });
    expect(parsePhonesParams({ state: 'active', usage: 'today' }).echo).toMatchObject({ state: 'active', usage: 'today' });
    expect(parsePhonesParams({ state: 'x', usage: 'y', links: 'z' }).echo).toMatchObject({ state: '', usage: '', links: '' });
  });

  it('links «none» (an IP with no phone) exists only in the ip view', () => {
    expect(parsePhonesParams({ view: 'ip', links: 'none' }).echo.links).toBe('none');
    expect(parsePhonesParams({ view: 'phone', links: 'none' }).echo.links).toBe('');
    expect(parsePhonesParams({ links: 'none' }).echo.links).toBe('');
  });

  it('dates must be real shop days; a backwards range is swapped as days; the instants are for the shop day', () => {
    const p = parsePhonesParams({ from: '2026-12-01', to: '2026-12-02' });
    expect(p.echo).toMatchObject({ from: '2026-12-01', to: '2026-12-02' });
    expect(p.sinceIso).toBe('2026-11-30T21:00:00.000Z');
    expect(p.untilIso).toBe('2026-12-02T21:00:00.000Z');
    const back = parsePhonesParams({ from: '2026-12-05', to: '2026-12-01' });
    expect(back.echo).toMatchObject({ from: '2026-12-01', to: '2026-12-05' });
    expect(parsePhonesParams({ from: '2026-02-31', to: 'x' })).toMatchObject({ echo: { from: '', to: '' }, sinceIso: null, untilIso: null });
  });

  it('ip is an exact 64-hex key and phone any way of writing a valid number; anything else is dropped', () => {
    expect(parsePhonesParams({ ip: KEY }).echo.ip).toBe(KEY);
    expect(parsePhonesParams({ ip: 'AB'.repeat(32) }).echo.ip).toBe('');
    expect(parsePhonesParams({ ip: '192.0.2.1' }).echo.ip).toBe('');
    expect(parsePhonesParams({ phone: '07700000001' }).echo.phone).toBe(PHONE);
    expect(parsePhonesParams({ phone: PHONE }).echo.phone).toBe(PHONE);
    expect(parsePhonesParams({ phone: '0770' }).echo.phone).toBe('');
  });

  it('page is a whole number from 1; the size is 24', () => {
    expect(PHONES_PAGE_SIZE).toBe(24);
    expect(parsePhonesParams({ page: '3' }).page).toBe(3);
    expect(parsePhonesParams({ page: '0' }).page).toBe(1);
    expect(parsePhonesParams({ page: '-2' }).page).toBe(1);
    expect(parsePhonesParams({ page: '2.5' }).page).toBe(1);
    expect(parsePhonesParams({ page: 'x' }).page).toBe(1);
  });

  it('only known notices pass', () => {
    expect(parsePhonesParams({ error: 'invalid' }).error).toBe('invalid');
    expect(parsePhonesParams({ error: 'notReady' }).error).toBe('notReady');
    expect(parsePhonesParams({ error: 'failed' }).error).toBe('failed');
    expect(parsePhonesParams({ error: '<script>' }).error).toBeNull();
    expect(parsePhonesParams({ error: ['failed', 'x'] }).error).toBe('failed');
  });

  it('active and detailCount: the box counts state, usage, links and the date range (once); the exact ones are not in the box', () => {
    expect(parsePhonesParams({ q: '0770' })).toMatchObject({ active: true, detailCount: 0 });
    expect(parsePhonesParams({ state: 'blocked', usage: 'heavy', links: 'multi', from: '2026-12-01', to: '2026-12-02' })).toMatchObject({
      active: true,
      detailCount: 4,
    });
    expect(parsePhonesParams({ ip: KEY })).toMatchObject({ active: true, detailCount: 0 });
    expect(parsePhonesParams({ view: 'ip' })).toMatchObject({ active: false });
  });
});

describe('phonesQuery / phonesHref', () => {
  it('the plain page has no query; the default view and page 1 are never written', () => {
    expect(phonesQuery(NONE)).toBe('');
    expect(phonesHref(NONE)).toBe(PHONES_PATH);
    expect(phonesQuery(NONE, { page: 1 })).toBe('');
  });

  it('writes what is set, in a fixed order, and round-trips through the parser', () => {
    const echo: PhonesEcho = { view: 'ip', q: '2001:db8', state: 'blocked', usage: 'heavy', links: 'none', from: '2026-12-01', to: '2026-12-02', ip: KEY, phone: PHONE };
    const q = phonesQuery(echo, { page: 3 });
    expect(q).toBe(`view=ip&q=2001%3Adb8&state=blocked&usage=heavy&links=none&from=2026-12-01&to=2026-12-02&ip=${KEY}&phone=${PHONE}&page=3`);
    expect(parsePhonesParams(Object.fromEntries(new URLSearchParams(q))).echo).toEqual(echo);
    expect(parsePhonesParams(Object.fromEntries(new URLSearchParams(q))).page).toBe(3);
  });

  it('a notice is carried; an override changes the view or a value and drops the page', () => {
    expect(phonesHref(NONE, { error: 'failed' })).toBe(`${PHONES_PATH}?error=failed`);
    expect(phonesHref({ ...NONE, q: '0770 123' }, { error: 'invalid' })).toBe(`${PHONES_PATH}?q=0770+123&error=invalid`);
    expect(phonesHref(NONE, { set: { usage: 'heavy' } })).toBe(`${PHONES_PATH}?usage=heavy`);
    expect(phonesHref({ ...NONE, state: 'blocked' }, { set: { state: '' }, page: 4 })).toBe(`${PHONES_PATH}?page=4`);
    expect(phonesHref(NONE, { set: { view: 'ip', ip: KEY } })).toBe(`${PHONES_PATH}?view=ip&ip=${KEY}`);
  });

  it('«none» links never ride into the phone view', () => {
    expect(phonesQuery({ ...NONE, view: 'ip', links: 'none' })).toBe('view=ip&links=none');
    expect(phonesQuery({ ...NONE, view: 'ip', links: 'none' }, { set: { view: 'phone' } })).toBe('');
  });

  it('cuts a long search', () => {
    expect(phonesQuery({ ...NONE, q: '7'.repeat(500) })).toBe(`q=${'7'.repeat(MAX_PHONE_QUERY_LENGTH)}`);
  });
});

describe('phonesBack', () => {
  it('rebuilds the list state from validated values only, view included', () => {
    expect(phonesBack(`view=ip&q=192.0.2.1&usage=heavy&page=2`)).toBe('view=ip&q=192.0.2.1&usage=heavy&page=2');
    expect(phonesBack('')).toBe('');
    expect(phonesBack(undefined)).toBe('');
  });

  it('drops anything unknown or hostile', () => {
    expect(phonesBack('q=%3Cscript%3E&evil=1&redirect=https://x.example&state=bogus&page=x')).toBe('q=%3Cscript%3E');
    expect(phonesBack('view=ip&links=none')).toBe('view=ip&links=none');
    expect(phonesBack('links=none')).toBe('');
    expect(phonesBack('x'.repeat(5000))).toBe('');
    expect(phonesBack(['usage=today', 'x'])).toBe('usage=today');
  });
});
