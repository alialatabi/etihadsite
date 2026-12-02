/**
 * Fills the placeholders of one of the owner's WhatsApp messages (settings `whatsappMessages`)
 * with an order's data. Pure and isomorphic: no `server-only`, the orders list runs it in the browser.
 *
 * One pass over the text with a replacer FUNCTION: a value is inserted exactly as it is, so a
 * customer name that holds `{رقم الطلب}` or `$&` is never expanded. Anything in braces that is
 * not one of the three tokens stays as the owner typed it. The tokens come from the copy file
 * (`whatsapp.tokens`), so the buttons that insert them and this replacer cannot drift apart.
 */
import { admin, common } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import { formatIqd } from '@/lib/pricing';

export interface WhatsappMessageValues {
  /** The customer's name; missing or blank: the placeholder (and the space before it) is removed. */
  name?: string;
  /** undefined (or blank): this target has no order, the placeholder (and the space before it) is removed. */
  orderNo?: string;
  /**
   * undefined: this target has no order, the placeholder (and the space before it) is removed.
   * null (a legacy order, or prices not published) gives `admin.orders.totalUnset`.
   */
  totalIqd?: number | null;
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const T = whatsapp.tokens;
/** `( )?` keeps the single space before a token so a missing value can take it along. */
const TOKEN_RE = new RegExp(`( )?(${[T.name, T.orderNo, T.total].map(escapeRegExp).join('|')})`, 'g');

export function fillWhatsappMessage(text: string, v: WhatsappMessageValues): string {
  const name = v.name?.trim() ?? '';
  const orderNo = v.orderNo?.trim() ?? '';
  const total =
    v.totalIqd === undefined
      ? ''
      : typeof v.totalIqd === 'number' && Number.isFinite(v.totalIqd)
        ? `${formatIqd(v.totalIqd)} ${common.units.iqd}`
        : admin.orders.totalUnset;
  return text.replace(TOKEN_RE, (_all, space: string | undefined, token: string) => {
    const value = token === T.name ? name : token === T.orderNo ? orderNo : total;
    return value === '' ? '' : `${space ?? ''}${value}`;
  });
}

/**
 * True when the text holds an order number or total token that this target cannot fill (it has no order), so the
 * dialog can say why the message reads shorter than the owner typed it. The name token never counts: a missing name
 * is normal.
 */
export function hasUnfillableToken(text: string, v: Pick<WhatsappMessageValues, 'orderNo' | 'totalIqd'>): boolean {
  const noOrderNo = (v.orderNo?.trim() ?? '') === '';
  return (noOrderNo && text.includes(T.orderNo)) || (v.totalIqd === undefined && text.includes(T.total));
}
