/** Settings section «رسائل الواتساب»: what the server-rendered markup shows. No JSX (the glob is *.test.ts). */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WhatsappMessagesPanel } from '@/app/admin/settings/WhatsappMessagesPanel';
import { whatsapp } from '@/content/ar/whatsapp';
import type { WhatsappMessage } from '@/lib/types';

const render = (initial: WhatsappMessage[]) => renderToStaticMarkup(createElement(WhatsappMessagesPanel, { initial }));
const messages = (n: number): WhatsappMessage[] => Array.from({ length: n }, (_, i) => ({ name: `اسم ${i}`, text: `نص ${i}` }));

/** The value of the hidden field, un-escaped. */
function hiddenJson(html: string): unknown {
  const m = /<input type="hidden" name="whatsappMessages" value="([^"]*)"/.exec(html);
  if (!m) throw new Error('no hidden whatsappMessages field');
  return JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
}

describe('WhatsappMessagesPanel markup', () => {
  it('has the anchor the picker dialog links to, the title and the hint', () => {
    const html = render([]);
    expect(html).toContain('id="whatsapp-messages"');
    expect(html).toContain(whatsapp.title);
    expect(html).toContain(whatsapp.hint);
  });

  it('with no messages: the empty text, an add button, and an empty list in the hidden field', () => {
    const html = render([]);
    expect(html).toContain(whatsapp.empty);
    expect(html).toContain(whatsapp.add);
    expect(hiddenJson(html)).toEqual([]);
    expect(html).not.toContain(whatsapp.remove);
  });

  it('one row per stored message with its name, text and the three insert buttons', () => {
    const stored = [
      { name: 'جاهز', text: 'هلا {الاسم}\nطلبك "جاهز" & <b>' },
      { name: 'تأخير', text: 'نعتذر' },
    ];
    const html = render(stored);
    expect(hiddenJson(html)).toEqual(stored);
    expect(html.split(`>${whatsapp.remove}<`)).toHaveLength(3);
    for (const token of Object.values(whatsapp.tokens)) expect(html.split(`>${token}<`)).toHaveLength(3);
    expect(html).toContain('value="جاهز"');
    expect(html).toContain('maxLength="60"');
    expect(html).toContain('maxLength="1000"');
    expect(html).toContain('required=""');
    expect(html).not.toContain(whatsapp.empty);
  });

  it('every field has its label', () => {
    const html = render(messages(2));
    expect(html).toContain('for="wa-name-0"');
    expect(html).toContain('for="wa-text-0"');
    expect(html).toContain('id="wa-name-1"');
    expect(html).toContain('id="wa-text-1"');
  });

  it('the add button is gone at 30 messages and present at 29', () => {
    expect(render(messages(29))).toContain(whatsapp.add);
    expect(render(messages(30))).not.toContain(whatsapp.add);
  });

  it('the message numbers are Western digits wrapped as left-to-right text', () => {
    const html = render(messages(1));
    expect(html).toMatch(/<bdi dir="ltr"[^>]*>1<\/bdi>/);
  });
});
