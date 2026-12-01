/**
 * Shared by the page tests that check what each admin screen hands the WhatsApp picker. Not a *.test.ts file, so
 * vitest does not run it. Use it as
 * `vi.mock('@/app/admin/orders/WhatsappPicker', async () => (await import('./whatsapp-spy')).pickerMock())`:
 * the mocked provider and button need no dialog, and every prop they receive is recorded in `spy`.
 */
import { createElement, type ReactNode } from 'react';
import type { PickerOrder } from '@/app/admin/orders/WhatsappPicker';
import type { WhatsappMessage } from '@/lib/types';

export interface SpiedButton {
  order: PickerOrder;
  label?: string;
  className?: string;
}

export const spy = {
  buttons: [] as SpiedButton[],
  providers: [] as (readonly WhatsappMessage[])[],
  reset() {
    this.buttons.length = 0;
    this.providers.length = 0;
  },
};

export function pickerMock() {
  return {
    WhatsappPickerProvider: (p: { messages: readonly WhatsappMessage[]; children?: ReactNode }) => {
      spy.providers.push(p.messages);
      return createElement('div', { 'data-wa-provider': '' }, p.children);
    },
    WhatsappButton: (p: SpiedButton) => {
      spy.buttons.push({ order: p.order, label: p.label, className: p.className });
      return createElement('button', { type: 'button', 'data-wa': p.order.phone, 'aria-haspopup': 'dialog' }, p.label ?? 'WA');
    },
  };
}
