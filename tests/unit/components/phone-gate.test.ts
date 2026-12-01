/**
 * The phone gate (dialog over the first AI result) and the capture guard of customer previews.
 * Rendered with react-dom/server (node env, no JSX in the unit-test glob): the dialog's portal renders nothing on the
 * server, so the form view is rendered on its own and the dialog's closing rules are checked through its helpers
 * and its source.
 */
import { readFileSync } from 'node:fs';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/defaults';
import { builder } from '@/content/ar';
import { Dialog } from '@/components/ui/dialog';
import { PhoneGateFormView, ignoreClose } from '@/components/builder/ai/PhoneGateDialog';
import { LEAD_DEADLINE_MS, submitPhoneGate } from '@/components/builder/ai/phone-gate-logic';
import { phoneGateOpen } from '@/components/builder/ai/ai-logic';
import { DesignStep } from '@/components/builder/steps/DesignStep';
import { AiResult } from '@/components/builder/ai/AiResult';
import { ProtectedFrame, blockDefault, frameHandlers } from '@/components/builder/protect';
import { SheetPreview } from '@/components/builder/SheetPreview';
import { MultiSheetPreview } from '@/components/builder/MultiSheetPreview';
import { computeLayout, layoutParamsFor } from '@/lib/layout';
import type { LayoutResult, StickerSpec } from '@/lib/types';

type Props = Record<string, unknown>;
const render = (C: unknown, props: Props) => renderToStaticMarkup(createElement(C as ComponentType<Props>, props));
const noop = () => {};

/** The form needs the dialog root around it (title and description read its context). */
const renderForm = (props: Props) => render(Dialog, { open: true, children: createElement(PhoneGateFormView as ComponentType<Props>, props) });

const viewProps = { inputId: 'g', value: '', invalid: false, sending: false, onChange: noop, onSubmit: noop };
const res = (status: number, body: unknown = {}) => ({ status, ok: status < 400, json: async () => body }) as unknown as Response;

describe('phone gate form', () => {
  const html = renderForm(viewProps);

  it('is right-to-left and takes every text from the copy', () => {
    expect(html).toMatch(/<form[^>]*dir="rtl"/);
    for (const t of [builder.phoneGate.title, builder.phoneGate.body, builder.phoneGate.label, builder.phoneGate.button, builder.phoneGate.note]) {
      expect(html).toContain(t);
    }
    expect(html).toContain(`placeholder="${builder.phoneGate.placeholder}"`);
  });

  it('has the phone input like checkout (+964 prefix, tel, ltr, numeric, tel-national) and one button', () => {
    expect(html).toMatch(/<input[^>]*type="tel"/);
    expect(html).toMatch(/<input[^>]*dir="ltr"/);
    expect(html).toMatch(/<input[^>]*inputMode="numeric"/i);
    expect(html).toMatch(/<input[^>]*autoComplete="tel-national"|<input[^>]*autocomplete="tel-national"/i);
    expect(html).toContain('+964');
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<button[^>]*type="submit"[^>]*>${builder.phoneGate.button}</button>`));
  });

  it('has no close button', () => {
    expect(html).not.toMatch(/dialog-close/);
    expect(html).not.toMatch(/Close|إغلاق/);
  });

  it('shows the invalid-phone error instead of the note, under the field', () => {
    const bad = renderForm({ ...viewProps, invalid: true });
    expect(bad).toContain(builder.phoneGate.invalid);
    expect(bad).toMatch(/role="alert"/);
    expect(bad).toMatch(/aria-invalid="true"/);
    expect(bad).not.toContain(builder.phoneGate.note);
    expect(html).not.toContain(builder.phoneGate.invalid);
  });

  it('shows the sending text, makes the input read-only (never disabled, so it keeps focus) and disables the button while sending', () => {
    const sending = renderForm({ ...viewProps, sending: true });
    expect(sending).toContain(builder.phoneGate.sending);
    expect(sending).toMatch(/<input[^>]*readOnly/i);
    expect(sending).not.toMatch(/<input[^>]*\sdisabled=/);
    expect(sending).toMatch(/<button[^>]*disabled/);
  });
});

describe('phone gate dialog rules', () => {
  const src = readFileSync('src/components/builder/ai/PhoneGateDialog.tsx', 'utf8');

  it('cannot be closed: every close request is cancelled', () => {
    const cancel = vi.fn();
    ignoreClose(false, { cancel });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('is modal, ignores outside presses, renders rtl, and never uses the shadcn content with its close button', () => {
    expect(src).toMatch(/disablePointerDismissal/);
    expect(src).toMatch(/\bmodal\b/);
    expect(src).toMatch(/onOpenChange=\{ignoreClose\}/);
    expect(src).toMatch(/dir="rtl"/);
    expect(src).toMatch(/bg-black\/40 backdrop-blur-md/);
    expect(src).not.toMatch(/DialogContent|DialogClose|showCloseButton/);
  });

  it('a wrong number is answered before the sending state, and focus goes back to the field', () => {
    const submit = src.slice(src.indexOf('const submit = async'), src.indexOf('<PhoneGateFormView'));
    expect(submit.indexOf('normalisePhone(value)')).toBeGreaterThan(-1);
    // The check runs first: the focused field and button are never disabled by a "sending" render for a wrong number.
    expect(submit.indexOf('normalisePhone(value)')).toBeLessThan(submit.indexOf('setSending(true)'));
    expect(submit).toMatch(/inputRef\.current\?\.focus\(\)/);
  });

  it('opens only for a shown AI result on a device without a lead', () => {
    expect(phoneGateOpen({ resultShown: true, hasLead: false })).toBe(true);
    expect(phoneGateOpen({ resultShown: true, hasLead: true })).toBe(false);
    expect(phoneGateOpen({ resultShown: false, hasLead: false })).toBe(false);
  });
});

describe('submitPhoneGate', () => {
  it('an invalid phone shows the error: no request, nothing remembered', async () => {
    const post = vi.fn();
    const remember = vi.fn();
    expect(await submitPhoneGate('0123', 'up1', remember, post)).toEqual({ status: 'invalid' });
    expect(await submitPhoneGate('', 'up1', remember, post)).toEqual({ status: 'invalid' });
    expect(post).not.toHaveBeenCalled();
    expect(remember).not.toHaveBeenCalled();
  });

  it('success: posts {phone, uploadId} with the 8 s deadline, calls rememberLead with 964…, passes the gate', async () => {
    const post = vi.fn().mockResolvedValue(res(200, { ok: true }));
    const remember = vi.fn();
    const out = await submitPhoneGate('0770 123 4567', 'up1', remember, post);
    expect(out).toEqual({ status: 'done', phone: '9647701234567' });
    expect(remember).toHaveBeenCalledExactlyOnceWith('9647701234567');
    const [url, init, ms] = post.mock.calls[0] as [string, RequestInit, number];
    expect(url).toBe('/api/design/lead');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ phone: '9647701234567', uploadId: 'up1' });
    expect(ms).toBe(8000);
    expect(LEAD_DEADLINE_MS).toBe(8000);
  });

  it('sends no uploadId when there is none', async () => {
    const post = vi.fn().mockResolvedValue(res(200));
    await submitPhoneGate('07701234567', undefined, vi.fn(), post);
    expect(JSON.parse((post.mock.calls[0] as [string, RequestInit])[1].body as string)).toEqual({ phone: '9647701234567' });
  });

  it('400 invalid_phone from the server keeps the dialog open and remembers nothing', async () => {
    const post = vi.fn().mockResolvedValue(res(400, { ok: false, error: 'invalid_phone' }));
    const remember = vi.fn();
    expect(await submitPhoneGate('07701234567', 'up1', remember, post)).toEqual({ status: 'invalid' });
    expect(remember).not.toHaveBeenCalled();
  });

  it.each([
    ['429 rate limited', () => Promise.resolve(res(429, { ok: false, error: 'rate_limited' }))],
    ['500', () => Promise.resolve(res(500, {}))],
    ['a 400 that is not invalid_phone', () => Promise.resolve(res(400, { error: 'invalid_request' }))],
    ['a 400 with an unreadable body', () => Promise.resolve({ status: 400, json: async () => Promise.reject(new Error('x')) } as unknown as Response)],
    ['a timeout', () => Promise.reject(new Error('timeout'))],
    ['being offline', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s never traps the customer: the phone is remembered and the gate passes', async (_n, answer) => {
    const remember = vi.fn();
    const out = await submitPhoneGate('07701234567', 'up1', remember, vi.fn(answer));
    expect(out.status).toBe('done');
    expect(remember).toHaveBeenCalledExactlyOnceWith('9647701234567');
  });
});

describe('guards on the AI result while the gate is open', () => {
  const baseB = {
    mode: 'ai',
    shape: 'circle',
    corners: 'rounded',
    design: null,
    decoding: false,
    designError: null,
    settings: DEFAULT_SETTINGS,
    idea: '',
    aiLines: null,
    aiFileId: null,
    fileId: null,
    aiProtected: false,
    hasLead: false,
  };
  const result = { previewUrl: 'blob:x', lines: [], madeFor: { shape: 'circle' }, protected: true as const, pxScale: 4, uploadId: 'up1' };
  const ai = { phase: 'result', result, remainingToday: 3, error: null, off: false };
  const button = (html: string, label: string) => new RegExp(`<button[^>]*>(?:(?!</button>).)*${label}</button>`).exec(html)?.[0] ?? '';
  const isDisabled = (tag: string) => /\sdisabled(=|\s|>)/.test(tag.slice(0, tag.indexOf('>')));

  it('accept and retry are disabled until the phone is given', () => {
    const closed = render(AiResult, { b: baseB, ai });
    expect(isDisabled(button(closed, builder.ai.accept))).toBe(true);
    expect(isDisabled(button(closed, builder.ai.retry))).toBe(true);
    const open = render(AiResult, { b: { ...baseB, hasLead: true }, ai });
    expect(isDisabled(button(open, builder.ai.accept))).toBe(false);
    expect(isDisabled(button(open, builder.ai.retry))).toBe(false);
  });

  it('a protected result is framed, undraggable, keeps its alt, and shows the preview note', () => {
    const html = render(AiResult, { b: { ...baseB, hasLead: true }, ai });
    expect(html).toContain('design-protected');
    expect(html).toContain('select-none');
    expect(html).toMatch(/<img[^>]*draggable="false"/);
    expect(html).toContain(`alt="${builder.ai.resultAlt}"`);
    expect(html).not.toContain('alt=""');
    expect(html).toContain(builder.ai.previewNote);
    expect(html).toMatch(/<div[^>]*tabindex="-1"[^>]*aria-live="polite"|<div[^>]*aria-live="polite"[^>]*tabindex="-1"/);
    expect(html).toMatch(/<div[^>]*aria-hidden="true"[^>]*data-protect-overlay/);
  });

  it('an unprotected result (no preview flag) has no frame and no note', () => {
    const plain = { ...result, protected: undefined, pxScale: undefined };
    const html = render(AiResult, { b: { ...baseB, hasLead: true }, ai: { ...ai, result: plain } });
    expect(html).not.toContain('design-protected');
    expect(html).not.toContain(builder.ai.previewNote);
    expect(html).not.toContain('draggable');
  });

  it('the accepted protected design (nothing running) is framed too, with the note', () => {
    const design = { previewUrl: 'blob:d', file: { name: 'a.png' }, pxWidth: 10, pxHeight: 10, hasAlpha: false };
    const html = render(AiResult, { b: { ...baseB, hasLead: true, design, aiProtected: true }, ai: { phase: 'idle', result: undefined, remainingToday: 3, error: null, off: false } });
    expect(html).toContain('design-protected');
    expect(html).toContain(builder.ai.previewNote);
  });
});

describe('capture guard', () => {
  it('blocks the context menu and the drag of a picture', () => {
    const e = { preventDefault: vi.fn() };
    frameHandlers.onContextMenu(e);
    frameHandlers.onDragStart(e);
    blockDefault(e);
    expect(e.preventDefault).toHaveBeenCalledTimes(3);
  });

  it('ProtectedFrame marks, locks and overlays its picture', () => {
    const html = render(ProtectedFrame, { className: 'x', children: createElement('img', { src: 'a', alt: 'b', draggable: false }) });
    expect(html).toContain('design-protected');
    expect(html).toContain('select-none');
    expect(html).toContain('[-webkit-touch-callout:none]');
    expect(html).toContain('pointer-events-none');
    expect(html).toContain('draggable="false"');
    expect(html).toContain('data-protect-overlay');
    expect(html).not.toContain('blur-2xl'); // blurs only while the window is hidden (never on the server)
  });

  it('a disabled frame adds nothing: its children, or its own classes on a plain div', () => {
    const child = createElement('span', null, 'x');
    expect(render(ProtectedFrame, { enabled: false, children: child })).toBe('<span>x</span>');
    expect(render(ProtectedFrame, { enabled: false, className: 'c', children: child })).toBe('<div class="c"><span>x</span></div>');
  });

  it('printing hides every protected picture', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/@media print\s*\{[^}]*\.design-protected\s*\{[^}]*display:\s*none/);
  });
});

describe('sheet previews: staff markup is unchanged without protect', () => {
  const spec: StickerSpec = { shape: 'circle', widthUm: 58_000, heightUm: 58_000 };
  const out = computeLayout(spec, layoutParamsFor(spec, DEFAULT_SETTINGS.layout));
  if (!out.ok) throw new Error('layout failed');
  const layout: LayoutResult = out.layout;

  it('SheetPreview: omitted protect equals protect false and has no guard', () => {
    const plain = render(SheetPreview, { layout, previewUrl: 'blob:a', className: 'h-full' });
    expect(render(SheetPreview, { layout, previewUrl: 'blob:a', className: 'h-full', protect: false })).toBe(plain);
    expect(plain).not.toContain('design-protected');
    expect(plain).not.toContain('data-protect-overlay');
    expect(plain.startsWith('<div class="relative h-full"><svg')).toBe(true);
  });

  it('SheetPreview protect: wrapped once in the frame, the sheet inside is the same markup', () => {
    const plain = render(SheetPreview, { layout, previewUrl: 'blob:a' });
    const guarded = render(SheetPreview, { layout, previewUrl: 'blob:a', protect: true });
    expect(guarded).toContain('design-protected');
    expect(guarded.match(/design-protected/g)).toHaveLength(1);
    expect(guarded).toContain(plain);
    expect(guarded).toContain('data-protect-overlay');
  });

  it('MultiSheetPreview behaves the same', () => {
    const plain = render(MultiSheetPreview, { layout: null, previewUrls: [] });
    expect(render(MultiSheetPreview, { layout: null, previewUrls: [], protect: false })).toBe(plain);
    expect(plain).not.toContain('design-protected');
    const guarded = render(MultiSheetPreview, { layout: null, previewUrls: [], protect: true });
    expect(guarded).toContain('design-protected');
    expect(guarded).toContain(plain);
  });
});

describe('design step thumbnail', () => {
  const design = { kind: 'image', file: { name: 'a.png' }, pxWidth: 600, pxHeight: 400, hasAlpha: false, previewUrl: 'blob:a' };
  const b = { mode: 'upload', shape: 'rect', design, decoding: false, designError: null, settings: DEFAULT_SETTINGS, multi: false };
  it('is framed and undraggable only for a protected AI design; an uploaded design stays as it was', () => {
    const plain = render(DesignStep, { b, ai: {} });
    expect(plain).not.toContain('design-protected');
    expect(plain).not.toContain('draggable');
    const guarded = render(DesignStep, { b: { ...b, aiProtected: true }, ai: {} });
    expect(guarded).toContain('design-protected');
    expect(guarded).toMatch(/<img[^>]*draggable="false"/);
  });
});
