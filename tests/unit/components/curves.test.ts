import { readFileSync } from 'node:fs';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BTN_BASE,
  BrandMark,
  Card,
  Chip,
  Eyebrow,
  Headline,
  LinkArrow,
  PriceTag,
  SectionTitle,
  StatCard,
  StepNumber,
  Wordmark,
  btnCls,
  cardCls,
  chipCls,
  choiceCls,
  ctaCls,
  fieldCls,
  iconBtnCls,
  noteCls,
  typeCls,
  whatsappCls,
} from '@/components/curves';

/** createElement without the per-component prop typing (the tests pass children as the third argument). */
const h = (component: unknown, props: object | null, ...children: unknown[]) =>
  createElement(component as never, props as never, ...(children as never[]));
const html = (el: ReactElement) => renderToStaticMarkup(el);
const text = (markup: string) => markup.replace(/<[^>]*>/g, '');

/** Every class string and rendered component of the kit, to check the rules that hold everywhere. */
const SAMPLES: Record<string, string> = {
  card: html(h(Card, { tone: 'white' }, 'x')),
  cardMuted: html(h(Card, { tone: 'muted', size: 'sm', as: 'section' }, 'x')),
  cardDark: html(h(Card, { tone: 'dark', size: 'lg', as: 'aside' }, 'x')),
  headline: html(h(Headline, null, 'عنوان')),
  sectionTitle: html(h(SectionTitle, null, 'قسم')),
  eyebrow: html(h(Eyebrow, { onDark: true }, 'تسمية')),
  chips: (['lime', 'muted', 'ink', 'tint', 'success', 'glass'] as const).map((t) => html(h(Chip, { tone: t }, 'x'))).join(''),
  price: html(h(PriceTag, { label: 'السعر', was: '10', saving: 'وفّرت', align: 'center' }, '8')),
  steps: (['ink', 'white', 'muted', 'done'] as const).map((tone) => html(h(StepNumber, { n: 2, tone }))).join(''),
  stat: html(h(StatCard, { value: '12', label: 'طلب' })),
  mark: html(h(BrandMark, {})),
  wordmark: html(h(Wordmark, { tone: 'white' })) + html(h(Wordmark, {})),
  link: html(h(LinkArrow, { href: '/x', onDark: true }, 'التالي')) + html(h(LinkArrow, { href: 'https://example.com', external: true }, 'x')),
  classes: [
    ...(['sm', 'md', 'lg'] as const).flatMap((s) => [ctaCls(s), ctaCls(s, 'light')]),
    ...(['ink', 'outline', 'ghost', 'danger', 'onDark'] as const).map((v) => btnCls(v)),
    BTN_BASE,
    ...Object.values(fieldCls),
    ...Object.values(typeCls),
    cardCls('white'),
    cardCls('muted', 'sm'),
    cardCls('dark', 'lg'),
    chipCls('lime'),
    choiceCls(true),
    choiceCls(false),
    ...(['info', 'warning', 'error', 'success'] as const).map((t) => noteCls(t)),
    iconBtnCls(),
    iconBtnCls('ghost'),
    whatsappCls,
  ].join(' '),
};

describe('curves kit: rules that hold everywhere', () => {
  it.each(Object.entries(SAMPLES))('%s: no rounded-full, no left/right word, no rotate, no gradient', (_name, out) => {
    expect(out).not.toContain('rounded-full');
    // The generated class of a lucide icon (`lucide-chevron-left`) is not ours: look at the markup without the svg.
    expect(out.replace(/<svg[\s\S]*?<\/svg>/g, '')).not.toMatch(/\b(left|right)\b|-(left|right)\b|\b(left|right)-/);
    expect(out).not.toContain('rotate');
    expect(out).not.toContain('gradient');
    expect(out).not.toContain('font-lalezar');
  });
});

describe('curves kit: headings', () => {
  it('Headline and SectionTitle text is exactly their children, in one element', () => {
    const t = 'من الفكرة للطباعة بثلاث خطوات';
    const a = html(h(Headline, null, t));
    expect(text(a)).toBe(t);
    expect(a.startsWith('<h1 ')).toBe(true);
    const b = html(h(SectionTitle, { as: 'h3', size: 'sm' }, t));
    expect(text(b)).toBe(t);
    expect(b.startsWith('<h3 ')).toBe(true);
  });

  it('Headline centres by default, takes as/size/align, forwards id and tabIndex', () => {
    const a = html(h(Headline, { as: 'h2', size: 'h2', align: 'start', id: 'x', tabIndex: -1 }, 'x'));
    expect(a).toContain('id="x"');
    expect(a).toContain('tabindex="-1"');
    expect(a).toContain('text-start');
    expect(a).toContain(typeCls.h2);
    expect(html(h(Headline, null, 'x'))).toContain('text-center');
    expect(html(h(Headline, { as: 'p' }, 'x')).startsWith('<p ')).toBe(true);
  });

  it('SectionTitle is start-aligned h2 by default and keeps id first', () => {
    const a = html(h(SectionTitle, { id: 'team-shape' }, 'x'));
    expect(a.startsWith('<h2 id="team-shape"')).toBe(true);
    expect(a).toContain('text-start');
    expect(a).toContain(typeCls.h2);
    expect(html(h(SectionTitle, { size: 'sm' }, 'x'))).toContain(typeCls.h3);
  });

  it('Eyebrow turns light red on a dark surface', () => {
    expect(html(h(Eyebrow, null, 'x'))).toContain('text-ink-muted');
    const dark = html(h(Eyebrow, { onDark: true }, 'x'));
    expect(dark).toContain('text-brand-light');
    expect(dark).not.toContain('text-ink-muted');
  });
});

describe('curves kit: Card, Chip, StatCard', () => {
  it('Card renders cardCls on the chosen element and passes props through', () => {
    const m = html(h(Card, { as: 'li', id: 'c', 'aria-label': 'a' } as never, 'x'));
    expect(m.startsWith('<li ')).toBe(true);
    expect(m).toContain('squircle relative');
    expect(m).toContain('shadow-card');
    expect(m).toContain('rounded-2xl');
    expect(m).toContain('id="c"');
    expect(html(h(Card, { tone: 'muted', size: 'sm' }, 'x'))).toContain('bg-ground');
    const dark = html(h(Card, { tone: 'dark' }, 'x'));
    expect(dark).toContain('surface-dark');
  });

  it('Chip lime is the lime capsule with navy text; tint is the red-ink tint', () => {
    const lime = html(h(Chip, { tone: 'lime' }, 'خصم'));
    expect(lime).toContain('bg-discount');
    expect(lime).toContain('text-discount-foreground');
    expect(lime).toContain('rounded-pill');
    expect(text(lime)).toBe('خصم');
    expect(html(h(Chip, { tone: 'tint', as: 'p' }, 'x'))).toContain('bg-brand-tint text-brand-ink');
    expect(html(h(Chip, { tone: 'glass' }, 'x'))).toContain('glass');
  });

  it('StatCard shows the value and the label', () => {
    const m = html(h(StatCard, { value: '12', label: 'طلب' }));
    expect(text(m)).toBe('12طلب');
    expect(m).toContain('text-center');
  });
});

describe('curves kit: PriceTag', () => {
  it('is never red, strikes the old price and puts the saving in a lime chip', () => {
    const m = html(h(PriceTag, { label: 'الإجمالي', was: '10,000', saving: 'وفّرت ٥٪' }, '9,500'));
    expect(m).not.toMatch(/text-brand|bg-brand|red/);
    expect(m).toContain('<s ');
    expect(m).toContain('bg-discount');
    expect(m).toContain('text-ink');
    expect(text(m)).toBe('الإجمالي10,0009,500وفّرت ٥٪');
  });

  it('renders just the amount when nothing else is given', () => {
    const m = html(h(PriceTag, null, '9,500'));
    expect(text(m)).toBe('9,500');
    expect(m).not.toContain('<s ');
    expect(m).not.toContain('bg-discount');
  });
});

describe('curves kit: StepNumber', () => {
  it('puts the digit in an LTR wrapper, in a circle', () => {
    const m = html(h(StepNumber, { n: 3 }));
    expect(m).toContain('dir="ltr"');
    expect(m).toContain('rounded-[50%]');
    expect(m).toContain('bg-ink text-white');
    expect(text(m)).toBe('3');
  });

  it('has three sizes (28 / 36 / 44px) and an upcoming tone with a line ring', () => {
    expect(html(h(StepNumber, { n: 1, size: 'sm' }))).toContain('size-7');
    expect(html(h(StepNumber, { n: 1, size: 'md' }))).toContain('size-9');
    expect(html(h(StepNumber, { n: 1, size: 'lg' }))).toContain('size-11');
    expect(html(h(StepNumber, { n: 1, tone: 'white' }))).toContain('ring-line');
  });

  it("'done' shows a check icon and keeps the digit for screen readers only", () => {
    const m = html(h(StepNumber, { n: 2, tone: 'done' }));
    expect(m).toContain('<svg');
    expect(m).toContain('aria-hidden="true"');
    expect(m).toMatch(/<span class="sr-only"><bdi dir="ltr"[^>]*>2<\/bdi><\/span>/);
  });

  it('accepts children instead of n', () => {
    expect(text(html(h(StepNumber, null, 'أ')))).toBe('أ');
  });
});

describe('curves kit: logos', () => {
  it('BrandMark imports its PNG statically and is a plain circle (no tilt, no filter)', () => {
    const src = readFileSync('src/components/curves/BrandMark.tsx', 'utf8');
    expect(src).toMatch(/import softyMark from '[^']*public\/brand\/softy-mark\.png'/);
    expect(src).toMatch(/src=\{softyMark\}/);
    expect(src).not.toContain('src="/brand/');
    const m = html(h(BrandMark, { size: 36 }));
    expect(m).toContain('width="36"');
    expect(m).toContain('height="36"');
    expect(m).toContain('alt=""');
    expect(m).toContain('rounded-[50%]');
    expect(m).not.toContain('rotate');
    expect(m).not.toContain('filter');
  });

  it('Wordmark imports both PNGs statically and keeps the 1002x279 ratio', () => {
    const src = readFileSync('src/components/curves/Wordmark.tsx', 'utf8');
    expect(src).toMatch(/import softyWordmark from '[^']*public\/brand\/softy-wordmark\.png'/);
    expect(src).toMatch(/import softyWordmarkWhite from '[^']*public\/brand\/softy-wordmark-white\.png'/);
    expect(src).not.toContain('src="/brand/');
    const m = html(h(Wordmark, { width: 200 }));
    expect(m).toContain('width="200"');
    expect(m).toContain('height="56"');
    expect(m).toContain('alt="مطبعة سوفتي"');
    expect(html(h(Wordmark, { alt: 'x' }))).toContain('alt="x"');
  });
});

describe('curves kit: LinkArrow', () => {
  it('is a red link with a forward chevron; light red on dark', () => {
    const m = html(h(LinkArrow, { href: '/how-it-works' }, 'كيف يشتغل'));
    expect(m).toContain('href="/how-it-works"');
    expect(m).toContain('text-brand');
    expect(m).toContain('min-h-11');
    expect(m).toContain('lucide-chevron-left');
    expect(m).toContain('aria-hidden="true"');
    expect(text(m)).toBe('كيف يشتغل');
    expect(html(h(LinkArrow, { href: '/x', onDark: true }, 'x'))).toContain('text-brand-light');
  });

  it('opens an external link in a new tab safely', () => {
    const m = html(h(LinkArrow, { href: 'https://wa.me/1', external: true }, 'x'));
    expect(m).toContain('target="_blank"');
    expect(m).toContain('rel="noopener"');
  });
});

describe('curves kit: class helpers', () => {
  it('ctaCls is a red capsule with white text and the navy focus outline', () => {
    const c = ctaCls('md');
    expect(c).toContain('rounded-pill');
    expect(c).toContain('bg-brand');
    expect(c).toContain('text-white');
    expect(c).toContain('h-12');
    expect(c).toContain('focus-visible:outline-solid');
    expect(c).toContain('focus-visible:outline-ink');
    expect(c).toContain('active:scale-[.98]');
    expect(ctaCls('sm')).toContain('h-11');
    expect(ctaCls('lg')).toContain('h-14');
    expect(ctaCls('lg')).toContain('w-full');
  });

  it('ctaCls light is the white capsule for dark surfaces', () => {
    const c = ctaCls('md', 'light');
    expect(c).toContain('bg-white');
    expect(c).toContain('text-ink');
    expect(c).not.toContain('bg-brand');
    expect(c).toContain('focus-visible:outline-dark-text');
  });

  it('btnCls variants are capsules at least 44px tall; onDark uses the light outline', () => {
    for (const v of ['ink', 'outline', 'ghost', 'danger', 'onDark'] as const) {
      expect(btnCls(v)).toContain('rounded-pill');
      expect(btnCls(v)).toContain('h-11');
    }
    expect(btnCls()).toContain('bg-ink');
    expect(btnCls('onDark')).toContain('focus-visible:outline-dark-text');
    expect(btnCls('onDark')).not.toContain('focus-visible:outline-ink');
    expect(btnCls('danger')).toContain('text-brand-ink');
    expect(BTN_BASE).toContain('focus-visible:outline-solid');
  });

  it('fieldCls keeps the 16px / 48px fields and the two text styles', () => {
    expect(fieldCls.input).toContain('h-12');
    expect(fieldCls.input).toContain('text-[16px]');
    expect(fieldCls.input).toContain('border-input');
    expect(fieldCls.select).toContain('data-[size=default]:h-12');
    expect(fieldCls.textarea).not.toContain('h-12');
    expect(fieldCls.error).toContain('text-brand-ink');
    expect(fieldCls.hint).toContain('text-ink-muted');
  });

  it('cardCls has the squircle and the tone / size contract', () => {
    expect(cardCls()).toContain('squircle relative');
    expect(cardCls('white', 'md')).toContain('shadow-card');
    expect(cardCls('white', 'md')).toContain('rounded-2xl');
    expect(cardCls('white', 'sm')).toContain('rounded-xl');
    expect(cardCls('white', 'lg')).toContain('md:rounded-3xl');
    expect(cardCls('muted')).toContain('bg-ground');
    expect(cardCls('muted')).not.toContain('shadow');
    expect(cardCls('dark')).toContain('surface-dark');
  });

  it('chipCls tones', () => {
    expect(chipCls('lime')).toContain('bg-discount text-discount-foreground');
    expect(chipCls()).toContain('bg-ground');
    expect(chipCls('ink')).toContain('bg-ink text-white');
    expect(chipCls('success')).toContain('bg-success/10 text-success');
    expect(chipCls('glass')).toContain('glass');
  });

  it('choiceCls: selected = 2px navy ring, unselected = 1px line ring, never tilted', () => {
    expect(choiceCls(true)).toContain('ring-2 ring-ink');
    expect(choiceCls(false)).toContain('ring-1 ring-line');
    expect(choiceCls(false)).not.toContain('ring-ink');
    expect(choiceCls(true)).toContain('rounded-xl');
    expect(choiceCls(true)).toContain('hover:shadow-raised');
  });

  it('noteCls: a rounded-xl p-4 text-sm box with no border, one tone each', () => {
    for (const t of ['info', 'warning', 'error', 'success'] as const) {
      for (const c of ['rounded-xl', 'p-4', 'text-sm']) expect(noteCls(t).split(' ')).toContain(c);
      expect(noteCls(t)).not.toContain('border');
    }
    expect(noteCls()).toBe(noteCls('info'));
    expect(noteCls('info')).toBe('rounded-xl bg-ground p-4 text-sm text-ink-soft');
    // A warning never blocks and is not red: ground colour with navy text.
    expect(noteCls('warning')).toContain('bg-ground');
    expect(noteCls('warning')).toContain('text-ink');
    expect(noteCls('warning')).not.toContain('brand');
    expect(noteCls('error')).toContain('bg-brand-tint');
    expect(noteCls('error')).toContain('text-brand-ink');
    expect(noteCls('success')).toContain('bg-success/10');
    expect(noteCls('success')).toContain('text-success');
  });

  it('iconBtnCls is a 44px circle on top of btnCls; the variant is kept', () => {
    const c = iconBtnCls();
    expect(c).toContain('size-11');
    expect(c).toContain('rounded-[50%]');
    expect(c).toContain('p-0');
    expect(c).toContain('border-ink/15');
    expect(c).toContain('focus-visible:outline-ink');
    expect(iconBtnCls('ghost')).toContain('bg-transparent');
    expect(iconBtnCls('ghost')).not.toContain('border-ink/15');
  });

  it('whatsappCls keeps WhatsApp green with dark green text and the navy focus outline', () => {
    expect(whatsappCls).toContain('bg-[#25D366]');
    expect(whatsappCls).toContain('text-[#052e16]');
    expect(whatsappCls).toContain('rounded-pill');
    expect(whatsappCls).toContain('min-h-12');
    expect(whatsappCls).toContain('focus-visible:outline-ink');
  });

  it('typeCls has every §2 style', () => {
    expect(Object.keys(typeCls).sort()).toEqual(['body', 'display', 'eyebrow', 'h1', 'h2', 'h3', 'lead', 'price', 'small', 'stat']);
    expect(typeCls.display).toContain('md:text-[64px]');
    expect(typeCls.price).toContain('text-ink');
    expect(typeCls.price).not.toContain('brand');
  });
});

describe('curves kit: file layout', () => {
  it('has no component or helper file whose name differs only by case from another', () => {
    const names = readFileSync('src/components/curves/index.ts', 'utf8').match(/from '\.\/([^']+)'/g) ?? [];
    const lower = names.map((n) => n.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
  });
});
