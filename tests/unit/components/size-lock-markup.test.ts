/** The size step's ratio lock on screen: the toggle button and the stretched sheet preview. No JSX (the glob is *.test.ts). */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/defaults';
import { builder } from '@/content/ar';
import { SheetPreview } from '@/components/builder/SheetPreview';
import { FIRST_SIZE_IDS, SizeInputs } from '@/components/builder/steps/SizeFields';
import { computeLayout, layoutParamsFor } from '@/lib/layout';
import type { StickerSpec } from '@/lib/types';

const spec: StickerSpec = { shape: 'rect', corners: 'rounded', widthUm: 60_000, heightUm: 30_000 };
const out = computeLayout(spec, layoutParamsFor(spec, DEFAULT_SETTINGS.layout));
if (!out.ok) throw new Error('layout failed');
const layout = out.layout;

const imageTag = (html: string) => /<image\b[^>]*>/.exec(html)?.[0] ?? '';

describe('SheetPreview stretch', () => {
  it('cover-crops by default (the markup of every existing preview)', () => {
    const html = renderToStaticMarkup(createElement(SheetPreview, { layout, previewUrl: 'blob:x' }));
    expect(imageTag(html)).toContain('preserveAspectRatio="xMidYMid slice"');
    expect(renderToStaticMarkup(createElement(SheetPreview, { layout, previewUrl: 'blob:x', stretch: false }))).toBe(html);
  });
  it('stretch fills each cell exactly', () => {
    const html = renderToStaticMarkup(createElement(SheetPreview, { layout, previewUrl: 'blob:x', stretch: true }));
    expect(imageTag(html)).toContain('preserveAspectRatio="none"');
    expect(imageTag(html)).not.toContain('slice');
  });
});

describe('SizeInputs lock', () => {
  const props = { ids: FIRST_SIZE_IDS, isCircle: false, widthText: '6', heightText: '3', onWidth: vi.fn(), onHeight: vi.fn(), invalid: false };
  const buttonTag = (html: string) => /<button\b[^>]*>/.exec(html)?.[0] ?? '';

  it('has no lock unless one is passed (multi-design rows, the team page)', () => {
    expect(renderToStaticMarkup(createElement(SizeInputs, props))).not.toContain('<button');
  });
  it('shows a pressed toggle with the locked label between the two boxes', () => {
    const html = renderToStaticMarkup(createElement(SizeInputs, { ...props, lock: { locked: true, onToggle: vi.fn() } }));
    const tag = buttonTag(html);
    expect(tag).toContain('type="button"');
    expect(tag).toContain('aria-pressed="true"');
    expect(tag).toContain(`aria-label="${builder.size.lockOn}"`);
    expect(tag).toContain('size-12'); // 48px touch target
    expect(html.indexOf('id="size-width"')).toBeLessThan(html.indexOf('<button'));
    expect(html.indexOf('<button')).toBeLessThan(html.indexOf('id="size-height"'));
  });
  it('shows the open label and an unpressed toggle when unlocked', () => {
    const tag = buttonTag(renderToStaticMarkup(createElement(SizeInputs, { ...props, lock: { locked: false, onToggle: vi.fn() } })));
    expect(tag).toContain('aria-pressed="false"');
    expect(tag).toContain(`aria-label="${builder.size.lockOff}"`);
  });
  it('a circle has no lock even when one is passed', () => {
    const html = renderToStaticMarkup(createElement(SizeInputs, { ...props, isCircle: true, lock: { locked: true, onToggle: vi.fn() } }));
    expect(html).not.toContain('<button');
  });
});
