import { describe, expect, it } from 'vitest';
import {
  HEAVY_MIN_ACTIVE_DAYS,
  HEAVY_MIN_DAILY,
  HEAVY_WINDOW_DAYS,
  buildIpEntries,
  buildPhoneEntries,
  heavyDailyThreshold,
  heavyReason,
  usageOf,
  windowDays,
  windowStart,
  type HeavyInputs,
} from '@/app/admin/designs/heavy';
import { shopDayKey } from '@/lib/shop-time';
import type { AiBlock, AiLeadIp, AiLeadRecord, AiPhoneDay, AiUsageRow } from '@/lib/types';

// Invented phones and documentation IPs only (RFC 5737 / RFC 3849).
const phone = (n: number) => `964770${String(n).padStart(7, '0')}`;
const KEY_A = 'a'.repeat(64);
const KEY_B = 'b'.repeat(64);
const KEY_C = 'c'.repeat(64);
const KEY_D = 'd'.repeat(64);
const TODAY = '2026-12-02';

const leadIp = (ipKey: string, ip: string, count = 1, lastAt = '2026-12-02T08:00:00.000Z'): AiLeadIp => ({
  ipKey,
  ip,
  firstAt: '2026-12-01T08:00:00.000Z',
  lastAt,
  count,
});

const lead = (p: string, over: Partial<AiLeadRecord> = {}): AiLeadRecord => ({
  phone: p,
  firstAt: '2026-12-01T08:00:00.000Z',
  lastAt: '2026-12-02T08:00:00.000Z',
  designs: 1,
  blocked: false,
  blockedAt: null,
  ips: [],
  ...over,
});

const days = (p: string, day: string, count: number): AiPhoneDay => ({ phone: p, day, count });

const usage = (ipKey: string, day: string, count: number, over: Partial<AiUsageRow> = {}): AiUsageRow => ({
  day,
  ipKey,
  ip: '192.0.2.1',
  kind: 'image',
  count,
  lastAt: `${day}T10:00:00.000Z`,
  ...over,
});

const block = (ipKey: string, ip = '192.0.2.9'): AiBlock => ({ ipKey, ip, createdAt: '2026-12-01T12:00:00.000Z' });

const inputs = (over: Partial<HeavyInputs> = {}): HeavyInputs => ({
  leads: [],
  blocks: [],
  usageRows: [],
  phoneDays: [],
  today: TODAY,
  perIpDailyLimit: 5,
  ...over,
});

describe('named rule numbers', () => {
  it('are one place: 7 days, a daily floor of 3, 3 active days', () => {
    expect(HEAVY_WINDOW_DAYS).toBe(7);
    expect(HEAVY_MIN_DAILY).toBe(3);
    expect(HEAVY_MIN_ACTIVE_DAYS).toBe(3);
  });

  it('the daily threshold is max(3, limit - 1): 4 with the live limit 5', () => {
    expect(heavyDailyThreshold(5)).toBe(4);
    expect(heavyDailyThreshold(10)).toBe(9);
    expect(heavyDailyThreshold(3)).toBe(3);
    expect(heavyDailyThreshold(1)).toBe(3);
    expect(heavyDailyThreshold(Number.NaN)).toBe(3);
  });
});

describe('the 7 shop days window', () => {
  it('is today and the six days before it, oldest first', () => {
    expect(windowDays(TODAY)).toEqual([
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(windowStart(TODAY)).toBe('2026-11-26');
  });

  it('crosses months and a leap day', () => {
    expect(windowStart('2028-03-01')).toBe('2028-02-24');
    expect(windowDays('2028-03-01')).toContain('2028-02-29');
    expect(windowStart('2027-01-03')).toBe('2026-12-28');
  });

  it('follows the shop day, not the UTC date, around midnight', () => {
    // 22:30 UTC on 1 Dec is already 2 Dec in Baghdad.
    const today = shopDayKey(new Date('2026-12-01T22:30:00.000Z'));
    expect(today).toBe('2026-12-02');
    expect(windowDays(today).at(-1)).toBe('2026-12-02');
  });

  it('a malformed day is an empty window', () => {
    expect(windowDays('soon')).toEqual([]);
  });
});

describe('heavy rule', () => {
  const usageFor = (counts: Record<string, number>) => usageOf(new Map(Object.entries(counts)), TODAY);

  it('4 designs today (limit 5) is heavy and says today', () => {
    const u = usageFor({ [TODAY]: 4 });
    expect(heavyReason(u, 4)).toEqual({ kind: 'today', count: 4 });
  });

  it('3 designs today is not heavy at threshold 4', () => {
    expect(heavyReason(usageFor({ [TODAY]: 3 }), 4)).toBeNull();
  });

  it('yesterday counts the same way', () => {
    expect(heavyReason(usageFor({ '2026-12-01': 5 }), 4)).toEqual({ kind: 'yesterday', count: 5 });
  });

  it('today wins when both days qualify', () => {
    expect(heavyReason(usageFor({ [TODAY]: 4, '2026-12-01': 5 }), 4)).toEqual({ kind: 'today', count: 4 });
  });

  it('3 different days of the window is heavy even with one design a day', () => {
    const u = usageFor({ '2026-11-27': 1, '2026-11-30': 1, '2026-12-02': 1 });
    expect(u.activeDays).toBe(3);
    expect(heavyReason(u, 4)).toEqual({ kind: 'days', count: 3 });
  });

  it('2 busy days (3 + 3) are not heavy', () => {
    expect(heavyReason(usageFor({ '2026-12-01': 3, [TODAY]: 3 }), 4)).toBeNull();
  });

  it('a busy day older than yesterday does not count as a daily spike', () => {
    expect(heavyReason(usageFor({ '2026-11-29': 9 }), 4)).toBeNull();
  });

  it('days outside the window (older, or in the future) are ignored', () => {
    const u = usageFor({ '2026-11-25': 5, '2026-11-24': 5, '2026-12-03': 5, [TODAY]: 1 });
    expect(u).toEqual({ today: 1, yesterday: 0, windowTotal: 1, activeDays: 1 });
    expect(heavyReason(u, 4)).toBeNull();
  });

  it('counts today, yesterday, the window total and the days with designs', () => {
    const u = usageFor({ [TODAY]: 2, '2026-12-01': 1, '2026-11-26': 4, '2026-11-28': 0 });
    expect(u).toEqual({ today: 2, yesterday: 1, windowTotal: 7, activeDays: 3 });
  });

  it('no data is zeros and never heavy', () => {
    expect(usageOf(undefined, TODAY)).toEqual({ today: 0, yesterday: 0, windowTotal: 0, activeDays: 0 });
    expect(heavyReason(usageOf(undefined, TODAY), 4)).toBeNull();
  });
});

describe('buildPhoneEntries', () => {
  it('a phone counts its OWN designs: a busy shared IP does not make it heavy', () => {
    const phones = [1, 2, 3, 4, 5].map(phone);
    const entries = buildPhoneEntries(
      inputs({
        leads: phones.map((p) => lead(p, { ips: [leadIp(KEY_A, '198.51.100.7', 12)] })),
        // each phone designed once today; the shared carrier IP saw 5 designs today
        phoneDays: phones.map((p) => days(p, TODAY, 1)),
        usageRows: [usage(KEY_A, TODAY, 5)],
      }),
    );
    expect(entries).toHaveLength(5);
    for (const e of entries) {
      expect(e.heavy).toBeNull();
      expect(e.usage).toEqual({ today: 1, yesterday: 0, windowTotal: 1, activeDays: 1 });
    }
  });

  it('a phone is heavy by its own day counts', () => {
    const [e] = buildPhoneEntries(
      inputs({ leads: [lead(phone(1))], phoneDays: [days(phone(1), TODAY, 4), days(phone(1), '2026-11-20', 9)] }),
    );
    expect(e.heavy).toEqual({ kind: 'today', count: 4 });
    expect(e.usage).toEqual({ today: 4, yesterday: 0, windowTotal: 4, activeDays: 1 });
  });

  it('a failed phone-days load: no marks, usage null, the list still works', () => {
    const entries = buildPhoneEntries(inputs({ leads: [lead(phone(1)), lead(phone(2))], phoneDays: null }));
    expect(entries.map((e) => e.phone)).toEqual([phone(1), phone(2)]);
    expect(entries.every((e) => e.heavy === null && e.usage === null)).toBe(true);
  });

  it('a failed IP usage load does not touch the phone marks', () => {
    const [e] = buildPhoneEntries(inputs({ leads: [lead(phone(1))], phoneDays: [days(phone(1), TODAY, 5)], usageRows: null }));
    expect(e.heavy).toEqual({ kind: 'today', count: 5 });
  });

  it('carries the lead fields and each linked IP with its count, last time and block state', () => {
    const [e] = buildPhoneEntries(
      inputs({
        leads: [
          lead(phone(1), {
            designs: 7,
            blocked: true,
            blockedAt: '2026-12-02T09:00:00.000Z',
            ips: [
              leadIp(KEY_A, '192.0.2.1', 3, '2026-12-01T08:00:00.000Z'),
              leadIp(KEY_B, '2001:db8::1', 4, '2026-12-02T08:00:00.000Z'),
            ],
          }),
        ],
        blocks: [block(KEY_B, '2001:db8::1')],
      }),
    );
    expect(e).toMatchObject({ phone: phone(1), designs: 7, blocked: true, blockedAt: '2026-12-02T09:00:00.000Z' });
    expect(e.ips).toEqual([
      { ipKey: KEY_B, ip: '2001:db8::1', count: 4, lastAt: '2026-12-02T08:00:00.000Z', blocked: true },
      { ipKey: KEY_A, ip: '192.0.2.1', count: 3, lastAt: '2026-12-01T08:00:00.000Z', blocked: false },
    ]);
  });

  it('an IP row with no key is dropped', () => {
    const [e] = buildPhoneEntries(inputs({ leads: [lead(phone(1), { ips: [leadIp('', '192.0.2.1')] })] }));
    expect(e.ips).toEqual([]);
  });

  it('orders heavy unblocked, then heavy blocked, then the rest by last activity', () => {
    const entries = buildPhoneEntries(
      inputs({
        leads: [
          lead(phone(1), { lastAt: '2026-12-02T12:00:00.000Z' }), // normal, most recent
          lead(phone(2), { lastAt: '2026-12-01T12:00:00.000Z' }), // heavy
          lead(phone(3), { lastAt: '2026-12-02T09:00:00.000Z', blocked: true }), // heavy, blocked
          lead(phone(4), { lastAt: '2026-12-02T10:00:00.000Z' }), // heavy, more today
          lead(phone(5), { lastAt: '2026-11-30T12:00:00.000Z' }), // normal, older
          lead(phone(6), { lastAt: '2026-12-02T11:00:00.000Z' }), // heavy, same today as 2 but bigger window
        ],
        phoneDays: [
          days(phone(2), TODAY, 4),
          days(phone(3), TODAY, 9),
          days(phone(4), TODAY, 6),
          days(phone(6), TODAY, 4),
          days(phone(6), '2026-12-01', 2),
        ],
      }),
    );
    expect(entries.map((e) => e.phone)).toEqual([phone(4), phone(6), phone(2), phone(3), phone(1), phone(5)]);
  });

  it('a lead heavy by days only sorts among the heavy by its window total, then last activity', () => {
    const entries = buildPhoneEntries(
      inputs({
        leads: [
          lead(phone(1), { lastAt: '2026-12-01T10:00:00.000Z' }),
          lead(phone(2), { lastAt: '2026-12-02T10:00:00.000Z' }),
        ],
        phoneDays: [
          days(phone(1), '2026-11-27', 1),
          days(phone(1), '2026-11-28', 1),
          days(phone(1), '2026-11-29', 1),
          days(phone(2), '2026-11-27', 1),
          days(phone(2), '2026-11-28', 1),
          days(phone(2), '2026-11-29', 1),
        ],
      }),
    );
    expect(entries.map((e) => e.heavy?.kind)).toEqual(['days', 'days']);
    expect(entries.map((e) => e.phone)).toEqual([phone(2), phone(1)]);
  });

  it('phone-days rows of a phone with no lead row are ignored', () => {
    const entries = buildPhoneEntries(inputs({ leads: [lead(phone(1))], phoneDays: [days(phone(9), TODAY, 9)] }));
    expect(entries.map((e) => e.phone)).toEqual([phone(1)]);
  });
});

describe('buildIpEntries', () => {
  it('is the union of lead IPs, window usage IPs and blocks, grouped by ipKey', () => {
    const entries = buildIpEntries(
      inputs({
        leads: [
          lead(phone(1), { ips: [leadIp(KEY_A, '192.0.2.1', 2, '2026-12-02T08:00:00.000Z')] }),
          lead(phone(2), { ips: [leadIp(KEY_A, '192.0.2.1', 1, '2026-12-01T08:00:00.000Z')] }),
        ],
        usageRows: [usage(KEY_B, TODAY, 1, { ip: '198.51.100.4' })], // an IP with no phone
        blocks: [block(KEY_C, '203.0.113.9')], // blocked, no usage in the window
      }),
    );
    expect(entries.map((e) => e.ipKey).sort()).toEqual([KEY_A, KEY_B, KEY_C].sort());
    const a = entries.find((e) => e.ipKey === KEY_A)!;
    expect(a.phones.map((p) => p.phone)).toEqual([phone(1), phone(2)]);
    expect(a.phones[0]).toMatchObject({ phone: phone(1), count: 2, lastAt: '2026-12-02T08:00:00.000Z', blocked: false });
    const b = entries.find((e) => e.ipKey === KEY_B)!;
    expect(b.phones).toEqual([]);
    expect(b.ips).toEqual(['198.51.100.4']);
    const c = entries.find((e) => e.ipKey === KEY_C)!;
    expect(c.blocked).toBe(true);
    expect(c.ips).toEqual(['203.0.113.9']);
    expect(c.usage).toEqual({ today: 0, yesterday: 0, windowTotal: 0, activeDays: 0 });
  });

  it("drops '' keys, ignores brief usage and usage older than the window", () => {
    const entries = buildIpEntries(
      inputs({
        leads: [lead(phone(1), { ips: [leadIp('', '192.0.2.1')] })],
        usageRows: [
          usage('', TODAY, 3, { ip: '' }),
          usage(KEY_A, TODAY, 3, { kind: 'brief' }),
          usage(KEY_B, '2026-11-25', 3),
        ],
      }),
    );
    expect(entries).toEqual([]);
  });

  it('one key with several IP texts keeps every text, newest first, without empties or repeats', () => {
    const [e] = buildIpEntries(
      inputs({
        leads: [lead(phone(1), { ips: [leadIp(KEY_A, '192.0.2.1', 1, '2026-12-01T08:00:00.000Z')] })],
        usageRows: [
          usage(KEY_A, '2026-12-01', 1, { ip: '192.0.2.1', lastAt: '2026-12-01T09:00:00.000Z' }),
          usage(KEY_A, TODAY, 1, { ip: '2001:db8::5', lastAt: '2026-12-02T09:00:00.000Z' }),
          usage(KEY_A, '2026-11-30', 1, { ip: '', lastAt: '2026-11-30T09:00:00.000Z' }),
        ],
        blocks: [block(KEY_A, '')],
      }),
    );
    expect(e.ips).toEqual(['2001:db8::5', '192.0.2.1']);
  });

  it('an IP text may be empty: the entry still exists', () => {
    const [e] = buildIpEntries(inputs({ blocks: [block(KEY_A, '')] }));
    expect(e).toMatchObject({ ipKey: KEY_A, ips: [], blocked: true });
  });

  it('IP counts come from image usage rows: a shared carrier IP is heavy, its phones are not', () => {
    const phones = [1, 2, 3, 4, 5].map(phone);
    const base = inputs({
      leads: phones.map((p) => lead(p, { ips: [leadIp(KEY_A, '198.51.100.7')] })),
      phoneDays: phones.map((p) => days(p, TODAY, 1)),
      usageRows: [usage(KEY_A, TODAY, 5)],
    });
    const [ip] = buildIpEntries(base);
    expect(ip.heavy).toEqual({ kind: 'today', count: 5 });
    expect(ip.usage).toEqual({ today: 5, yesterday: 0, windowTotal: 5, activeDays: 1 });
    expect(ip.phones).toHaveLength(5);
    expect(buildPhoneEntries(base).every((p) => p.heavy === null)).toBe(true);
  });

  it('heavy by days over the window sums the usage rows of each day', () => {
    const [e] = buildIpEntries(
      inputs({
        usageRows: [usage(KEY_A, '2026-11-27', 1), usage(KEY_A, '2026-11-29', 2), usage(KEY_A, '2026-12-01', 1)],
      }),
    );
    expect(e.usage).toEqual({ today: 0, yesterday: 1, windowTotal: 4, activeDays: 3 });
    expect(e.heavy).toEqual({ kind: 'days', count: 3 });
  });

  it('a failed usage load: no marks, usage null, the IPs still come from leads and blocks', () => {
    const entries = buildIpEntries(
      inputs({
        leads: [lead(phone(1), { ips: [leadIp(KEY_A, '192.0.2.1')] })],
        blocks: [block(KEY_B)],
        usageRows: null,
      }),
    );
    expect(entries.map((e) => e.ipKey).sort()).toEqual([KEY_A, KEY_B].sort());
    expect(entries.every((e) => e.heavy === null && e.usage === null)).toBe(true);
  });

  it('flags a linked phone that is blocked', () => {
    const [e] = buildIpEntries(
      inputs({
        leads: [
          lead(phone(1), { blocked: true, ips: [leadIp(KEY_A, '192.0.2.1')] }),
          lead(phone(2), { ips: [leadIp(KEY_A, '192.0.2.1')] }),
        ],
      }),
    );
    expect(e.phones.map((p) => [p.phone, p.blocked])).toEqual(
      expect.arrayContaining([
        [phone(1), true],
        [phone(2), false],
      ]),
    );
  });

  it('orders heavy unblocked, heavy blocked, then the rest by last activity', () => {
    const entries = buildIpEntries(
      inputs({
        usageRows: [
          usage(KEY_A, TODAY, 1, { lastAt: '2026-12-02T12:00:00.000Z' }), // normal, most recent
          usage(KEY_B, TODAY, 5, { lastAt: '2026-12-02T08:00:00.000Z' }), // heavy
          usage(KEY_C, TODAY, 5, { lastAt: '2026-12-02T09:00:00.000Z' }), // heavy, blocked
          usage(KEY_D, TODAY, 1, { lastAt: '2026-12-02T10:00:00.000Z' }), // normal
        ],
        blocks: [block(KEY_C)],
      }),
    );
    expect(entries.map((e) => e.ipKey)).toEqual([KEY_B, KEY_C, KEY_A, KEY_D]);
  });

  it('the last activity is the newest of lead rows and usage rows, compared as instants', () => {
    const [e] = buildIpEntries(
      inputs({
        leads: [lead(phone(1), { ips: [leadIp(KEY_A, '192.0.2.1', 1, '2026-12-02T08:00:00.000Z')] })],
        usageRows: [usage(KEY_A, TODAY, 1, { lastAt: '2026-12-02T08:30:00+00:00' })],
      }),
    );
    expect(e.lastAt).toBe('2026-12-02T08:30:00+00:00');
  });
});

describe('buildIpEntries: a failed try is not usage', () => {
  it('a usage row given back to 0 makes no IP card, and does not move a linked IP\'s last activity', () => {
    expect(buildIpEntries(inputs({ usageRows: [usage(KEY_A, TODAY, 0, { lastAt: '2026-12-02T01:00:00.000Z' })] }))).toEqual([]);
    const [e] = buildIpEntries(
      inputs({
        leads: [lead(phone(1), { ips: [leadIp(KEY_A, '192.0.2.1', 1, '2026-12-01T08:00:00.000Z')] })],
        usageRows: [usage(KEY_A, TODAY, 0, { lastAt: '2026-12-02T09:00:00.000Z' })],
      }),
    );
    expect(e.lastAt).toBe('2026-12-01T08:00:00.000Z');
  });

  it('lead IPs and blocked IPs still list with no usage', () => {
    const entries = buildIpEntries(inputs({ blocks: [block(KEY_C, '203.0.113.9')], usageRows: [usage(KEY_C, TODAY, 0)] }));
    expect(entries.map((e) => e.ipKey)).toEqual([KEY_C]);
  });
});
