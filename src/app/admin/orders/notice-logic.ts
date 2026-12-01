/**
 * Pure part of the orders list's «this order left the list» notice (see OrdersNotice.tsx). A save or a
 * Telegram send registers the order as pending; once the refreshed page arrives, a pending order that is no
 * longer on it has left the list (the filter no longer matches, or it moved to another page) and is announced,
 * and a pending order that is still on it is dropped (its own card already said «saved»).
 */

export type NoticeKind = 'status' | 'telegram';

export interface PendingNotice {
  kind: NoticeKind;
  /** The order number as the owner reads it. */
  no: string;
}

export interface GoneNotice extends PendingNotice {
  orderId: string;
}

/**
 * `visibleIds` = the orders of the page that just rendered. `focus` says whether the note should take focus:
 * focus was inside a card that left (`focusedOrderId`, the last card that held it) and is now nowhere
 * (`focusLost`: the document has no focused element, the card that held it is gone).
 */
export function settleNotices(
  pending: ReadonlyMap<string, PendingNotice>,
  visibleIds: readonly string[],
  at: { focusedOrderId: string | null; focusLost: boolean } = { focusedOrderId: null, focusLost: false },
): { gone: GoneNotice[]; focus: boolean } {
  const visible = new Set(visibleIds);
  const gone: GoneNotice[] = [];
  for (const [orderId, n] of pending) if (!visible.has(orderId)) gone.push({ orderId, ...n });
  const focus = at.focusLost && at.focusedOrderId !== null && gone.some((g) => g.orderId === at.focusedOrderId);
  return { gone, focus };
}

/**
 * A page that redirects after the refresh (the saved card was the last one of the last page) is a new page: the
 * provider is mounted again and forgets what it was told. So `remember` also keeps the pending orders in
 * sessionStorage for a few seconds, and the new provider reads them. Plain strings, validated on the way back.
 */
export const NOTICE_STORE_KEY = 'ub:orders-notice:v1';
export const NOTICE_STORE_TTL_MS = 20_000;

export interface StoredNotice extends GoneNotice {
  /** Focus was inside this order's card when the action finished. */
  focused: boolean;
}

export function serializeStored(items: readonly StoredNotice[], now: number): string {
  return JSON.stringify({ at: now, items });
}

/** The stored notices that are still fresh and well-formed; anything else (junk, old, wrong shape) is dropped. */
export function parseStored(raw: string | null, now: number): StoredNotice[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (typeof data !== 'object' || data === null) return [];
  const { at, items } = data as { at?: unknown; items?: unknown };
  if (typeof at !== 'number' || !Number.isFinite(at) || now - at > NOTICE_STORE_TTL_MS || now < at - NOTICE_STORE_TTL_MS) return [];
  if (!Array.isArray(items)) return [];
  const out: StoredNotice[] = [];
  for (const it of items.slice(0, 20)) {
    if (typeof it !== 'object' || it === null) continue;
    const { orderId, kind, no, focused } = it as Record<string, unknown>;
    if (typeof orderId !== 'string' || orderId.length === 0 || orderId.length > 100) continue;
    if (kind !== 'status' && kind !== 'telegram') continue;
    if (typeof no !== 'string' || no.length === 0 || no.length > 60) continue;
    out.push({ orderId, kind, no, focused: focused === true });
  }
  return out;
}
