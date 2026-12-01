import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Chip } from './Chip';
import { typeCls } from './classes';

/**
 * A price: small label, the old price struck through when a discount applies, the amount (ink, never red),
 * and the saving in the one lime capsule. Server-safe.
 */
export function PriceTag({
  label,
  was,
  children,
  saving,
  align = 'start',
  className,
}: {
  label?: ReactNode;
  /** The old price when a discount applies. */
  was?: ReactNode;
  /** The amount, e.g. `<Money/>`. */
  children: ReactNode;
  /** A node shown in a lime `Chip` (e.g. the discount text). */
  saving?: ReactNode;
  align?: 'start' | 'center';
  className?: string;
}) {
  return (
    <div className={cn('inline-flex flex-col gap-1', align === 'center' ? 'items-center text-center' : 'items-start text-start', className)}>
      {label ? <span className={typeCls.small}>{label}</span> : null}
      {was ? <s className="text-base font-medium text-ink-muted">{was}</s> : null}
      <span className={typeCls.price}>{children}</span>
      {saving ? <Chip tone="lime">{saving}</Chip> : null}
    </div>
  );
}
