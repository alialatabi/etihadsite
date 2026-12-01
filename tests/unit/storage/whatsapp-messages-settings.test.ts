import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/defaults';
import { LocalStorage } from '@/lib/storage/local';
import { parseStoredSettings, shopSettingsSchema } from '@/lib/storage/settings-schema';
import type { ShopSettings } from '@/lib/types';

const tmp = () => mkdtempSync(path.join(tmpdir(), 'ep-wa-'));
const MESSAGES = [
  { name: 'جاهز', text: 'هلا {الاسم}\nطلبك {رقم الطلب} جاهز، المجموع {المجموع}' },
  { name: 'تأخير', text: 'نعتذر عن التأخير' },
];
const withMessages = (m: unknown) => ({ ...structuredClone(DEFAULT_SETTINGS), whatsappMessages: m });
const ok = (m: unknown) => shopSettingsSchema.safeParse(withMessages(m)).success;

describe('whatsappMessages in the settings schema', () => {
  it('is optional and not in DEFAULT_SETTINGS', () => {
    expect('whatsappMessages' in DEFAULT_SETTINGS).toBe(false);
    const r = shopSettingsSchema.safeParse(DEFAULT_SETTINGS);
    expect(r.success && 'whatsappMessages' in r.data).toBe(false);
  });

  it('accepts a list, an empty list, and exactly 30 messages', () => {
    expect(ok(MESSAGES)).toBe(true);
    expect(ok([])).toBe(true);
    expect(ok(Array.from({ length: 30 }, (_, i) => ({ name: `م${i}`, text: 'نص' })))).toBe(true);
  });

  it('rejects 31 messages, blank or too long names and texts, duplicate names, wrong shapes', () => {
    expect(ok(Array.from({ length: 31 }, (_, i) => ({ name: `م${i}`, text: 'نص' })))).toBe(false);
    expect(ok([{ name: '', text: 'نص' }])).toBe(false);
    expect(ok([{ name: '   ', text: 'نص' }])).toBe(false);
    expect(ok([{ name: 'اسم', text: '' }])).toBe(false);
    expect(ok([{ name: 'ا'.repeat(60), text: 'نص' }])).toBe(true);
    expect(ok([{ name: 'ا'.repeat(61), text: 'نص' }])).toBe(false);
    expect(ok([{ name: 'اسم', text: 'ن'.repeat(1000) }])).toBe(true);
    expect(ok([{ name: 'اسم', text: 'ن'.repeat(1001) }])).toBe(false);
    expect(ok([{ name: 'أ', text: '1' }, { name: 'أ', text: '2' }])).toBe(false);
    expect(ok([{ name: 'أ', text: '1' }, { name: ' أ ', text: '2' }])).toBe(false);
    expect(ok([{ name: 'a' }])).toBe(false);
    expect(ok([{ name: 1, text: 'x' }])).toBe(false);
    expect(ok('نص')).toBe(false);
    expect(ok({ name: 'a', text: 'b' })).toBe(false);
  });

  it('a stored value that is read back keeps its messages; one without the key stays without it', () => {
    const r = parseStoredSettings({ whatsappMessages: MESSAGES });
    expect(r.ok && r.settings.whatsappMessages).toEqual(MESSAGES);
    const old = parseStoredSettings({ shopName: 'Softy' });
    expect(old.ok && 'whatsappMessages' in old.settings).toBe(false);
  });

  it('a stored value with duplicate names fails validation (the caller falls back), it is not half-read', () => {
    const r = parseStoredSettings({ whatsappMessages: [{ name: 'أ', text: '1' }, { name: 'أ', text: '2' }] });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.issuePaths).toContain('whatsappMessages');
  });
});

describe('whatsappMessages through the local storage adapter', () => {
  it('round-trips through settings.json, newlines and tokens intact', async () => {
    const dir = tmp();
    const s = new LocalStorage(dir);
    const saved: ShopSettings = { ...structuredClone(DEFAULT_SETTINGS), whatsappMessages: MESSAGES };
    await s.saveSettings(saved);
    expect(JSON.parse(readFileSync(path.join(dir, 'settings.json'), 'utf8')).whatsappMessages).toEqual(MESSAGES);
    expect((await s.getSettings()).whatsappMessages).toEqual(MESSAGES);
  });

  it('an empty list round-trips as an empty list', async () => {
    const s = new LocalStorage(tmp());
    await s.saveSettings({ ...structuredClone(DEFAULT_SETTINGS), whatsappMessages: [] });
    expect((await s.getSettings()).whatsappMessages).toEqual([]);
  });

  it('a settings.json written before the feature reads back without the key', async () => {
    const dir = tmp();
    writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ whatsapp: '9647701234567' }));
    const read = await new LocalStorage(dir).getSettings();
    expect(read.whatsapp).toBe('9647701234567');
    expect('whatsappMessages' in read).toBe(false);
  });

  it('a hand-edited settings.json with duplicate names falls back to the defaults and logs', async () => {
    const dir = tmp();
    writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ whatsappMessages: [{ name: 'أ', text: '1' }, { name: 'أ', text: '2' }] }));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await new LocalStorage(dir).getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
