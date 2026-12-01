'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Panel, btn, field } from '@/components/admin/kit';
import { fillLtr } from '@/components/fill-ltr';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { fill } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import { MAX_WHATSAPP_MESSAGES, WHATSAPP_NAME_MAX, WHATSAPP_TEXT_MAX } from '@/lib/storage/settings-limits';
import type { WhatsappMessage } from '@/lib/types';
import { cn } from '@/lib/utils';

/** One editable row. `key` is stable (never the index), so removing a row keeps the others' typing and focus. */
interface Row {
  key: number;
  name: string;
  text: string;
}

/** What to do with focus once the next render is on screen. */
type Pending = { kind: 'name'; key: number } | { kind: 'add' } | { kind: 'caret'; key: number; pos: number };

const TOKENS = [whatsapp.tokens.name, whatsapp.tokens.orderNo, whatsapp.tokens.total] as const;

/**
 * The «رسائل الواتساب» section of the settings form. The rows are controlled state; the form carries them in ONE
 * hidden field, `whatsappMessages`, a JSON `[{ name, text }]` that parseSettingsForm reads. Validation that the
 * browser can do (required, lengths, blank and duplicate names) is done with the native constraint API, so a
 * mistake is shown before the request and a server error never resets the other fields.
 */
export function WhatsappMessagesPanel({ initial }: { initial: WhatsappMessage[] }) {
  const [rows, setRows] = useState<Row[]>(() => initial.map((m, i) => ({ key: i, name: m.name, text: m.text })));
  const nextKey = useRef(initial.length);
  const nameEls = useRef(new Map<number, HTMLInputElement>());
  const textEls = useRef(new Map<number, HTMLTextAreaElement>());
  const addEl = useRef<HTMLButtonElement | null>(null);
  const pending = useRef<Pending | null>(null);

  const patch = (key: number, p: Partial<Pick<Row, 'name' | 'text'>>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const add = () => {
    const key = nextKey.current++;
    pending.current = { kind: 'name', key };
    setRows((all) => (all.length >= MAX_WHATSAPP_MESSAGES ? all : [...all, { key, name: '', text: '' }]));
  };

  const remove = (key: number) => {
    pending.current = { kind: 'add' };
    setRows((all) => all.filter((r) => r.key !== key));
  };

  /** Puts a token at the caret of the row's textarea (replacing a selection) and puts the caret after it. */
  const insert = (key: number, token: string) => {
    const el = textEls.current.get(key);
    if (!el) return;
    const value = el.value;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? start;
    const next = value.slice(0, start) + token + value.slice(end);
    // A programmatic insert is not stopped by maxLength: refuse it here, and keep the caret where it was.
    if (next.length > WHATSAPP_TEXT_MAX) {
      el.focus();
      return;
    }
    pending.current = { kind: 'caret', key, pos: start + token.length };
    patch(key, { text: next });
  };

  // After every render: the native validity messages (blank, duplicate name), then the focus move that
  // the click which caused this render asked for.
  useLayoutEffect(() => {
    const seen = new Set<string>();
    for (const row of rows) {
      const name = row.name.trim();
      const duplicate = name !== '' && seen.has(name);
      seen.add(name);
      nameEls.current.get(row.key)?.setCustomValidity(name === '' ? whatsapp.errors.blank : duplicate ? whatsapp.errors.duplicate : '');
      textEls.current.get(row.key)?.setCustomValidity(row.text.trim() === '' ? whatsapp.errors.blank : '');
    }
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    if (p.kind === 'add') addEl.current?.focus();
    else if (p.kind === 'name') nameEls.current.get(p.key)?.focus();
    else {
      const el = textEls.current.get(p.key);
      el?.focus();
      el?.setSelectionRange(p.pos, p.pos);
    }
  });

  return (
    <div id="whatsapp-messages" className="scroll-mt-32">
      <Panel title={whatsapp.title} description={whatsapp.hint} bodyClassName="flex flex-col gap-4">
        <input type="hidden" name="whatsappMessages" value={JSON.stringify(rows.map(({ name, text }) => ({ name, text })))} />
        {rows.length === 0 ? <p className={field.hint}>{whatsapp.empty}</p> : null}
        {rows.map((row, i) => (
          <div key={row.key} className="flex flex-col gap-3 rounded-xl bg-ground p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[16px] font-bold leading-normal text-ink">{fillLtr(whatsapp.messageN, { n: i + 1 })}</h3>
              <Button
                type="button"
                variant="outline"
                className={btn.outline}
                aria-label={`${whatsapp.remove}: ${fill(whatsapp.messageN, { n: i + 1 })}`}
                onClick={() => remove(row.key)}
              >
                {whatsapp.remove}
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`wa-name-${row.key}`} className={field.label}>{whatsapp.name}</Label>
              <Input
                id={`wa-name-${row.key}`}
                ref={(el) => {
                  if (el) nameEls.current.set(row.key, el);
                  else nameEls.current.delete(row.key);
                }}
                className={cn(field.input, 'bg-white')}
                value={row.name}
                maxLength={WHATSAPP_NAME_MAX}
                required
                onChange={(e) => patch(row.key, { name: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`wa-text-${row.key}`} className={field.label}>{whatsapp.text}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <span className={field.hint}>{whatsapp.insert}</span>
                {TOKENS.map((token) => (
                  <Button key={token} type="button" variant="outline" className={btn.outline} onClick={() => insert(row.key, token)}>
                    {token}
                  </Button>
                ))}
              </div>
              <Textarea
                id={`wa-text-${row.key}`}
                ref={(el) => {
                  if (el) textEls.current.set(row.key, el);
                  else textEls.current.delete(row.key);
                }}
                className={cn(field.textarea, 'min-h-28 bg-white')}
                rows={4}
                value={row.text}
                maxLength={WHATSAPP_TEXT_MAX}
                required
                onChange={(e) => patch(row.key, { text: e.target.value })}
              />
            </div>
          </div>
        ))}
        {rows.length < MAX_WHATSAPP_MESSAGES ? (
          <div>
            <Button ref={addEl} type="button" variant="outline" className={btn.outline} onClick={add}>
              <Plus aria-hidden className="size-5" />
              {whatsapp.add}
            </Button>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
