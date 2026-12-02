# Softy design system: «الورقة، بالمنحنيات» (the paper, with curves) on the web

Source: the owner's canvas «مطبعة سوفتي — نظام التصميم المعتمد: الورقة», page «الورقة — منحنيات» (boards Curves-Rules, Curves-Post-Cards-1x1, Curves-Ad-Stickers-4x5, Curves-Story-Receipts-9x16), https://claude.ai/artifact/F1V9qxew6aFDgJoN1VBzRT. The boards are 1080px social posts; this sheet is how the system translates to the website. **It changes how the site looks, nothing else.** Wording, data, API, PDFs, print output and behaviour stay the same. It replaces the «قص ولزق» collage system (2026-11-27) completely.

## 1. The idea in one paragraph

Same Softy identity, with Apple-style product rules: soft continuous corners, a lot of space, one font in three weights, and the product as the hero. The page is a light grey ground (`#F5F5F7`) with white cards that float on a soft layered shadow. Headings are short, bold and centred over the content. One red pill button per view is the action; red text links lead to the next step. Lime is a small capsule for saving (discount first, then gift or free). Navy (dark) surfaces mark what is new or featured. Nothing is tilted, torn, taped, patterned or hand-drawn.

## 2. Tokens (`src/app/globals.css`)

### Colours: light (default)

| Token (CSS var) | Value | Tailwind | Use |
|---|---|---|---|
| `--ground` | `#F5F5F7` | `bg-ground` | page ground (= `--background`); also the muted surface inside white cards (table head, inner panels, number cards) |
| `--surface` | `#FFFFFF` | `bg-surface` / `bg-white` | cards, dialogs, inputs, header (= `--card`, `--popover`) |
| `--surface-hover` | `#EDEDF0` | `bg-surface-hover` | hover on a ground-coloured surface (row hover on white is `bg-ground`) |
| `--ink` | `#121F34` | `text-ink` `bg-ink` | text, the dark surface (= `--foreground`, `--primary`) |
| `--ink-soft` | `#3D4659` | `text-ink-soft` | secondary body text that must stay strong (8.7:1 on ground) |
| `--ink-muted` | `#6E6E73` | `text-ink-muted` | grey: explanations, labels, hints (= `--muted-foreground`) |
| `--line` | `#E3E3E8` | `border-line` | hairlines and dividers (= `--border`); never a heavy border |
| `--input` | `#86868B` | `border-input` | form field borders (3.6:1 on white, 3.3:1 on ground: the non-text 3:1 rule) |
| `--brand` | `#D01C4A` | `bg-brand` `text-brand` | THE red: the main action button and text links |
| `--brand-hover` | `#B8163F` | `bg-brand-hover` | hover / pressed main action |
| `--brand-ink` | `#B8163F` | `text-brand-ink` | error text (= `--destructive`) |
| `--brand-tint` | `#FBE4EA` | `bg-brand-tint` | error box background, the admin "new" status chip |
| `--discount` / `--discount-foreground` | `#B6FF1A` / `#121F34` | `bg-discount text-discount-foreground` | the lime capsule: discount first, then gift / free. Text on it is always navy |
| `--success` | `#166534` | `text-success` `bg-success/10` | success text, icons and the success box (7.1:1 on white, 6.1:1 on its 10% tint); WhatsApp greens stay literal |
| `--ring` | `#121F34` | ring | focus ring of shadcn parts (navy, full strength) |

### Colours: dark (navy surfaces)

Used for: the footer, featured / new things (the AI designer, the goal step on the home page), admin's dark accents. Add the class `surface-dark` (or use `Card tone="dark"`), which sets the text colour; children use these tokens.

| Token | Value | Tailwind | Use |
|---|---|---|---|
| `--dark-ground` | `#121F34` | `bg-dark-ground` | dark section / card ground (= ink) |
| `--dark-card` | `#1B2A44` | `bg-dark-card` | a card on the dark ground |
| `--dark-text` | `#F5F5F7` | `text-dark-text` | text on dark |
| `--dark-muted` | `#A1A1A6` | `text-dark-muted` | grey on dark (6.4:1 on ground, 5.6:1 on dark-card) |
| `--brand-light` | `#FF5C82` | `text-brand-light` | links and the eyebrow on dark (5.6:1 on ground, 4.9:1 on dark-card) |

The logo gradient (`#FF9A1F → #EE3A62 → #8A2B8F`) lives **only inside the logo images**; no CSS gradient anywhere (`bg-brand-gradient`, `--logo-gradient` are removed).

### Radius (continuous curve)

The ladder from the canvas is 12 · 20 · 28 · 44 and the capsule. On the web:

| Tailwind | Value | Use |
|---|---|---|
| `rounded-sm` | 8px | thumbnails, tiny inner chips |
| `rounded-md` | 12px | inputs, selects, textareas, small tiles, focus outline of small controls |
| `rounded-lg` | 14px | shadcn defaults that land here (popovers, menus) |
| `rounded-xl` | 20px | choice cards, inner panels, table frames, number cards, error/info boxes |
| `rounded-2xl` | 28px | cards (`Card`), dialogs, the builder step panel |
| `rounded-3xl` | 36px | large hero panels at `md` and up |
| `rounded-4xl` | 44px | the biggest feature panels at `lg` and up only |
| `rounded-pill` | 999px | buttons, chips, segmented controls, the stepper track |
| `rounded-[50%]` | circle | step numbers, round marks |

**Nested corners:** inner radius = outer radius − padding (a `rounded-2xl` 28px card with `p-2` 8px holds a `rounded-xl` 20px panel). Never write `rounded-full` (a test pins `rounded-full` as the *circle design result* in the team designer and AI result; it is reserved for that). No `rounded-none` / `rounded-[2px]` square corners anywhere in app code (the sheet preview SVG internals keep theirs).

`squircle` utility: `corner-shape: squircle` inside `@supports (corner-shape: squircle)`, so browsers without it keep the plain radius. `cardCls()` and `Card` include it; add it to other large rounded surfaces (dialogs, hero panels). Never on pills or circles.

### Shadows (calm depth)

| Tailwind | Value | Use |
|---|---|---|
| `shadow-card` | `0 1px 2px rgb(18 31 52 / .05), 0 12px 32px -8px rgb(18 31 52 / .10)` | every card |
| `shadow-raised` | `0 2px 4px rgb(18 31 52 / .06), 0 24px 48px -20px rgb(18 31 52 / .30)` | the product hero, dialogs, a hovered clickable card |
| `shadow-float` | `0 1px 2px rgb(18 31 52 / .06), 0 8px 24px -6px rgb(18 31 52 / .16)` | the active segment, popovers, the install prompt |

No black, hard or offset shadows; no borders thicker than 1px except the 2px selected ring and the 3px focus outline.

### Type: one font, three weights

`font-sans` = IBM Plex Sans Arabic, loaded weights 400 / 500 / 600 / 700 (`next/font` in `layout.tsx`). **No other font** (Lalezar, Rakkas, Noto Kufi, Aref Ruqaa are removed, with `font-lalezar|rakkas|kufi|marker`). Weights: headings 700, lead and explanations 500, details 400, buttons 600.

| Class string (exported as `typeCls.*`) | Size (mobile → desktop) | Use |
|---|---|---|
| `display` | `text-[34px] sm:text-5xl md:text-[64px] font-bold leading-[1.1]` | hero heading (home, how-it-works) |
| `h1` | `text-[30px] md:text-[44px] font-bold leading-[1.15]` | page heading |
| `h2` | `text-2xl md:text-[34px] font-bold leading-[1.2]` | section heading, builder step title |
| `h3` | `text-lg md:text-xl font-bold leading-snug` | card heading |
| `lead` | `text-lg md:text-xl font-medium leading-relaxed text-ink-muted` | one-line explanation under a heading |
| `body` | `text-base leading-relaxed` | running text |
| `small` | `text-sm text-ink-muted` | details, footnotes |
| `eyebrow` | `text-sm font-semibold text-ink-muted` (`text-brand-light` on dark) | short label above a heading |
| `price` | `text-[28px] md:text-[36px] font-bold leading-none text-ink` | prices and totals |
| `stat` | `text-[32px] md:text-[40px] font-bold leading-none` | big numbers in number cards |

The owner's small-text bump stays: `--text-xs` 14px, `--text-sm` 15px. Smallest text anywhere: 14px. Western digits 0-9 always (`<Ltr>`, `<Money>`, `fillLtr`).

### Spacing and layout

8px grid: paddings, gaps and section spacing are multiples of 8px (`2, 4, 6, 8, 10, 12, 16, 20, 24` in Tailwind units); 4px (`1`) only inside small controls. Page container `mx-auto max-w-6xl px-4 sm:px-6`. Sections `py-12 md:py-20`. Cards `p-6 md:p-8` (small cards `p-4 md:p-6`).

**Centred:** heroes, section headings and their lead line, empty states, the success page, the main CTA under a hero. **Start-aligned:** forms, tables, long text, admin data, card contents.

Other `:root` variables: `--header-h` (3.5rem; 4rem from `sm`: exactly the header row `h-14`/`sm:h-16`; it drives `scroll-padding-top`, the builder's sticky aside and mobile strip).

## 3. Utilities (`globals.css`, `@layer components`, so any Tailwind utility overrides them)

- `squircle` (above).
- `surface-dark`: `background: var(--dark-ground); color: var(--dark-text)`; focus outlines inside turn `--dark-text`.
- `glass`: a small translucent capsule for information on a dark surface or over a picture: `background: rgb(255 255 255 / .16); border: 1px solid rgb(255 255 255 / .35); backdrop-filter: blur(18px) saturate(180%)`, white text. **Leaf elements only**: `backdrop-filter`, like `filter`, makes an element the containing block of `position: fixed` descendants. (The old `glass` meant a white card; every old use is migrated to `Card`.)
- `glass-bar`: the header: `background: rgb(255 255 255 / .82); backdrop-filter: blur(20px) saturate(180%)` with a 1px `--line` bottom hairline. The header has no fixed descendants.
- `dashed-divider`: 2px dashed `rgb(18 31 52 / .25)` top border (the cut line from the receipt board). Use sparingly: a divider inside a card, never decoration.
- Motion: `anim-rise` (fade in + 8px rise, 0.4s ease-out; stagger with `animationDelay` in 60ms steps), clickable cards `transition-[translate,box-shadow] hover:-translate-y-0.5 hover:shadow-raised`, buttons `active:scale-[.98]`. All off under `prefers-reduced-motion` (`motion-reduce:` utilities or the media rule).
- Removed: `scrap*`, `cta`, `paper-card`, `news-lines`, `grid-paper`, `halftone`, `torn*`, `paper-drop`, `sticker-edge*`, `tape-*`, `cut-circle`, `marker-note`, `anim-slap|draw|flutter`, the body grain, `bg-brand-gradient(-cta)`, `cut-line`, the tokens `--news*` `--tape` `shadow-paper` `paper` and the fonts `font-lalezar|rakkas|kufi|marker`. They are deleted from `globals.css`, and a grep finds zero uses.

## 4. Kit (`import { … } from '@/components/curves'`; server-safe, no client JS, usable inside client components)

| Component / helper | Props | Renders |
|---|---|---|
| `ctaCls(size='md', tone='brand')` | size `sm` (h-11, header), `md` (h-12), `lg` (h-14, `w-full`, full submit); tone `brand` (red pill, white text) or `light` (white pill, navy text: the main action **on a dark surface**) | class string of THE main action of a view: capsule, 600 weight, `gap-2`, `active:scale-[.98]`, 3px navy focus outline offset 2 (`outline-solid`, so it works on the shadcn `Button` and neutralises its bg, border, radius, height). One per view |
| `btnCls(variant='ink')` | `ink` (navy pill, white text), `outline` (white pill, 1px `border-ink/15`, ink text, hover `bg-ground`), `ghost` (no fill, ink text, hover `bg-ground`), `danger` (white pill, `brand-ink` text, `border-brand-ink/30`, hover `bg-brand-tint`), `onDark` (`bg-white/12` pill with white text, on dark surfaces) | class string of every other button: `h-11`, `rounded-pill`, `px-5`, 16px semibold. `BTN_BASE` is the shared base |
| `fieldCls` | `.input`, `.select`, `.textarea`, `.label`, `.hint`, `.error` | `input`: `h-12 rounded-md border-input bg-white px-4 text-[16px]`, focus `border-ink ring-[3px] (the ring colour comes from the global `[data-slot]:focus-visible` rule: full-strength navy)`; `select` the same on SelectTrigger (overrides the frozen `h-8`); `textarea` same without the height; `label` 15px semibold ink; `hint` 14px `ink-muted`; `error` 14px `brand-ink` |
| `cardCls(tone='white', size='md')` | tone `white` (white, `shadow-card`), `muted` (`bg-ground`, no shadow: a panel inside a white card), `dark` (`surface-dark`, no shadow; on a light ground add `shadow-raised` through `className`); size `sm` (`rounded-xl p-4 md:p-6`), `md` (`rounded-2xl p-6 md:p-8`), `lg` (`rounded-2xl md:rounded-3xl p-6 md:p-10`) | class string, includes `squircle relative` |
| `chipCls(tone='muted')` | `lime` (discount / gift / free; navy text), `muted` (`bg-ground` ink text; on a ground background use `bg-white`), `ink` (navy, white text), `tint` (`bg-brand-tint text-brand-ink`: the admin "new" status, warnings), `success` (`bg-success/10 text-success`), `glass` (the `glass` utility) | capsule: `inline-flex items-center gap-1.5 rounded-pill px-3 py-1 text-sm font-semibold` (min 14px) |
| `typeCls` | `display h1 h2 h3 lead body small eyebrow price stat` | class strings of §2 type |
| `noteCls(tone='info')` | `info` (`bg-ground text-ink-soft`), `warning` (`bg-ground text-ink`: a note that warns and never blocks, e.g. too much text for the size), `error` (`bg-brand-tint text-brand-ink`), `success` (`bg-success/10 text-success`) | class string of a status box: `rounded-xl p-4 text-sm`, no border (§5). Layout goes through `cn` (`flex items-start gap-2`); on a ground background pass `bg-white`. Keep `role="alert"` on errors, `role="status"` on the rest |
| `iconBtnCls(variant='outline')` | any `btnCls` variant | a 44px circular icon button: `btnCls(variant)` + `size-11 rounded-[50%] p-0` (so it has the pill's navy focus outline). Quantity +/-, remove / replace, the install prompt close. Add `shrink-0` / positioning through `cn` |
| `whatsappCls` | (a string) | the green WhatsApp pill used on the public site (`bg-[#25D366]`, text `#052e16`, `min-h-12 px-6`, navy focus outline). Adjust size / position through `cn` (the floating button does). The admin `btn.whatsapp` is separate |
| `choiceCls(selected)` | boolean | radio/checkbox card: `cardCls('white','sm')` + `rounded-xl`; selected = `ring-2 ring-ink` (plus the existing check / `aria-checked` state), unselected = `ring-1 ring-line`, hover `shadow-raised`. Never tilted. The `label` keeps wrapping its `input` |
| `<Card>` | `as` (div section article li aside figure form), `tone`, `size`, className, rest | `cardCls` on one element |
| `<Headline>` | `as='h1'\|'h2'\|'p'`, `size='display'\|'h1'\|'h2'`, `align='center'\|'start'`, `id`, `tabIndex`, `ref`, className, children | one heading element; text is exactly its children (no splitting) |
| `<SectionTitle>` | `as='h2'\|'h1'\|'h3'`, `size='md'\|'sm'` (`h2` / `h3` type), `align='start'\|'center'`, `id`, `tabIndex`, `ref`, className, children | a plain bold heading |
| `<Eyebrow>` | `as='p'\|'span'`, `onDark?`, children | `typeCls.eyebrow` |
| `<Chip>` | `tone`, `as='span'\|'p'`, className, children | `chipCls` |
| `<PriceTag>` | `label?`, `was?` (old price when a discount applies), `children` (e.g. `<Money amount/>`), `saving?` (a node shown in a lime `Chip`), `align='start'\|'center'`, className | label (`small`), the old price struck through in `ink-muted`, the amount in `typeCls.price` (ink, never red) |
| `<StepNumber>` | `n` or `children`, `tone='ink'\|'white'\|'muted'\|'done'`, `size='md'\|'sm'\|'lg'` (36/28/44px, default `md`) | `rounded-[50%]` circle, digit in `<Ltr>`, 700; `ink` navy with white digit (current), `white` white with a 1px `line` ring (upcoming), `muted` `bg-ground`, `done` navy with a check icon (`aria-hidden`, the digit kept for screen readers via sr-only) |
| `<StatCard>` | `value` (node), `label`, `tone='white'\|'muted'`, className | number card: `rounded-xl` (inner) or `rounded-2xl` (outer), centred, `typeCls.stat` + `small` label |
| `<BrandMark>` | `size=40`, `priority`, `alt=''`, className | `public/brand/softy-mark.png` (static import), no tilt, no edge filter, `rounded-[50%]` |
| `<Wordmark>` | `tone='navy'\|'white'`, `width=160`, `priority`, `alt` (defaults to `common.brand`), className | `public/brand/softy-wordmark.png` / `softy-wordmark-white.png` (1002×279, static import) |
| `<LinkArrow>` | `href`, `onDark?`, `external?`, className, children | the secondary next-step link: red (`text-brand`, `text-brand-light` on dark) 500 weight, `ChevronLeft` after the text (`aria-hidden`), `min-h-11 inline-flex items-center gap-1`, underline on hover |

Admin pages keep using `@/components/admin/kit` (same exports and props, restyled): `AdminPageHeader` (h1 = `typeCls.h1` at `text-[28px] md:text-[34px]`, start-aligned, StatusPill stays inside `h1.parentElement`), `Panel` (white `Card`), `StatTile` (a white or dark `Card sm`, start-aligned like all admin data: label, then `typeCls.stat` value, then hint), `TableFrame` (white `rounded-xl` frame, `overflow-x-auto`, a focusable region with a 3px navy outline) / `tableCls` (head row `bg-ground text-ink-muted text-sm font-semibold`, rows separated by `border-line`, row hover `bg-ground`), `StatusPill` / `Pill` (chips: "new" = `tint` with a red dot, done = `success`, others `muted`/`ink`), `EmptyState` (centred, `BrandMark` 44, `h3` + `small`), `btn` (`btnCls`; `btn.primary` = `ctaCls('sm')` for the one primary admin action; `btn.whatsapp` keeps its green), `segment` (segmented control: track `bg-surface-hover rounded-pill p-1`, active segment `bg-white shadow-float rounded-pill`), `field` (= `fieldCls`), `InfoStrip` (`muted` card). `AdminNav`: white `glass-bar` top bar, nav items as pills (active = `ink` pill).

The shell (`src/components/shell`): `Header` (sticky `glass-bar`, `h-14 sm:h-16`; brand = `BrandMark` 32-36 + `settings.shopName` in 700 Plex, hidden under 375px so it is never cut to a stub; nav `NavLink` + `CtaLink`-style `ctaCls('sm')`; fits 360px), `Footer` (full-width `surface-dark`, `Wordmark tone="white"`, column titles 16px 700 `dark-text`, links `dark-muted` → `dark-text` on hover, hairline `border-white/10` above the bottom row), `NavLink` (ghost pill, active `bg-ground` or ink text), `CtaLink` (`ctaCls('md')` link with the left arrow), `InstallPrompt` (white `Card` with `shadow-float`, `ctaCls('sm')`).

## 5. Where things go

**Headings.** The h1 of a public page = `Headline` (`display` on heroes, `h1` on small pages), centred on heroes and the success / not-found pages. The home page keeps its `sr-only` h1 plus the decorative step cards. Admin, staff and team h1 = `AdminPageHeader` / `SectionTitle as="h1"` (start). h2 of a page section or the builder step = `SectionTitle`. h2/h3 inside a card = `typeCls.h3`.

**The product is the hero.** Design previews, sheet previews and sample stickers sit alone on a white card with space around them and `shadow-raised`; no clutter behind them.

**Light vs dark.** Light for everyday flows. Dark navy (`surface-dark` / `Card tone="dark"`) for what is new or featured: the AI designer entry, the goal card of the home steps, the footer. At most one dark feature block per view besides the footer.

### Forms, controls and states (use these, do not invent your own)

Every public Input, Textarea, SelectTrigger and Button that is not the main action takes its classes from the kit (`fieldCls.*`, `btnCls(...)`). The frozen shadcn defaults (`h-8`, transparent, `outline-none`) are 32px and break the touch-target rule.

- **Choice card** (material, shape, AI vs upload): `choiceCls(selected)`.
- **Stepper** (builder): a white `rounded-pill` track (`shadow-card`, `p-1.5`); each step a `StepNumber` (current `ink`, done `done`, upcoming `white`) with its label; the connector a 1px `bg-line` line. No dashed divider, no red.
- **Quantity / size inputs:** `fieldCls.input`, number in `<Ltr>`; +/- buttons `iconBtnCls()` (a 44px circle).
- **Dialog:** `<DialogContent className="rounded-2xl squircle shadow-raised ring-0 p-6">`, title `typeCls.h3`, centred content where short. Overlay stays the shadcn one. Where touch matters pass `showCloseButton={false}` and render a `btnCls('ghost')` close button `size-11 rounded-[50%]`.
- **Status boxes** (`noteCls(tone)`): error `rounded-xl bg-brand-tint text-brand-ink p-4`; info `rounded-xl bg-ground text-ink-soft p-4` (on a ground background: `bg-white`); warning `rounded-xl bg-ground text-ink p-4` (a note that warns and never blocks: calm, not red); success `rounded-xl bg-success/10 text-success p-4` (`--success` is `#166534`; the old `#15803d` is 4.4:1 on the tint and fails). No borders.
- **Inline text links:** `text-brand underline-offset-4 hover:underline font-medium` (red is for links: allowed). On dark: `text-brand-light`.
- **Discounted price:** `<PriceTag was={<Money .../>} saving={…}>`: the saving goes in the one lime `Chip`.
- **Tables:** `TableFrame` + `tableCls` (admin kit); public tables use the same strings.
- **Empty states, loading skeletons:** skeleton blocks `rounded-xl bg-surface-hover animate-pulse` inside a `Card`.

## 6. Rules (from Curves-Rules, translated)

1. **Continuous curve.** Every corner is soft (the radius ladder, `squircle` on large surfaces); nested corners follow inner = outer − padding. No square corners.
2. **One font, three weights.** IBM Plex Sans Arabic only: headings 700, lead 500, details 400 (buttons 600).
3. **The product is the hero.** One product (design, sheet, preview) in the middle, large, with space around it. Nothing busy behind it.
4. **Red for action, lime for saving.** Red only on the main action button (one per view) and text links. Functional exceptions, documented: error text and error boxes (`brand-ink` / `brand-tint`), the admin "new" status chip (tint + red dot). Never red headings, prices, step numbers or decorations. Documented exception (admin only): a HEAVY-user card on `/admin/designs/phones` is a solid `bg-brand` card (`CardShell` in `src/app/admin/designs/phones/parts.tsx`) so the owner sees at once who uses the AI designer a lot. It follows these rules: white text only, pure white (white on `#D01C4A` is 5.32:1; never `text-white/xx`, `ink-muted` or a tint on the red); everything the owner reads in detail or presses (counts, IP and phone lists, buttons, links) sits on a white inner panel; red is never the only signal, because the card also carries the labelled pill «استخدام عالي» and the reason in words. Documented exception to the one-red-action rule: the header's site-wide «صمّم ستيكراتك» CTA (`ctaCls('sm')`) is global navigation and does not count toward the one-red-action-per-view rule; on the builder the step's own action is the main one. Lime only as one capsule per view with navy text: discount first, then gift / free. Never lime text, never lime on large areas.
5. **Calm depth.** Layered soft shadows (`shadow-card`, `shadow-raised`, `shadow-float`) and the `glass` capsule for small information on dark or over a picture. No hard borders, no black shadows.
6. **Centred, on an 8 grid.** Heroes, section headings, their lead and the hero CTA are centred; forms, tables and long text are start-aligned. Spacing in multiples of 8px.
7. **No tilt, no decoration.** No `rotate-*`, no torn edges, tape, patterns, halftone, grain, stickers' die-cut edges, marker circles, gradients. Functional rotations (turned placements in sheet SVGs, `lucide-rotate-cw` icons, the sheet preview internals) are not decoration: keep them.
8. **Short copy** (the canvas rule «كلام قليل، بنقطة»): **not applied by the restyle** — all text comes from `src/content/ar` and is frozen. A copy change is the owner's call.
9. **Logo.** On white / light: `Wordmark tone="navy"` or `BrandMark`. On navy: `Wordmark tone="white"`. The round mark is for small corners (header, empty states, hero top) and the profile. No CSS filter on the logo.
10. **Western digits 0-9** always, in `<Ltr>`, `<Money>` or `fillLtr`.
11. **No `filter`, `backdrop-filter`, `transform`, `rotate`, `translate` or `scale` on an ancestor of a `position: fixed` element** (the WhatsApp float, InstallPrompt, dialogs): it moves the fixed element. Hover lifts (`hover:-translate-y-0.5`) only on leaf cards that contain no fixed element. A section with sticky content uses `overflow-x-clip`, never `overflow-hidden`.
12. **No horizontal scroll at 360px.** Check with the snippet in §10.
13. **The shadcn `Button` merges classes** (its `cn` drops the conflicting default `text-sm`, `h-8`, `px-2.5`, `rounded-lg`, `bg-primary`), so `<Button className={ctaCls('lg')}>` renders as the red pill. Check that the result has `text-white` (the Button's `text-primary-foreground` must not win).

## 7. Old → new (migration map)

| Old | New |
|---|---|
| `@/components/collage` | `@/components/curves` |
| `ScrapHeadline text=… red=…` | `<Headline size=…>{text}</Headline>` (no red word) |
| `SectionTitle tone=… tilt=…` | `SectionTitle` (no tone, no tilt) |
| `Scrap`, `scrapCls`, `Tape`, `Tag` | `Chip` (tone `muted`/`ink`), or plain text in `typeCls.*` |
| `Tag tone="discount"` | `Chip tone="lime"` |
| `MarkerCircle` | nothing (price in `typeCls.price`) |
| `StickerMark` | `BrandMark` (no tilt) |
| `PaperCard tone=white\|grid\|news`, `paper-card`, `glass` | `Card tone="white"` / `cardCls('white')`; grid / news → `Card tone="muted"` |
| `PriceTag marker tape tilt` | `PriceTag` (no marker / tape / tilt) |
| `StepNumber tone="red"` | `tone="ink"`; `navy` → `ink` (or `done` for completed) |
| `ctaCls(size)` (red torn scrap, Lalezar, tilted) | `ctaCls(size)` (red pill) — same name, new look |
| `btnCls('ink'\|'outline'\|'danger')` | same names, pill look; plus `ghost`, `onDark` |
| `fieldCls.*` | same names, 12px radius |
| `font-lalezar\|rakkas\|kufi\|marker`, `font-black` | `font-bold` (headings) / `font-semibold` (buttons) |
| `-rotate-*`, `rotate-*` (decorative), `TILT`, `tilt=` | removed |
| `rounded-[2px]`, `rounded-none`, `rounded-sm` on cards | `rounded-md` (controls) / `rounded-xl` (panels) / `rounded-2xl` (cards) |
| `rounded-full` (pills, badges) | `rounded-pill` (except the circle design result) |
| `shadow-paper` | `shadow-card` |
| `bg-news`, `bg-news-light`, `bg-news-dark` | `bg-ground` (inside white) / `bg-surface-hover` |
| `bg-paper` / `text-paper` on navy | `text-dark-text` (the `paper` alias is deleted) |
| `border-dashed` 3px dividers, `cut-line`, `dashed-divider` | `border-line` hairline, or `dashed-divider` (new: 2px, light) inside cards only |
| `bg-tape`, `tape-strip`, `tape-clear` | removed |
| `text-brand` on headings / prices | `text-ink` |
| `scrap scrap-navy` sections | `surface-dark` |

## 8. Accessibility

- **Contrast is AA** (4.5:1; 3:1 for 24px+, or 18.66px+ bold). Measured pairs: ink on ground 15.2, on white 16.5, on surface-hover 14.1; `ink-muted #6E6E73` on ground 4.66, on white 5.07 (never under 14px); ink-soft on ground 8.7, on surface-hover 8.1; red `#D01C4A` on ground 4.89, on white 5.32; white on red 5.32; white on `brand-hover` 6.51; brand-ink on white 6.51, on brand-tint 5.39; navy on lime 13.6; dark-text on navy 15.2, on dark-card 13.2; dark-muted on navy 6.42, on dark-card 5.59; brand-light on navy 5.59, on dark-card 4.86; success `#166534` on white 7.13, on its 10% tint 6.14. **Fails:** `ink-muted` on `surface-hover #EDEDF0` (4.34): use ink-soft there.
- **Non-text contrast 3:1:** input borders `--input #86868B` (3.6:1 on white); the selected choice ring is navy 2px; unselected cards rely on their shadow plus the 1px `line` ring and a visible radio/check icon.
- **Focus is always visible.** 3px navy outline, offset 2px (`outline-solid outline-[3px] outline-offset-2 outline-ink`), following the border radius; on dark surfaces `outline-dark-text`. shadcn parts: an unlayered `[data-slot]:focus-visible` rule sets their ring to full-strength navy. `outline-solid` is required whenever the element also carries `outline-none` (every shadcn part does). Never `outline-none` without a replacement, except programmatic-focus headings that already have it (the builder h2, TextReview h3, TeamDesigner h2).
- **Touch targets are at least 44px** (`min-h-11`, `size-11`), including the header logo link and the footer links.
- **Decorations** are `aria-hidden`; `BrandMark` has `alt=""` unless it is the only content of a link (then the link keeps its `aria-label`).
- **Reduced motion:** `anim-rise`, hover lifts and press scale are off.

## 9. Do not break (tests select on these)

- Every visible string comes from `src/content/ar` (frozen). No text is split, added or removed; `textContent` of headings stays the same.
- Keep every `id`, `data-*`, `aria-*`, `role`, `name`, `htmlFor` and `tabIndex`, element types (h1/h2/h3/li/aside/label/fieldset/dl), and the order of headings. Add no new `aside`, `li`, `h1`-`h3`, `role="status"`/`role="alert"`, `tabindex` or `alt=""` inside builder steps.
- The home page has exactly one h1: `builder.hero.flow.join(' ← ')`.
- `AdminPageHeader`: the StatusPill stays inside `h1.parentElement`.
- `<p role="status" class="sr-only">` (DesignStep, DetailsStep `#submit-status`): keep those class strings exactly.
- TeamDesigner render: `rounded-full` only on the circle result, never in a rectangle result (tests/unit/team/team-designer-markup.test.ts); no `left`/`right` word in any class (this includes SizeFields, TextReview, AiProgress); `<h2 id="team-shape"`: `id` stays the first prop, before `className`. AiProgress: no `left`/`right` anywhere, and the `style="width:N%"` stays.
- `team/login`: the outer div's class starts `flex min-h-[60vh]` and keeps `px-4`.
- Material cards: `label` wraps `input[name=material]`. `#qty-result`, `#stickers-input`, `#size-width`, `#design-file`, `#ai-idea`, `li[data-card]`, `data-receipt-*`, `aside li`, `svg use`, `data-mark` all stay.
- Labels counted by tests (`>{cutOut}<`, `role="alert"` counts, `aria-pressed` counts): no duplicates.
- Do not touch: `Money`, `Ltr`, `fill-ltr` (pinned), `manifest.ts` (golden: it still says `theme_color #d01c4a`, `background_color #fdfbfa`; changing it is an owner decision), `src/components/ui/*`, the SVG internals of the sheet previews, `src/lib/layout/*`, `src/lib/pdf/*`.
- A unit test that pins the *old look* (a class string such as `paper-card`, `rotate:-10deg`, `sticker-edge-sm`, `scrap`) is updated to pin the new look in the same commit; a test that pins *behaviour* (text, ids, roles, counts, links) must pass unchanged.

## 10. Before you report

```
pnpm typecheck
pnpm lint:rtl
pnpm eslint <your files>
CI=1 pnpm vitest run tests/unit/components tests/unit/team tests/unit/pages tests/unit/admin tests/unit/builder
```
The full `CI=1 pnpm check` runs once at the end. Look at your pages at 390px and 1280px (`pnpm dev -p <free port>`, never 3000). Check for overflow with:
`[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left<-1}).filter(e=>!e.closest('[aria-hidden="true"]'))`
It must return nothing. Tab through every control and check the focus is visible. Never use the words left or right in a class or style; use logical utilities. Grep your files for the removed names in §3 and §7: zero hits.
