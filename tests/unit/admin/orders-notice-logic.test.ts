import { describe, expect, it } from 'vitest';
import {
  NOTICE_STORE_TTL_MS,
  parseStored,
  serializeStored,
  settleNotices,
  type PendingNotice,
} from '@/app/admin/orders/notice-logic';

const p = (orderId: string, kind: PendingNotice['kind'] = 'status'): [string, PendingNotice] => [orderId, { kind, no: `EP-${orderId}` }];

describe('settleNotices', () => {
  it('an order that is still on the refreshed page is not announced (the card says it itself)', () => {
    const r = settleNotices(new Map([p('a')]), ['a', 'b']);
    expect(r.gone).toEqual([]);
  });

  it('an order that left the page is announced once, with its kind and number', () => {
    const r = settleNotices(new Map([p('a'), p('b', 'telegram')]), ['b2', 'c']);
    expect(r.gone).toEqual([
      { orderId: 'a', kind: 'status', no: 'EP-a' },
      { orderId: 'b', kind: 'telegram', no: 'EP-b' },
    ]);
  });

  it('focus is taken only when it was inside a card that left and nothing else holds it now', () => {
    const gone = new Map([p('a')]);
    expect(settleNotices(gone, [], { focusedOrderId: 'a', focusLost: true }).focus).toBe(true);
    expect(settleNotices(gone, [], { focusedOrderId: 'a', focusLost: false }).focus).toBe(false);
    expect(settleNotices(gone, [], { focusedOrderId: 'z', focusLost: true }).focus).toBe(false);
    expect(settleNotices(gone, [], { focusedOrderId: null, focusLost: true }).focus).toBe(false);
    // the card stayed: nothing to announce, nothing to focus
    expect(settleNotices(gone, ['a'], { focusedOrderId: 'a', focusLost: true }).focus).toBe(false);
  });

  it('nothing pending: nothing happens', () => {
    expect(settleNotices(new Map(), ['a'])).toEqual({ gone: [], focus: false });
  });
});

describe('the short-lived store that carries a note across a redirect', () => {
  const now = 1_000_000;
  const item = { orderId: 'a', kind: 'status', no: 'EP-1', focused: true } as const;

  it('round trips a fresh entry', () => {
    expect(parseStored(serializeStored([item], now), now + 5_000)).toEqual([item]);
  });

  it('an old entry is dropped (a save from long ago must not announce itself on a later visit)', () => {
    expect(parseStored(serializeStored([item], now), now + NOTICE_STORE_TTL_MS + 1)).toEqual([]);
  });

  it('junk is dropped: not JSON, wrong shape, unknown kind, empty or huge strings', () => {
    expect(parseStored(null, now)).toEqual([]);
    expect(parseStored('{oops', now)).toEqual([]);
    expect(parseStored('[]', now)).toEqual([]);
    expect(parseStored(JSON.stringify({ at: 'x', items: [item] }), now)).toEqual([]);
    expect(parseStored(JSON.stringify({ at: now, items: 'nope' }), now)).toEqual([]);
    const bad = [{ ...item, kind: 'x' }, { ...item, orderId: '' }, { ...item, no: 'n'.repeat(61) }, 5, null, { ...item, focused: 'yes' }];
    expect(parseStored(JSON.stringify({ at: now, items: bad }), now)).toEqual([{ ...item, focused: false }]);
  });
});
