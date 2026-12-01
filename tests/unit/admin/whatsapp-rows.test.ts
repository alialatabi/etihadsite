/** What counts as an edit in the messages panel (a stale tab must not overwrite the stored list) and row keys. */
import { describe, expect, it } from 'vitest';
import { nextRowKey, snapshot, toRows } from '@/app/admin/settings/whatsapp-rows';

describe('snapshot', () => {
  it('ignores what the server normalises: trimming, CRLF, key order', () => {
    const stored = [{ name: 'جاهز', text: 'سطر\nثاني' }];
    const typed = [{ name: ' جاهز ', text: ' سطر\r\nثاني \n' }];
    expect(snapshot(typed)).toBe(snapshot(stored));
    // a jsonb store may hand the keys back in another order
    expect(snapshot([{ text: 'سطر\nثاني', name: 'جاهز' }])).toBe(snapshot(stored));
  });

  it('sees a real edit, an added row, a removed row and a reorder', () => {
    const a = [{ name: 'a', text: '1' }, { name: 'b', text: '2' }];
    expect(snapshot([{ name: 'a', text: '1' }, { name: 'b', text: '3' }])).not.toBe(snapshot(a));
    expect(snapshot([...a, { name: 'c', text: '' }])).not.toBe(snapshot(a));
    expect(snapshot(a.slice(1))).not.toBe(snapshot(a));
    expect(snapshot([...a].reverse())).not.toBe(snapshot(a));
    expect(snapshot([])).toBe('[]');
  });

  it('an untouched panel (rows from the stored list) is clean, and stale rows differ from a fresher stored list', () => {
    const stored = [{ name: 'a', text: '1' }];
    expect(snapshot(toRows(stored))).toBe(snapshot(stored));
    expect(snapshot([])).not.toBe(snapshot(stored));
  });
});

describe('nextRowKey', () => {
  it('is 0 for no rows and never collides with a key on screen, also after rows were replaced or removed', () => {
    expect(nextRowKey([])).toBe(0);
    expect(nextRowKey(toRows([{ name: 'a', text: 'b' }, { name: 'c', text: 'd' }]))).toBe(2);
    expect(nextRowKey([{ key: 0 }, { key: 5 }])).toBe(6);
    expect(nextRowKey([{ key: 3 }])).toBe(4);
  });
});
