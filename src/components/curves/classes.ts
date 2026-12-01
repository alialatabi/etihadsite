import { cn } from '@/lib/utils';

/**
 * Shared class builders of the curves kit (docs/DESIGN_SYSTEM.md §4). Plain strings, so any file can use them.
 * The file name is lower-case on purpose: on Windows a `card.ts` next to `Card.tsx` would collide.
 */

/** The 3px navy focus outline (§8). `outline-solid` is needed on shadcn parts, whose `outline-none` would hide it. */
const FOCUS = 'focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2';
const FOCUS_INK = `${FOCUS} focus-visible:outline-ink`;
const FOCUS_LIGHT = `${FOCUS} focus-visible:outline-dark-text`;

/**
 * `rounded-pill` is not a size the shadcn class merger knows, so on its own it would not replace the Button's `rounded-lg`:
 * the arbitrary twin `rounded-[999px]` makes the merge drop it (both give the same capsule).
 */
const PILL = 'rounded-pill rounded-[999px]';

/* -------------------------------------------------------------------------- */
/* Type                                                                        */
/* -------------------------------------------------------------------------- */

export const typeCls = {
  display: 'text-[34px] sm:text-5xl md:text-[64px] font-bold leading-[1.1]',
  h1: 'text-[30px] md:text-[44px] font-bold leading-[1.15]',
  h2: 'text-2xl md:text-[34px] font-bold leading-[1.2]',
  h3: 'text-lg md:text-xl font-bold leading-snug',
  lead: 'text-lg md:text-xl font-medium leading-relaxed text-ink-muted',
  body: 'text-base leading-relaxed',
  small: 'text-sm text-ink-muted',
  eyebrow: 'text-sm font-semibold text-ink-muted',
  price: 'text-[28px] md:text-[36px] font-bold leading-none text-ink',
  stat: 'text-[32px] md:text-[40px] font-bold leading-none',
} as const;

/* -------------------------------------------------------------------------- */
/* Buttons                                                                     */
/* -------------------------------------------------------------------------- */

const CTA_SIZE = {
  sm: 'h-11 px-5 text-base leading-none',
  md: 'h-12 px-7 text-[17px] leading-none',
  lg: 'h-14 w-full px-8 text-lg leading-none',
} as const;

const CTA_TONE = {
  brand: `bg-brand text-white hover:bg-brand-hover hover:text-white ${FOCUS_INK}`,
  light: `bg-white text-ink hover:bg-ground hover:text-ink ${FOCUS_LIGHT}`,
} as const;

/**
 * THE main action of a view (one per view): a capsule, 600 weight. `brand` = red pill with white text; `light` = white pill
 * with navy text, for a dark surface. For `<Link>`, `<a>`, `<button>` and the shadcn `<Button className>`
 * (it neutralises the Button's bg, border, radius, height, text colour and focus ring).
 */
export function ctaCls(size: keyof typeof CTA_SIZE = 'md', tone: keyof typeof CTA_TONE = 'brand'): string {
  return cn(
    `inline-flex items-center justify-center gap-2 whitespace-nowrap ${PILL} border-0 font-semibold`,
    'transition-[background-color,scale] duration-150 active:scale-[.98] motion-reduce:transition-none motion-reduce:active:scale-100',
    'focus-visible:ring-0 disabled:pointer-events-none disabled:opacity-60',
    CTA_SIZE[size],
    CTA_TONE[tone],
  );
}

const BTN_LAYOUT = `inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap ${PILL} px-5 text-[16px] font-semibold leading-none transition-[background-color,color,scale] duration-150 active:scale-[.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:ring-0 disabled:pointer-events-none disabled:opacity-60`;

/** Shared base of every other button (h-11 capsule, 16px semibold, navy focus outline). `outline-solid` is needed on a shadcn Button. */
export const BTN_BASE = `${BTN_LAYOUT} ${FOCUS_INK}`;

const BTN_VARIANT = {
  ink: `${BTN_BASE} bg-ink text-white hover:bg-ink-hover hover:text-white`,
  outline: `${BTN_BASE} border border-ink/15 bg-white text-ink hover:bg-ground hover:text-ink`,
  ghost: `${BTN_BASE} bg-transparent text-ink hover:bg-ground hover:text-ink`,
  danger: `${BTN_BASE} border border-brand-ink/30 bg-white text-brand-ink hover:bg-brand-tint hover:text-brand-ink`,
  onDark: `${BTN_LAYOUT} ${FOCUS_LIGHT} bg-white/12 text-white hover:bg-white/20 hover:text-white`,
} as const;

/**
 * Every button that is not the main action: `ink` solid navy, `outline` white with a hairline, `ghost` no fill,
 * `danger` white with red text (never a filled red), `onDark` for navy surfaces.
 * For `<button>`, `<Link>`, `<a>` and the shadcn `<Button className>`.
 */
export function btnCls(variant: keyof typeof BTN_VARIANT = 'ink'): string {
  return BTN_VARIANT[variant];
}

/* -------------------------------------------------------------------------- */
/* Fields                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Form pieces. `input` on Input, `select` on SelectTrigger (it overrides the frozen `h-8`), `textarea` on Textarea,
 * `label` on `<label>`, `hint` for helper text, `error` for error text (keep `role="alert"` / `aria-live` where it exists).
 */
export const fieldCls = {
  input:
    'h-12 rounded-md border-input bg-white px-4 text-[16px] md:text-[16px] text-ink placeholder:text-ink-muted focus-visible:border-ink focus-visible:ring-[3px]',
  select:
    'w-full rounded-md border-input bg-white px-4 text-[16px] text-ink data-[size=default]:h-12 focus-visible:border-ink focus-visible:ring-[3px]',
  textarea:
    'rounded-md border-input bg-white px-4 py-3 text-[16px] md:text-[16px] text-ink placeholder:text-ink-muted focus-visible:border-ink focus-visible:ring-[3px]',
  label: 'text-[15px] font-semibold leading-normal text-ink',
  hint: 'text-[14px] leading-[1.4] text-ink-muted',
  error: 'text-[14px] leading-[1.4] text-brand-ink',
} as const;

/* -------------------------------------------------------------------------- */
/* Cards, chips, choices                                                       */
/* -------------------------------------------------------------------------- */

const CARD_TONE = {
  white: 'bg-white text-ink shadow-card',
  muted: 'bg-ground text-ink',
  // No shadow, as it should be on a dark ground. On a light ground add `shadow-raised` through className (cn does not treat
  // `shadow-none` and `shadow-raised` as conflicting, so a shadow baked in here could not be removed again).
  dark: 'surface-dark',
} as const;

const CARD_SIZE = {
  sm: 'rounded-xl p-4 md:p-6',
  md: 'rounded-2xl p-6 md:p-8',
  lg: 'rounded-2xl md:rounded-3xl p-6 md:p-10',
} as const;

/** A card: `white` floats on `shadow-card`, `muted` is a panel inside a white card, `dark` is a navy surface. Includes `squircle relative`. */
export function cardCls(tone: keyof typeof CARD_TONE = 'white', size: keyof typeof CARD_SIZE = 'md'): string {
  return cn('squircle relative', CARD_TONE[tone], CARD_SIZE[size]);
}

const CHIP_TONE = {
  lime: 'bg-discount text-discount-foreground',
  muted: 'bg-ground text-ink',
  ink: 'bg-ink text-white',
  tint: 'bg-brand-tint text-brand-ink',
  success: 'bg-success/10 text-success',
  glass: 'glass',
} as const;

/** A capsule label (min 14px). `lime` is for saving only (discount, gift, free), one per view. */
export function chipCls(tone: keyof typeof CHIP_TONE = 'muted'): string {
  return cn('inline-flex items-center gap-1.5 rounded-pill px-3 py-1 text-sm font-semibold', CHIP_TONE[tone]);
}

/**
 * A radio/checkbox card: selected = 2px navy ring, unselected = 1px line ring (plus the visible check / `aria-checked`
 * state the caller already shows). Never tilted. The `label` keeps wrapping its `input`.
 */
export function choiceCls(selected: boolean): string {
  return cn(
    cardCls('white', 'sm'),
    'cursor-pointer transition-[translate,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-raised motion-reduce:transition-none motion-reduce:hover:translate-y-0',
    'has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink',
    selected ? 'ring-2 ring-ink' : 'ring-1 ring-line',
  );
}

const NOTE_TONE = {
  info: 'rounded-xl bg-ground p-4 text-sm text-ink-soft',
  // A warning that never blocks (e.g. too much text for the size): calm, navy text. Red is for errors only.
  warning: 'rounded-xl bg-ground p-4 text-sm text-ink',
  error: 'rounded-xl bg-brand-tint p-4 text-sm text-brand-ink',
  success: 'rounded-xl bg-success/10 p-4 text-sm text-success',
} as const;

/**
 * A status box (docs/DESIGN_SYSTEM.md §5): `rounded-xl p-4 text-sm`, no border. `error` red tint with red-ink text,
 * `success` green tint, `info` and `warning` the ground colour (on a ground background pass `bg-white` through `cn`).
 * Keep `role="alert"` on errors and `role="status"` on the rest; add layout (`flex items-start gap-2`) through `cn`.
 */
export function noteCls(tone: keyof typeof NOTE_TONE = 'info'): string {
  return NOTE_TONE[tone];
}

/**
 * A 44px circular icon button: `btnCls(variant)` squeezed into a `size-11` circle. For `<button>` and the shadcn
 * `<Button size="icon">`; add `shrink-0` / positioning through `cn`.
 */
export function iconBtnCls(variant: keyof typeof BTN_VARIANT = 'outline'): string {
  return cn(btnCls(variant), 'size-11 rounded-[50%] p-0');
}

/** The green WhatsApp pill used on the public site (keeps WhatsApp's own colours; navy text 9:1 on it). Size is `min-h-12 px-6`. */
export const whatsappCls = `inline-flex min-h-12 items-center justify-center gap-2 rounded-pill bg-[#25D366] px-6 text-base font-semibold text-[#052e16] ${FOCUS_INK}`;
