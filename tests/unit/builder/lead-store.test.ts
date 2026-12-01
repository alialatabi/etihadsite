/** The phone-gate lead store: the stored phone, validated, SSR-safe and best effort. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEAD_KEY, leadFromStorageEvent, loadLead, saveLead } from '@/components/builder/lead-store';

function fakeStorage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('lead store', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the versioned key', () => {
    expect(LEAD_KEY).toBe('ub:lead:v1');
  });

  it('is SSR-safe: with no window, load answers null and save does not throw', () => {
    expect(typeof window).toBe('undefined');
    expect(loadLead()).toBeNull();
    expect(saveLead('07701234567')).toBe('9647701234567');
  });

  it('saves the normalised phone with a version and a timestamp, and loads it back', () => {
    const local = fakeStorage();
    vi.stubGlobal('window', { localStorage: local });
    expect(saveLead('0770 123 4567', 1234)).toBe('9647701234567');
    expect(JSON.parse(local.data.get(LEAD_KEY)!)).toEqual({ v: 1, phone: '9647701234567', savedAt: 1234 });
    expect(loadLead()).toBe('9647701234567');
  });

  it('accepts the other spellings of a number', () => {
    vi.stubGlobal('window', { localStorage: fakeStorage() });
    expect(saveLead('+964 770 123 4567')).toBe('9647701234567');
    expect(saveLead('٠٧٧٠١٢٣٤٥٦٧')).toBe('9647701234567');
  });

  it('refuses an invalid phone and stores nothing', () => {
    const local = fakeStorage();
    vi.stubGlobal('window', { localStorage: local });
    expect(saveLead('12345')).toBeNull();
    expect(saveLead('')).toBeNull();
    expect(local.data.size).toBe(0);
  });

  it('ignores and removes a stored value that is not valid', () => {
    for (const bad of ['not json', '{"v":2,"phone":"9647701234567"}', '{"v":1,"phone":"07701234567"}', '{"v":1,"phone":123}', '{"v":1}', 'null', '[]']) {
      const local = fakeStorage({ [LEAD_KEY]: bad });
      vi.stubGlobal('window', { localStorage: local });
      expect(loadLead()).toBeNull();
      expect(local.data.has(LEAD_KEY)).toBe(false);
    }
  });

  it('answers null for no stored lead', () => {
    vi.stubGlobal('window', { localStorage: fakeStorage() });
    expect(loadLead()).toBeNull();
  });

  it('never throws when storage is blocked', () => {
    vi.stubGlobal('window', {
      get localStorage(): never {
        throw new Error('blocked');
      },
    });
    expect(loadLead()).toBeNull();
    expect(saveLead('07701234567')).toBe('9647701234567');
  });

  it('never throws when the write fails (storage full)', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => null,
        removeItem: () => {},
        setItem: () => {
          throw new Error('quota');
        },
      },
    });
    expect(saveLead('07701234567')).toBe('9647701234567');
  });
});

describe('a phone given in another tab', () => {
  afterEach(() => vi.unstubAllGlobals());
  const good = JSON.stringify({ v: 1, phone: '9647701234567', savedAt: 1 });

  it('is read again on a storage event for the lead key, or a whole-storage clear event', () => {
    vi.stubGlobal('window', { localStorage: fakeStorage({ [LEAD_KEY]: good }) });
    expect(leadFromStorageEvent({ key: LEAD_KEY })).toBe('9647701234567');
    expect(leadFromStorageEvent({ key: null })).toBe('9647701234567');
  });

  it('ignores another key, and a removed or junk lead (the gate is never re-opened by it)', () => {
    vi.stubGlobal('window', { localStorage: fakeStorage({ [LEAD_KEY]: good }) });
    expect(leadFromStorageEvent({ key: 'ub:other' })).toBeNull();
    vi.stubGlobal('window', { localStorage: fakeStorage() });
    expect(leadFromStorageEvent({ key: LEAD_KEY })).toBeNull();
    vi.stubGlobal('window', { localStorage: fakeStorage({ [LEAD_KEY]: '{"v":1,"phone":"123"}' }) });
    expect(leadFromStorageEvent({ key: LEAD_KEY })).toBeNull();
  });
});
