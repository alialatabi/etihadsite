/**
 * Admin settings form -> ShopSettings. Pure: no 'use server' and no next/* imports, so the
 * rules can be unit-tested without a request. saveSettingsAction (../actions.ts) is the only
 * caller; it does the session check, the read, the save and the redirect.
 */
import { admin } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import {
  MAX_DISCOUNT_TIERS,
  MAX_QUICK_PICKS,
  MAX_TIER_PERCENT,
  MAX_WHATSAPP_MESSAGES,
  WHATSAPP_NAME_MAX,
  WHATSAPP_TEXT_MAX,
} from '@/lib/storage/settings-limits';
import { shopSettingsSchema } from '@/lib/storage/settings-schema';
import type { ShopSettings, WhatsappMessage } from '@/lib/types';
import { mmToUm } from '@/lib/units';
import { LAYOUT_MM_FIELDS } from './fields';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const intOf = (f: FormData, k: string) => {
  const v = str(f, k);
  return v === '' ? NaN : Number(v);
};
const formMmToUm = (f: FormData, k: string) => {
  const mm = intOf(f, k);
  return Number.isFinite(mm) ? mmToUm(mm) : NaN;
};

const s = admin.settings;

/**
 * The `whatsappMessages` field: a JSON `[{ name, text }]`. Names and texts are trimmed and CRLF becomes LF
 * BEFORE any length is counted; rows blank in both fields are dropped (an untouched new row). The checks run in a
 * fixed order and the first failing one decides: shape (invalid), one blank field, too many, too long, duplicate name.
 * The same rules are in `whatsappMessagesSchema` (what is stored), which must never reject what this saves.
 */
function parseWhatsappMessages(raw: string): { ok: true; messages: WhatsappMessage[] } | { ok: false; error: string } {
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return { ok: false, error: s.invalid };
  }
  if (!Array.isArray(list)) return { ok: false, error: s.invalid };
  const rows: WhatsappMessage[] = [];
  for (const entry of list as unknown[]) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return { ok: false, error: s.invalid };
    const { name, text } = entry as Record<string, unknown>;
    if (typeof name !== 'string' || typeof text !== 'string') return { ok: false, error: s.invalid };
    rows.push({ name: name.trim(), text: text.replace(/\r\n/g, '\n').trim() });
  }
  const messages = rows.filter((r) => r.name !== '' || r.text !== '');
  const errors = whatsapp.errors;
  if (messages.some((m) => m.name === '' || m.text === '')) return { ok: false, error: errors.blank };
  if (messages.length > MAX_WHATSAPP_MESSAGES) return { ok: false, error: errors.tooMany };
  if (messages.some((m) => m.name.length > WHATSAPP_NAME_MAX || m.text.length > WHATSAPP_TEXT_MAX)) {
    return { ok: false, error: errors.tooLong };
  }
  if (new Set(messages.map((m) => m.name)).size !== messages.length) return { ok: false, error: errors.duplicate };
  return { ok: true, messages };
}

export type SettingsFormResult = { ok: true; settings: ShopSettings } | { ok: false; error: string };

/**
 * Builds the settings to save from the submitted form. Everything the form does not carry
 * (quality, maxUploadBytes, layout.minSideUm, ...) is kept from `current`. The business checks
 * run in a fixed order and the first failing one decides the message; the zod schema runs last.
 */
export function parseSettingsForm(formData: FormData, current: ShopSettings): SettingsFormResult {
  let tiersRaw: unknown;
  try {
    tiersRaw = JSON.parse(str(formData, 'tiers') || '[]');
  } catch {
    tiersRaw = null;
  }
  if (!Array.isArray(tiersRaw)) return { ok: false, error: s.invalid };
  const tiers = tiersRaw.map((r: Record<string, unknown>) => ({
    minSheets: r?.minSheets === '' ? NaN : Number(r?.minSheets),
    percent: r?.percent === '' ? NaN : Number(r?.percent),
  }));
  const quickPicks = str(formData, 'quickPicks')
    .split(/[,،\s]+/)
    .filter(Boolean)
    .map(Number);

  const pricing: ShopSettings['pricing'] = {
    materials: {
      paper: { enabled: formData.get('paperEnabled') === 'on', pricePerSheetIqd: intOf(formData, 'paperPrice') },
      plastic: { enabled: formData.get('plasticEnabled') === 'on', pricePerSheetIqd: intOf(formData, 'plasticPrice') },
    },
    minSheets: intOf(formData, 'minSheets'),
    maxSheets: intOf(formData, 'maxSheets'),
    tiers,
    quickPicks,
  };

  const m = pricing.materials;
  if (!m.paper.enabled && !m.plastic.enabled) return { ok: false, error: s.errors.noMaterial };
  if (pricing.minSheets > pricing.maxSheets) return { ok: false, error: s.errors.minMax };
  if (tiers.length > MAX_DISCOUNT_TIERS) return { ok: false, error: s.errors.tiersMax };
  if (new Set(tiers.map((x) => x.minSheets)).size !== tiers.length) return { ok: false, error: s.errors.duplicateTier };
  if (tiers.some((x) => Number.isInteger(x.percent) && (x.percent < 0 || x.percent > MAX_TIER_PERCENT))) return { ok: false, error: s.errors.tierPercent };
  if (quickPicks.length > MAX_QUICK_PICKS || quickPicks.some((n) => !Number.isInteger(n) || n < 1)) return { ok: false, error: s.errors.quickPicks };
  if (quickPicks.some((n) => n < pricing.minSheets || n > pricing.maxSheets)) return { ok: false, error: s.errors.quickPicksRange };
  const nums = [m.paper.pricePerSheetIqd, m.plastic.pricePerSheetIqd, pricing.minSheets, pricing.maxSheets, ...tiers.flatMap((x) => [x.minSheets, x.percent])];
  if (nums.some((n) => !Number.isInteger(n))) return { ok: false, error: s.errors.number };

  // A form without the field (a tab opened before the feature existed) keeps what is stored: only an ABSENT
  // field (null) means that; an empty string is a bad value.
  const messagesRaw = formData.get('whatsappMessages');
  const messages = typeof messagesRaw === 'string' ? parseWhatsappMessages(messagesRaw) : null;
  if (messages && !messages.ok) return { ok: false, error: messages.error };

  // marginUm stays as stored: it is only the fallback of a shape without its own margin, and the
  // form writes all four per-shape margins explicitly below.
  const layout: ShopSettings['layout'] = { ...current.layout, allowRotate: formData.get('allowRotate') === 'on' };
  for (const { name, key } of LAYOUT_MM_FIELDS) layout[key] = formMmToUm(formData, name);

  const candidate: ShopSettings = {
    ...current,
    shopName: str(formData, 'shopName'),
    tagline: str(formData, 'tagline'),
    whatsapp: str(formData, 'whatsapp').replace(/\D/g, ''),
    phone: str(formData, 'phone'),
    hours: str(formData, 'hours'),
    area: str(formData, 'area'),
    telegramChatId: str(formData, 'telegramChatId'),
    pricing,
    deliveryFeeIqd: intOf(formData, 'deliveryFeeIqd'),
    pricesPublished: formData.get('pricesPublished') === 'on',
    retentionDays: intOf(formData, 'retentionDays'),
    ai: {
      enabled: formData.get('aiEnabled') === 'on',
      perIpDailyLimit: intOf(formData, 'aiPerIp'),
      siteDailyLimit: intOf(formData, 'aiSite'),
    },
    layout,
    ...(messages ? { whatsappMessages: messages.messages } : {}),
  };

  const parsed = shopSettingsSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: admin.settings.invalid };
  }
  return { ok: true, settings: parsed.data };
}
