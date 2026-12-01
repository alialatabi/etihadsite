/** The picker's list (inside the one dialog of the orders list): what each choice links to. Static markup. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/ui/dialog', () => {
  const part = (p: { children?: unknown }) => createElement('div', null, p.children as never);
  return { Dialog: part, DialogContent: part, DialogTitle: part, DialogDescription: part, DialogClose: part, DialogTrigger: part };
});

import { PickerChoices, type PickerOrder } from '@/app/admin/orders/WhatsappPicker';
import { whatsapp } from '@/content/ar/whatsapp';
import { whatsappUrl } from '@/lib/parse/phone';
import type { WhatsappMessage } from '@/lib/types';

const order: PickerOrder = { phone: '9647701234567', name: 'علي', orderNo: 'EP-261201-ABCD', totalIqd: 25000 };
const render = (messages: WhatsappMessage[], o: PickerOrder = order) =>
  renderToStaticMarkup(createElement(PickerChoices, { messages, order: o, onChoose: () => undefined }));

const hrefs = (out: string) => [...out.matchAll(/href="([^"]*)"/g)].map((m) => (m[1] ?? '').replace(/&amp;/g, '&'));

describe('PickerChoices', () => {
  it('the filled text is line-clamped: `block` would cancel line-clamp (display: -webkit-box) in the built CSS', () => {
    const out = render([{ name: 'ترحيب', text: 'هلا' }]);
    const span = /<span class="([^"]*line-clamp-3[^"]*)"/.exec(out)?.[1] ?? '';
    expect(span).toContain('line-clamp-3');
    expect(span.split(/\s+/)).not.toContain('block');
    expect(span.split(/\s+/)).not.toContain('inline');
  });

  it('a link or a long word in a name or text breaks instead of widening the dialog', () => {
    const out = render([{ name: 'ترحيب', text: 'https://maps.app.goo.gl/AbCdEfGhIjKlMnOp' }]);
    expect(out.match(/\[overflow-wrap:anywhere\]/g)).toHaveLength(2);
    expect(/^<div class="([^"]*)"/.exec(out)?.[1] ?? '').toContain('min-h-0');
    expect(/^<div class="([^"]*)"/.exec(out)?.[1] ?? '').toContain('min-w-0');
  });

  it('only the message list scrolls: the plain-chat link comes after it and does not shrink', () => {
    const out = render([{ name: 'a', text: 'b' }]);
    const list = /<ul class="([^"]*)"/.exec(out)?.[1] ?? '';
    expect(list).toContain('overflow-y-auto');
    expect(list).toContain('min-h-0');
    const bare = out.lastIndexOf('<a ');
    expect(bare).toBeGreaterThan(out.indexOf('</ul>'));
    expect(/class="([^"]*)"/.exec(out.slice(bare))?.[1] ?? '').toContain('shrink-0');
  });

  it('each message links to the customer chat with its text filled, in a new tab', () => {
    const out = render([
      { name: 'ترحيب', text: 'هلا {الاسم}، طلبك {رقم الطلب}' },
      { name: 'مجموع', text: 'المجموع {المجموع}' },
    ]);
    expect(out).toContain(whatsappUrl(order.phone, 'هلا علي، طلبك EP-261201-ABCD').replace(/&/g, '&amp;'));
    expect(out).toContain(whatsappUrl(order.phone, 'المجموع 25,000 د.ع'));
    expect(out).toContain('ترحيب');
    expect(out).toContain('مجموع');
    expect(out).toContain('هلا علي، طلبك EP-261201-ABCD');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('always offers a chat without a message, to the bare chat URL', () => {
    const out = render([{ name: 'a', text: 'b' }]);
    expect(out).toContain(whatsapp.dialog.noMessage);
    expect(hrefs(out)).toContain(whatsappUrl(order.phone));
  });

  it('no saved messages: says so and links to the settings section', () => {
    const out = render([]);
    expect(out).toContain(whatsapp.dialog.empty);
    expect(out).toContain(whatsapp.dialog.toSettings);
    expect(hrefs(out)).toContain('/admin/settings#whatsapp-messages');
    expect(hrefs(out)).toContain(whatsappUrl(order.phone));
  });

  it('with messages the settings link is not shown', () => {
    const out = render([{ name: 'a', text: 'b' }]);
    expect(out).not.toContain(whatsapp.dialog.toSettings);
  });

  it('customer data holding a token or `$&` is inserted literally', () => {
    const evil: PickerOrder = { ...order, name: '{رقم الطلب} $& $1' };
    const out = render([{ name: 'x', text: 'هلا {الاسم} | {رقم الطلب}' }], evil);
    const link = hrefs(out).find((h) => h.includes('text='));
    expect(decodeURIComponent((link ?? '').split('text=')[1] ?? '')).toBe('هلا {رقم الطلب} $& $1 | EP-261201-ABCD');
  });

  it('a legacy order (no name, no total) reads well', () => {
    const legacy: PickerOrder = { phone: order.phone, orderNo: 'EP-1', totalIqd: null };
    const out = render([{ name: 'x', text: 'هلا {الاسم}، المجموع {المجموع}' }], legacy);
    const link = hrefs(out).find((h) => h.includes('text='));
    const text = decodeURIComponent((link ?? '').split('text=')[1] ?? '');
    expect(text).toBe('هلا، المجموع يُحدد عند التأكيد');
    expect(out).not.toMatch(/\bnull\b|undefined|NaN/);
  });

  it('long text is clamped in the list and newlines are kept in the link', () => {
    const out = render([{ name: 'x', text: 'سطر 1\nسطر 2' }]);
    expect(out).toContain('line-clamp-3');
    expect(hrefs(out).some((h) => h.includes('%0A'))).toBe(true);
  });

  describe('a target without an order (a lead or a customer with no known order)', () => {
    const lead: PickerOrder = { phone: order.phone };
    const text = (out: string) => {
      const link = hrefs(out).find((h) => h.includes('text='));
      return decodeURIComponent((link ?? '').split('text=')[1] ?? '');
    };

    it('no order number or total: the tokens go with the space before them, a short note explains it', () => {
      const out = render([{ name: 'x', text: 'هلا {الاسم}، طلبك {رقم الطلب} مجموعه {المجموع}' }], lead);
      expect(text(out)).toBe('هلا، طلبك مجموعه');
      expect(out).toContain(whatsapp.dialog.cannotFill);
      expect(out).not.toMatch(/null|undefined|NaN/);
    });

    it('a message without order tokens has no note', () => {
      const out = render([{ name: 'x', text: 'هلا {الاسم}' }], lead);
      expect(out).not.toContain(whatsapp.dialog.cannotFill);
    });

    it('a known order number with an unknown total: the note says the total is unknown, never that there is no order', () => {
      const known: PickerOrder = { phone: order.phone, orderNo: 'EP-261201-9999', totalIqd: undefined };
      const out = render([{ name: 'x', text: 'طلبك {رقم الطلب} جاهز والمجموع {المجموع}.' }], known);
      expect(text(out)).toBe('طلبك EP-261201-9999 جاهز والمجموع.');
      expect(out).toContain(whatsapp.dialog.cannotFillTotal);
      expect(out).not.toContain(whatsapp.dialog.cannotFill);
      expect(render([{ name: 'x', text: 'طلبك {رقم الطلب}' }], known)).not.toContain(whatsapp.dialog.cannotFillTotal);
    });

    it('an order target never shows the note, even for a legacy total', () => {
      const legacy: PickerOrder = { phone: order.phone, orderNo: 'EP-1', totalIqd: null };
      const out = render([{ name: 'x', text: '{رقم الطلب} {المجموع}' }], legacy);
      expect(out).not.toContain(whatsapp.dialog.cannotFill);
      expect(text(out)).toBe('EP-1 يُحدد عند التأكيد');
    });

    it('the plain chat link still works with no order', () => {
      expect(hrefs(render([], lead))).toContain(whatsappUrl(order.phone));
    });
  });
});
