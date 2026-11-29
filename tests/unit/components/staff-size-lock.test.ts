/**
 * The ratio lock on the hidden staff sheets page (owner 2026-11-29: the website's lock on this page too).
 * Locked (default): the other side follows the design, the PDF is made from the original file, as before.
 * Open: both sides are typed freely, and a design at another ratio is stretched before it is prepared.
 * The stretch renderer itself is covered by tests/unit/design/stretch-client.test.ts; here it is a stub.
 * No JSX (the glob is *.test.ts).
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/defaults';
import { builder } from '@/content/ar';
import type { DesignSource, StickerSpec } from '@/lib/types';

const h = vi.hoisted(() => ({
  prepared: [] as { source: unknown; spec: unknown }[],
  stretched: [] as { design: unknown; spec: unknown; maxBytes: number }[],
  decoded: [] as { file: File; opts: unknown }[],
  revoked: [] as string[],
}));

vi.mock('@/lib/pdf/build-staff-pdf', () => ({ buildStaffPdf: async () => new Uint8Array([0x25, 0x50, 0x44, 0x46]) }));
vi.mock('@/lib/design/original.client', () => ({
  prepareOriginalArtwork: async (source: { pxWidth: number; pxHeight: number }, spec: unknown) => {
    h.prepared.push({ source, spec });
    const artwork = { kind: 'raster', bytes: new Uint8Array([1]), mime: 'image/png', pxWidth: source.pxWidth, pxHeight: source.pxHeight, hasAlpha: true, effectiveDpi: 300 };
    return { ok: true, artwork, effectiveDpi: 300 };
  },
}));
vi.mock('@/lib/design/stretch.client', () => ({
  stretchedUpload: async (design: unknown, spec: StickerSpec, maxBytes: number) => {
    h.stretched.push({ design, spec, maxBytes });
    return new File([new Uint8Array([9])], 'logo.jpg', { type: 'image/jpeg' });
  },
}));
vi.mock('@/lib/design/decode.client', () => ({
  decodeDesign: async (file: File, opts: unknown) => {
    h.decoded.push({ file, opts });
    // The stretched file comes back at the typed ratio (10 x 4 cm from a square: 2000 x 800).
    return { ok: true, source: { kind: 'jpeg', file, pxWidth: 2000, pxHeight: 800, hasAlpha: false, previewUrl: 'blob:stretched' } };
  },
}));

import { StaffCard } from '@/components/staff/StaffCard';
import {
  MAX_STAFF_FILE_BYTES,
  buildStaffFile,
  cardCanLock,
  cardStretched,
  cardView,
  staffReducer,
  type StaffAction,
  type StaffCardState,
  type StaffShape,
} from '@/components/staff/staff-logic';

const LAYOUT = DEFAULT_SETTINGS.layout;
const QUALITY = DEFAULT_SETTINGS.quality;
const ID = 'logo.png-0';
const file = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
const design = (w: number, h: number): DesignSource => ({ kind: 'png', file: file('logo.png'), pxWidth: w, pxHeight: h, hasAlpha: true, previewUrl: 'blob:logo' });
const run = (actions: StaffAction[], from: StaffCardState[] = []) => actions.reduce(staffReducer, from);

/** A decoded 800 x 800 design, shape `shape`, typed 5 cm wide. */
function square(shape: StaffShape = 'sharp'): StaffCardState[] {
  return run([
    { type: 'add', items: [{ id: ID, file: file('logo.png') }] },
    { type: 'shape', id: ID, shape },
    { type: 'width', id: ID, text: '5' },
    { type: 'decoded', id: ID, seq: shape === 'custom' ? 2 : 1, outcome: { ok: true, source: design(800, 800) } },
  ]);
}
const unlock = (cards: StaffCardState[]) => run([{ type: 'lock', id: ID, locked: false }], cards);
const noop = { onShape() {}, onWidth() {}, onHeight() {}, onLock() {}, onRemove() {}, onDownload() {}, busy: false };

beforeEach(() => {
  h.prepared.length = 0;
  h.stretched.length = 0;
  h.decoded.length = 0;
  h.revoked.length = 0;
  vi.stubGlobal('URL', Object.assign(Object.create(URL), { revokeObjectURL: (u: string) => h.revoked.push(u) }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the lock in the card state', () => {
  it('starts locked: the height follows the design (5 cm square)', () => {
    const [c] = square();
    expect(c.locked).toBe(true);
    expect(c.sizeUm).toEqual({ widthUm: 50_000, heightUm: 50_000 });
    expect(cardStretched(c)).toBe(false);
  });

  it('open: width and height are typed freely, and the design is stretched', () => {
    let cards = unlock(square());
    cards = run([{ type: 'width', id: ID, text: '10' }, { type: 'height', id: ID, text: '4' }], cards);
    expect(cards[0]).toMatchObject({ widthText: '10', heightText: '4', sizeUm: { widthUm: 100_000, heightUm: 40_000 } });
    expect(cardStretched(cards[0])).toBe(true);
  });

  it('closing it again keeps the width and puts the height back on the design', () => {
    let cards = unlock(square());
    cards = run([{ type: 'width', id: ID, text: '10' }, { type: 'height', id: ID, text: '4' }, { type: 'lock', id: ID, locked: true }], cards);
    expect(cards[0]).toMatchObject({ locked: true, widthText: '10', heightText: '10', sizeUm: { widthUm: 100_000, heightUm: 100_000 } });
  });

  it('a shape change and the re-decode it asks for keep both typed sides while the lock is open', () => {
    let cards = unlock(square());
    cards = run([{ type: 'height', id: ID, text: '3' }, { type: 'shape', id: ID, shape: 'custom' }], cards);
    expect(cards[0]).toMatchObject({ status: 'decoding', seq: 2, widthText: '5', heightText: '3' });
    cards = run([{ type: 'decoded', id: ID, seq: 2, outcome: { ok: true, source: design(600, 300) } }], cards);
    expect(cards[0]).toMatchObject({ status: 'ready', widthText: '5', heightText: '3', sizeUm: { widthUm: 50_000, heightUm: 30_000 } });
  });

  it('a circle has no lock and stays square, even when the lock was left open', () => {
    const cards = run([{ type: 'shape', id: ID, shape: 'circle' }, { type: 'width', id: ID, text: '6' }], unlock(square()));
    expect(cardCanLock(cards[0])).toBe(false);
    expect(cards[0].heightText).toBe('');
    expect(cardStretched(cards[0])).toBe(false);
  });

  it('no lock before the design is decoded', () => {
    const cards = run([{ type: 'add', items: [{ id: ID, file: file('logo.png') }] }, { type: 'shape', id: ID, shape: 'sharp' }]);
    expect(cardCanLock(cards[0])).toBe(false);
  });
});

describe('what a stretched card shows', () => {
  it('the worse axis decides the resolution, and the preview is stretched', () => {
    // 800 px over 10 cm = 203 dpi wide, 800 px over 4 cm = 508 dpi high: the worse one (203) is shown.
    const cards = run([{ type: 'width', id: ID, text: '10' }, { type: 'height', id: ID, text: '4' }], unlock(square()));
    const v = cardView(cards[0], LAYOUT, QUALITY);
    expect(v.stretch).toBe(true);
    expect(v.dpi).toBe(203);
    expect(v.valid).toBe(true);
  });

  it('the card shows the lock button (pressed while locked) and the matching hint', () => {
    const [locked] = square();
    const html = renderToStaticMarkup(createElement(StaffCard, { card: locked, view: cardView(locked, LAYOUT, QUALITY), ...noop }));
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(builder.size.lockOn);
    expect(html).toContain(builder.size.lockedHint);
    const [open] = unlock(square());
    const html2 = renderToStaticMarkup(createElement(StaffCard, { card: open, view: cardView(open, LAYOUT, QUALITY), ...noop }));
    expect(html2).toContain('aria-pressed="false"');
    expect(html2).toContain(builder.size.unlockedHint);
  });

  it('a circle card has no lock button', () => {
    const [c] = square('circle');
    const html = renderToStaticMarkup(createElement(StaffCard, { card: c, view: cardView(c, LAYOUT, QUALITY), ...noop }));
    expect(html).not.toContain('aria-pressed');
  });
});

describe('the PDF of a card', () => {
  it('locked: the original design is prepared, nothing is stretched', async () => {
    const [c] = square();
    const out = await buildStaffFile(c, 'logo-5x5cm.pdf', LAYOUT);
    expect(out.ok).toBe(true);
    expect(h.stretched).toHaveLength(0);
    expect(h.prepared[0].source).toBe(c.design);
  });

  it('open at another ratio: the design is stretched to the typed size, read back, prepared, and its preview URL freed', async () => {
    const [c] = run([{ type: 'width', id: ID, text: '10' }, { type: 'height', id: ID, text: '4' }], unlock(square()));
    const out = await buildStaffFile(c, 'logo-10x4cm.pdf', LAYOUT);
    expect(out.ok).toBe(true);
    expect(h.stretched).toEqual([{ design: c.design, spec: { shape: 'rect', corners: 'sharp', widthUm: 100_000, heightUm: 40_000 }, maxBytes: MAX_STAFF_FILE_BYTES }]);
    expect(h.decoded[0].opts).toEqual({ shape: 'rect', maxBytes: MAX_STAFF_FILE_BYTES });
    expect(h.prepared[0].source).toMatchObject({ pxWidth: 2000, pxHeight: 800, previewUrl: 'blob:stretched' });
    expect(h.revoked).toContain('blob:stretched');
  });

  it('open but at the design ratio: no stretch (the original file, its CMYK and vector kept)', async () => {
    const [c] = run([{ type: 'width', id: ID, text: '6' }, { type: 'height', id: ID, text: '6' }], unlock(square()));
    await buildStaffFile(c, 'logo-6x6cm.pdf', LAYOUT);
    expect(h.stretched).toHaveLength(0);
    expect(h.prepared[0].source).toBe(c.design);
  });
});
