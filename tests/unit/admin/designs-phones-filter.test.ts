import { describe, expect, it } from 'vitest';
import { buildIpEntries, buildPhoneEntries, type HeavyInputs } from '@/app/admin/designs/heavy';
import {
  chipCounts,
  matchIps,
  matchPhones,
  searchNeedle,
  stateAndUsage,
  type PhonesFilter,
} from '@/app/admin/designs/phones-filter';
import type { PhonesEcho } from '@/app/admin/designs/phones-params';
import type { AiLeadIp, AiLeadRecord, AiPhoneDay, AiUsageRow } from '@/lib/types';

// Invented phones and documentation IPs only (RFC 5737 / RFC 3849).
const phone = (n: number) => `964770${String(n).padStart(7, '0')}`;
const K1 = '1'.repeat(64); // 192.0.2.50, shared by P1 and P2
const K2 = '2'.repeat(64); // 198.51.100.62 (P1 only)
const K3 = '3'.repeat(64); // 2001:db8::7 (P3 only)
const K4 = '4'.repeat(64); // 203.0.113.5, no phone
const TODAY = '2026-12-02';

const ip = (ipKey: string, text: string, lastAt: string, count = 1): AiLeadIp => ({ ipKey, ip: text, firstAt: lastAt, lastAt, count });
const lead = (p: string, lastAt: string, ips: AiLeadIp[], over: Partial<AiLeadRecord> = {}): AiLeadRecord => ({
  phone: p,
  firstAt: '2026-11-20T08:00:00.000Z',
  lastAt,
  designs: 2,
  blocked: false,
  blockedAt: null,
  ips,
  ...over,
});
const days = (p: string, day: string, count: number): AiPhoneDay => ({ phone: p, day, count });
const usageOn = (ipKey: string, text: string, day: string, count: number): AiUsageRow => ({ day, ipKey, ip: text, kind: 'image', count, lastAt: `${day}T10:00:00.000Z` });

const P1 = phone(1); // heavy today, two IPs
const P2 = phone(2); // normal, shares K1
const P3 = phone(3); // blocked, IPv6
const P4 = phone(4); // heavy on 3 days
const inputs: HeavyInputs = {
  leads: [
    lead(P1, '2026-12-02T09:00:00.000Z', [ip(K1, '192.0.2.50', '2026-12-02T09:00:00.000Z', 3), ip(K2, '198.51.100.62', '2026-12-01T09:00:00.000Z')]),
    lead(P2, '2026-12-01T09:00:00.000Z', [ip(K1, '192.0.2.50', '2026-12-01T09:00:00.000Z')]),
    lead(P3, '2026-11-25T09:00:00.000Z', [ip(K3, '2001:DB8::7', '2026-11-25T09:00:00.000Z')], { blocked: true, blockedAt: '2026-11-26T09:00:00.000Z' }),
    lead(P4, '2026-12-02T07:00:00.000Z', []),
  ],
  blocks: [{ ipKey: K4, ip: '203.0.113.5', createdAt: '2026-12-01T12:00:00.000Z' }],
  usageRows: [usageOn(K1, '192.0.2.50', TODAY, 5), usageOn(K2, '198.51.100.62', '2026-12-01', 1)],
  phoneDays: [days(P1, TODAY, 4), days(P2, '2026-12-01', 1), days(P4, TODAY, 1), days(P4, '2026-12-01', 1), days(P4, '2026-11-30', 1)],
  today: TODAY,
  perIpDailyLimit: 5,
};
const phones = buildPhoneEntries(inputs);
const ips = buildIpEntries(inputs);

const NONE: PhonesEcho = { view: 'phone', q: '', state: '', usage: '', links: '', from: '', to: '', ip: '', phone: '' };
const f = (echo: Partial<PhonesEcho> = {}, over: Partial<PhonesFilter> = {}): PhonesFilter => ({
  echo: { ...NONE, ...echo },
  sinceIso: null,
  untilIso: null,
  usageKnown: true,
  ...over,
});
const keysOf = (xs: { phone: string }[]) => xs.map((x) => x.phone);
const ipKeysOf = (xs: { ipKey: string }[]) => xs.map((x) => x.ipKey);

describe('searchNeedle', () => {
  it('phone digits: 0770 / 964 / +964 / Arabic digits / separators give the same digits', () => {
    expect(searchNeedle('0770 000 0001').phone).toBe('7700000001');
    expect(searchNeedle('+964 770-000-0001').phone).toBe('7700000001');
    expect(searchNeedle('٠٧٧٠٠٠٠٠٠٠١').phone).toBe('7700000001');
    expect(searchNeedle('(770) 000').phone).toBe('770000');
  });

  it('«0» and «964» are not a search: no needle of either kind', () => {
    for (const q of ['0', '00', '964', '+964', '0964', '07', '77']) expect(searchNeedle(q)).toEqual({ phone: '', ip: '' });
  });

  it('an IP needle is lower-cased, hex / dots / colons, with a dot or a colon, at least 3 chars', () => {
    expect(searchNeedle('5.62').ip).toBe('5.62');
    expect(searchNeedle('2001:DB8').ip).toBe('2001:db8');
    expect(searchNeedle('٥.٦٢').ip).toBe('5.62');
    expect(searchNeedle('::1').ip).toBe('::1');
    expect(searchNeedle('1.').ip).toBe('');
  });

  it('a bare run of 3+ hex characters (192, 2001, db8, fe80) is an IP needle too; digits are also a phone needle', () => {
    expect(searchNeedle('192')).toEqual({ phone: '192', ip: '192' });
    expect(searchNeedle('2001')).toEqual({ phone: '2001', ip: '2001' });
    expect(searchNeedle('DB8')).toEqual({ phone: '', ip: 'db8' });
    expect(searchNeedle('fe80')).toEqual({ phone: '', ip: 'fe80' });
    expect(searchNeedle('٢٠٠١').ip).toBe('2001');
    expect(searchNeedle('ab')).toEqual({ phone: '', ip: '' });
  });

  it('bare «000» and the country-code forms are still no search', () => {
    for (const q of ['000', '0000', '0964', '00964', '+964', ' 964 ']) expect(searchNeedle(q)).toEqual({ phone: '', ip: '' });
  });

  it('a short prefix (077, 078, 96477) and the tail of a number (9645) are phone searches', () => {
    expect(searchNeedle('077')).toMatchObject({ ip: '', phoneStart: '77', phoneAlt: '077' });
    expect(searchNeedle('039')).toMatchObject({ phoneStart: '39', phoneAlt: '039' });
    expect(searchNeedle('96477')).toMatchObject({ phoneStart: '77' });
    expect(searchNeedle('9645')).toMatchObject({ phoneAlt: '9645' });
    expect(searchNeedle('0770')).toMatchObject({ phone: '770' });
    expect(searchNeedle('07')).toEqual({ phone: '', ip: '' });
  });

  it('invisible direction marks and typographic hyphens in a pasted number or IP are ignored', () => {
    expect(searchNeedle('\u202a+964 770 123 4567\u202c').phone).toBe('7701234567');
    expect(searchNeedle('\u20660770 123 4567\u2069').phone).toBe('7701234567');
    expect(searchNeedle('\u200e0770 123 4567').phone).toBe('7701234567');
    expect(searchNeedle('0770\u2011123\u20114567').phone).toBe('7701234567');
    expect(searchNeedle('\u202a192.0.2.5\u202c').ip).toBe('192.0.2.5');
  });

  it('text of neither kind gives nothing', () => {
    for (const q of ['علي', '<script>alert(1)</script>', "'; drop table", '%00', 'zz.zz', 'x770y', '1.2.3.4 5.6.7.8 abc', 'xyz']) {
      expect(searchNeedle(q)).toEqual({ phone: '', ip: '' });
    }
  });

  it('a text is ONE kind: a dotted or colon text is an IP needle only, never also phone digits', () => {
    expect(searchNeedle('0770.123')).toEqual({ phone: '', ip: '0770.123' });
    expect(searchNeedle('5.62')).toEqual({ phone: '', ip: '5.62' });
    expect(searchNeedle('198.51')).toEqual({ phone: '', ip: '198.51' });
    expect(searchNeedle('0770 123 4567')).toEqual({ phone: '7701234567', ip: '' });
  });
});

describe('matchPhones', () => {
  it('no search, no filter: everything, order untouched', () => {
    expect(keysOf(matchPhones(phones, ips, f()))).toEqual(keysOf(phones));
  });

  it('a phone search matches the digits anywhere in the number, in any spelling', () => {
    expect(keysOf(matchPhones(phones, ips, f({ q: '0770 000 0002' })))).toEqual([P2]);
    expect(keysOf(matchPhones(phones, ips, f({ q: '+964 7700000003' })))).toEqual([P3]);
    expect(keysOf(matchPhones(phones, ips, f({ q: '٠٠٠٠٠٠٤' })))).toEqual([P4]);
    expect(matchPhones(phones, ips, f({ q: '770' })).length).toBe(4);
  });

  it('«0» and «964» match nothing (never everything)', () => {
    expect(matchPhones(phones, ips, f({ q: '0' }))).toEqual([]);
    expect(matchPhones(phones, ips, f({ q: '964' }))).toEqual([]);
  });

  it('an IP search finds the phones linked to a matching IP, case-insensitively, IPv6 included', () => {
    expect(keysOf(matchPhones(phones, ips, f({ q: '192.0.2.5' }))).sort()).toEqual([P1, P2].sort());
    expect(keysOf(matchPhones(phones, ips, f({ q: '1.100.6' })))).toEqual([P1]);
    expect(keysOf(matchPhones(phones, ips, f({ q: '100.62' })))).toEqual([P1]);
    expect(keysOf(matchPhones(phones, ips, f({ q: '2001:db8' })))).toEqual([P3]);
    expect(keysOf(matchPhones(phones, ips, f({ q: '2001:DB8::7' })))).toEqual([P3]);
  });

  it('searches every stored text of the IP key, not only the one on this phone row', () => {
    const more: HeavyInputs = {
      ...inputs,
      usageRows: [...inputs.usageRows!, usageOn(K2, '198.51.100.99', TODAY, 1)],
    };
    const p = buildPhoneEntries(more);
    const i = buildIpEntries(more);
    expect(keysOf(matchPhones(p, i, f({ q: '100.99' })))).toEqual([P1]);
  });

  it('hostile or unknown text matches nothing', () => {
    expect(matchPhones(phones, ips, f({ q: '<script>' }))).toEqual([]);
    expect(matchPhones(phones, ips, f({ q: '%' }))).toEqual([]);
    expect(matchPhones(phones, ips, f({ q: 'علي' }))).toEqual([]);
  });

  it('links: more than one IP', () => {
    expect(keysOf(matchPhones(phones, ips, f({ links: 'multi' })))).toEqual([P1]);
  });

  it('an exact IP key and an exact phone', () => {
    expect(keysOf(matchPhones(phones, ips, f({ ip: K1 }))).sort()).toEqual([P1, P2].sort());
    expect(keysOf(matchPhones(phones, ips, f({ ip: K4 })))).toEqual([]);
    expect(keysOf(matchPhones(phones, ips, f({ phone: P3 })))).toEqual([P3]);
  });

  it('dates apply to the last activity: from inclusive, until exclusive', () => {
    const since = '2026-12-01T21:00:00.000Z'; // start of the shop day Dec 2
    expect(keysOf(matchPhones(phones, ips, f({}, { sinceIso: since })))).toEqual([P1, P4]);
    const until = '2026-12-01T21:00:00.000Z';
    expect(keysOf(matchPhones(phones, ips, f({}, { untilIso: until })))).toEqual([P2, P3]);
    expect(matchPhones(phones, ips, f({}, { sinceIso: since, untilIso: since }))).toEqual([]);
  });

  it('keeps the order it was given (heavy first stays)', () => {
    expect(keysOf(matchPhones(phones, ips, f()))).toEqual([P1, P4, P2, P3]);
  });
});

describe('a dotted IP search never finds a phone by its digits', () => {
  // 9647701562000 holds «562» and «19851»-like digits, but none of its IPs holds the text searched.
  const decoy = lead('9647701562000', '2026-12-02T08:00:00.000Z', [ip('9'.repeat(64), '203.0.113.200', '2026-12-02T08:00:00.000Z')]);
  const withDecoy: HeavyInputs = { ...inputs, leads: [...inputs.leads, decoy] };
  const p = buildPhoneEntries(withDecoy);
  const i = buildIpEntries(withDecoy);

  it('phone view: 5.62 and 100.62 do not return the decoy', () => {
    expect(keysOf(matchPhones(p, i, f({ q: '5.62' })))).toEqual([]);
    expect(keysOf(matchPhones(p, i, f({ q: '100.62' })))).toEqual([P1]);
  });

  it('ip view: the decoy number does not make its IP match', () => {
    expect(ipKeysOf(matchIps(i, f({ view: 'ip', q: '5.62' })))).toEqual([]);
    expect(ipKeysOf(matchIps(i, f({ view: 'ip', q: '198.51' })))).toEqual([K2]);
  });

  it('the decoy is still found by its own digits', () => {
    expect(keysOf(matchPhones(p, i, f({ q: '562' })))).toEqual(['9647701562000']);
  });
});

describe('matchIps', () => {
  it('an IP search matches any stored text; IPv6 and case included', () => {
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', q: '192.0.2.5' })))).toEqual([K1]);
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', q: '2001:db8' })))).toEqual([K3]);
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', q: '203.0.113' })))).toEqual([K4]);
  });

  it('a phone search finds the IPs the phone used', () => {
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', q: '0770 000 0001' }))).sort()).toEqual([K1, K2].sort());
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', q: '7700000003' })))).toEqual([K3]);
  });

  it('«0», «964» and hostile text match nothing', () => {
    expect(matchIps(ips, f({ view: 'ip', q: '0' }))).toEqual([]);
    expect(matchIps(ips, f({ view: 'ip', q: '964' }))).toEqual([]);
    expect(matchIps(ips, f({ view: 'ip', q: '<img src=x>' }))).toEqual([]);
  });

  it('links: more than one phone / no phone', () => {
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', links: 'multi' })))).toEqual([K1]);
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', links: 'none' })))).toEqual([K4]);
  });

  it('an exact IP key and an exact phone', () => {
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', ip: K2 })))).toEqual([K2]);
    expect(ipKeysOf(matchIps(ips, f({ view: 'ip', phone: P1 }))).sort()).toEqual([K1, K2].sort());
  });
});

describe('stateAndUsage', () => {
  it('state: active / blocked', () => {
    expect(keysOf(stateAndUsage(phones, f({ state: 'blocked' })))).toEqual([P3]);
    expect(keysOf(stateAndUsage(phones, f({ state: 'active' })))).toEqual([P1, P4, P2]);
    expect(keysOf(stateAndUsage(phones, f()))).toEqual([P1, P4, P2, P3]);
  });

  it('usage: heavy / used today', () => {
    expect(keysOf(stateAndUsage(phones, f({ usage: 'heavy' })))).toEqual([P1, P4]);
    expect(keysOf(stateAndUsage(phones, f({ usage: 'today' })))).toEqual([P1, P4]);
    expect(ipKeysOf(stateAndUsage(ips, f({ view: 'ip', usage: 'heavy' })))).toEqual([K1]);
  });

  it('a usage load that failed ignores the usage filter instead of hiding everything', () => {
    expect(keysOf(stateAndUsage(phones, f({ usage: 'heavy' }, { usageKnown: false })))).toEqual([P1, P4, P2, P3]);
  });
});

describe('chipCounts', () => {
  it('all / heavy / blocked of the list the other filters leave', () => {
    expect(chipCounts(phones)).toEqual({ all: 4, heavy: 2, blocked: 1 });
    expect(chipCounts(ips)).toEqual({ all: 4, heavy: 1, blocked: 1 });
    expect(chipCounts([])).toEqual({ all: 0, heavy: 0, blocked: 0 });
  });
});

describe('search by the first octet / group of an IP, and by short phone prefixes', () => {
  it('192 finds the IP by its first octet in both views, db8 and 2001 find the IPv6 one', () => {
    expect(keysOf(matchPhones(phones, ips, f({ q: '192' }))).sort()).toEqual([P1, P2].sort());
    expect(ipKeysOf(matchIps(ips, f({ q: '192' })))).toEqual([K1]);
    expect(keysOf(matchPhones(phones, ips, f({ q: 'db8' })))).toEqual([P3]);
    expect(ipKeysOf(matchIps(ips, f({ q: 'DB8' })))).toEqual([K3]);
    expect(ipKeysOf(matchIps(ips, f({ q: '2001' })))).toEqual([K3]);
    expect(ipKeysOf(matchIps(ips, f({ q: '203' })))).toEqual([K4]); // an IP with no phone
  });

  it('5.62 still does not find a phone by its digits (dotted text is IP only)', () => {
    const decoy = buildPhoneEntries({ ...inputs, leads: [lead('9647705620000', '2026-12-02T09:00:00.000Z', [])], phoneDays: [] });
    expect(matchPhones(decoy, [], f({ q: '5.62' }))).toEqual([]);
  });

  it('«077» / «96477» find phones by the start of the number, «9645» by the tail', () => {
    expect(matchPhones(phones, ips, f({ q: '077' })).length).toBe(4);
    expect(matchPhones(phones, ips, f({ q: '96477' })).length).toBe(4);
    const tail = '9647701239645';
    const more = buildPhoneEntries({ ...inputs, leads: [lead(tail, '2026-12-02T09:00:00.000Z', [])], phoneDays: [] });
    expect(keysOf(matchPhones(more, [], f({ q: '9645' })))).toEqual([tail]);
    expect(keysOf(matchPhones(more, [], f({ q: '0770 123 9645' })))).toEqual([tail]);
    expect(keysOf(matchPhones(more, [], f({ q: '964512' })))).toEqual([]);
    expect(matchPhones(more, [], f({ q: '964' }))).toEqual([]);
    expect(matchPhones(more, [], f({ q: '07' }))).toEqual([]);
  });

  it('a typed 0-prefixed fragment is found inside the number («039»), but «77» is never a substring search on its own', () => {
    const mid = buildPhoneEntries({ ...inputs, leads: [lead('9647701230391', '2026-12-02T09:00:00.000Z', [])], phoneDays: [] });
    expect(keysOf(matchPhones(mid, [], f({ q: '039' })))).toEqual(['9647701230391']);
    // 7977000000 holds «77» in the middle and no «077» and does not start with 77
    const odd = buildPhoneEntries({ ...inputs, leads: [lead('9647977000000', '2026-12-02T09:00:00.000Z', [])], phoneDays: [] });
    expect(matchPhones(odd, [], f({ q: '077' }))).toEqual([]);
  });

  it('a pasted number wrapped in direction marks finds the phone, and a wrapped IP finds the IP', () => {
    expect(keysOf(matchPhones(phones, ips, f({ q: '\u202a+964 770 000 0002\u202c' })))).toEqual([P2]);
    expect(ipKeysOf(matchIps(ips, f({ q: '\u2066203.0.113.5\u2069' })))).toEqual([K4]);
  });
});

describe('the leads are unknown (the load failed)', () => {
  it('the links filter is ignored in the IP view instead of claiming every IP has no phone', () => {
    expect(ipKeysOf(matchIps(ips, f({ links: 'none' }, { phonesKnown: false }))).length).toBe(ips.length);
    expect(ipKeysOf(matchIps(ips, f({ links: 'multi' }, { phonesKnown: false }))).length).toBe(ips.length);
    expect(ipKeysOf(matchIps(ips, f({ links: 'none' })))).toEqual([K4]);
  });
});
