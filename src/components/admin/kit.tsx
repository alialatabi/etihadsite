import type { ComponentType, ReactNode, SVGProps } from 'react';
import { Check } from 'lucide-react';
import { order } from '@/content/ar';
import { BTN_BASE, BrandMark, btnCls, cardCls, ctaCls, fieldCls, typeCls } from '@/components/curves';
import { cn } from '@/lib/utils';
import type { OrderStatus } from '@/lib/types';

/**
 * Softy admin kit: the only styling vocabulary admin pages import (server-safe, no client code).
 * Softy «الورقة، بالمنحنيات» curves system (docs/DESIGN_SYSTEM.md): white rounded cards on a soft shadow over the
 * light ground, navy ink, red for the ONE primary action per screen, calm capsules for statuses.
 * Lime is for discounts only.
 */

/** Joins truthy class strings (tiny local helper). */
function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/** A lucide-style icon component (outline, takes className/size props). */
export type KitIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number | string }>;

/* -------------------------------------------------------------------------- */
/* Page header                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Page header: `<h1>` in the page-title style, optional description, `actions` at the end.
 * `children` render in the SAME wrapper as the `<h1>` (e.g. a StatusPill beside the order number),
 * so `h1.parentElement` contains them.
 */
export function AdminPageHeader({
  title,
  description,
  actions,
  children,
  className,
}: {
  /** Heading content (a string, or `<Ltr>` for ids). */
  title: ReactNode;
  /** Secondary line under the title (16px, ink-muted). */
  description?: ReactNode;
  /** Buttons/links at the end of the header. */
  actions?: ReactNode;
  /** Rendered inside the same flex row as the h1 (after it). */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx('mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3', className)}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className={cn(typeCls.h1, 'text-[28px] leading-[1.15] md:text-[34px]')}>{title}</h1>
          {children}
        </div>
        {description ? <p className="mt-2 text-[16px] leading-[1.7] text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Panel                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * White card on the calm shadow. Optional header row: `<h2>` title (card heading), description (15px), `actions` at the end.
 * `bodyClassName` is appended to the body wrapper `p-6` (use `!p-0` to drop the padding, e.g. for a table inside).
 */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  as: Tag = 'section',
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Extra classes for the body wrapper (default padding is `p-6`). */
  bodyClassName?: string;
  /** Root element, default `section`. */
  as?: 'section' | 'div' | 'article' | 'aside';
}) {
  const hasHeader = Boolean(title || description || actions);
  return (
    <Tag className={cn(cardCls('white', 'sm'), 'rounded-2xl p-0 md:p-0', className)}>
      {hasHeader ? (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-6 pt-6">
          <div className="min-w-0">
            {title ? <h2 className={typeCls.h3}>{title}</h2> : null}
            {description ? <p className="mt-1 text-[15px] leading-normal text-ink-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children !== undefined && children !== null ? <div className={cx('p-6', bodyClassName)}>{children}</div> : null}
    </Tag>
  );
}

/* -------------------------------------------------------------------------- */
/* StatTile                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * One KPI: small label, big tabular value, optional hint (start-aligned, admin data). `tone="ink"` is the dark tile
 * (use for the single most important KPI). Never red.
 */
export function StatTile({
  label,
  value,
  hint,
  tone = 'default',
  className,
}: {
  label: ReactNode;
  /** The number or short value (wrap digits in `<Ltr>`/`<Money>` yourself if mixed with text). */
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'ink';
  className?: string;
}) {
  const ink = tone === 'ink';
  return (
    <div className={cn(cardCls(ink ? 'dark' : 'white', 'sm'), ink && 'shadow-raised', 'rounded-2xl', className)}>
      <p className={cx('text-[14px] font-semibold leading-[1.4]', ink ? 'text-dark-muted' : 'text-ink-muted')}>{label}</p>
      <p className={cn(typeCls.stat, 'mt-2 tabular-nums')}>{value}</p>
      {hint ? <p className={cx('mt-2 text-[14px] leading-[1.4]', ink ? 'text-dark-muted' : 'text-ink-muted')}>{hint}</p> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tables                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * White rounded scrollable box for a shadcn `<Table>`: wide tables scroll inside it, never the page.
 * `label` becomes the accessible name of the scroll region (keyboard users can scroll it).
 */
export function TableFrame({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div
      className={cx(
        'overflow-x-auto rounded-xl bg-white shadow-card [&_[data-slot=table-container]]:overflow-visible focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink',
        className,
      )}
      {...(label ? { role: 'region', 'aria-label': label, tabIndex: 0 } : {})}
    >
      {children}
    </div>
  );
}

/**
 * Class strings for the shadcn Table parts:
 * `TableHead className={tableCls.head}`, `TableRow className={tableCls.row}`,
 * `TableCell className={tableCls.cell}`, numeric cells add `tableCls.num`.
 */
export const tableCls = {
  head: 'h-11 bg-ground px-4 text-sm font-semibold text-ink-muted whitespace-nowrap',
  row: 'border-line hover:bg-ground',
  cell: 'px-4 py-3 text-[15px] align-middle',
  num: 'tabular-nums whitespace-nowrap',
} as const;

/* -------------------------------------------------------------------------- */
/* Pills                                                                       */
/* -------------------------------------------------------------------------- */

const PILL_BASE = 'inline-flex items-center whitespace-nowrap rounded-pill px-3 py-1 text-[14px] font-semibold leading-[1.4]';

const STATUS_TONE: Record<OrderStatus, { box: string; dot: string }> = {
  new: { box: 'bg-brand-tint text-brand-ink', dot: 'bg-brand' },
  printing: { box: 'bg-ink text-white', dot: 'bg-white' },
  done: { box: 'bg-success/10 text-success', dot: 'bg-success' },
  cancelled: { box: 'bg-surface-hover text-ink-soft', dot: 'bg-ink/40' },
};

/** Order status pill: coloured dot + the `order.status[status]` label. */
export function StatusPill({ status, className }: { status: OrderStatus; className?: string }) {
  const tone = STATUS_TONE[status];
  return (
    <span className={cx(PILL_BASE, 'gap-2', tone.box, className)}>
      <span aria-hidden className={cx('size-2 shrink-0 rounded-[50%]', tone.dot)} />
      {order.status[status]}
    </span>
  );
}

/** Tones of the generic {@link Pill}. `discount` (lime) is ONLY for a discount/saving. */
export type PillTone = 'neutral' | 'info' | 'warn' | 'ok' | 'discount';

const PILL_TONE: Record<PillTone, string> = {
  neutral: 'bg-white text-ink ring-1 ring-line',
  info: 'bg-ground text-ink',
  warn: 'bg-brand-tint text-brand-ink',
  ok: 'bg-success/10 text-success',
  discount: 'bg-discount text-discount-foreground',
};

/**
 * Small capsule for non-order-status facts (Telegram sent/failed/skipped, opted in, blocked, alerts).
 * `ok` shows a check icon. Do not use `discount` for success/done.
 */
export function Pill({ tone = 'neutral', children, className }: { tone?: PillTone; children: ReactNode; className?: string }) {
  return (
    <span className={cx(PILL_BASE, 'gap-1.5', PILL_TONE[tone], className)}>
      {tone === 'ok' ? <Check aria-hidden className="size-4 shrink-0" /> : null}
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Empty state                                                                 */
/* -------------------------------------------------------------------------- */

/** Centred empty box: the round mark (or the `icon` you pass in a grey circle), a heading, optional explanation/children. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon?: KitIcon;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(cardCls('white', 'md'), 'flex flex-col items-center gap-3 py-12 text-center md:py-12', className)}>
      {Icon ? (
        <span className="grid size-11 place-items-center rounded-[50%] bg-ground">
          <Icon aria-hidden className="size-6 text-ink-muted" />
        </span>
      ) : (
        <BrandMark size={44} />
      )}
      <p className={typeCls.h3}>{title}</p>
      {children ? <div className={cn(typeCls.small, 'max-w-md')}>{children}</div> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Buttons                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Class strings for buttons, usable on the shadcn `Button` (`className={btn.primary}`),
 * on `<a>`/`<Link>`, or on a plain `<button>`. All are capsules, 44px tall (the primary one `ctaCls('sm')`).
 * `primary` = the ONE red action per screen. `danger` is an outline, never a filled red.
 * `whatsapp` only for WhatsApp.
 */
export const btn = {
  primary: ctaCls('sm'),
  ink: btnCls('ink'),
  outline: btnCls('outline'),
  ghost: btnCls('ghost'),
  danger: btnCls('danger'),
  whatsapp: `${BTN_BASE} bg-[#25d366] text-[#052e16] hover:bg-[#20bd5a]`,
} as const;

/** Track for a group of {@link segment} controls: a grey capsule they sit in. */
export const segmentTrack = 'inline-flex flex-wrap items-center gap-1 rounded-pill bg-surface-hover p-1';

/**
 * Segmented-control class for filters/range controls: selected = white capsule on a soft shadow + semibold,
 * unselected = plain text. Put them in a `segmentTrack` wrapper; pair with `aria-current`/`aria-pressed` on the element.
 */
export function segment(selected: boolean): string {
  return cx(
    'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-pill px-4 text-[15px] transition-colors focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink',
    selected ? 'bg-white font-semibold text-ink shadow-float' : 'font-medium text-ink-soft hover:bg-white/60',
  );
}

/* -------------------------------------------------------------------------- */
/* Form fields                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Class strings for form pieces: `field.input` on Input/SelectTrigger/Textarea,
 * `field.label` on `<label>`, `field.hint` for helper text, `field.error` for error text
 * (keep `role="alert"` / `aria-live` where it already exists).
 */
export const field = fieldCls;

/**
 * Info box for notices such as "list capped". White with a hairline, because it normally sits straight on the page ground
 * (§5: an info box on a ground background uses `bg-white`). Inside a white Panel pass `className="bg-ground ring-0"`.
 */
export function InfoStrip({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('squircle rounded-xl bg-white px-4 py-3 text-[15px] leading-normal text-ink-soft ring-1 ring-line', className)}>{children}</div>;
}
