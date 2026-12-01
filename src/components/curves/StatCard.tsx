import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { cardCls, typeCls } from './classes';

/** A number card: the big value, then a small grey label, centred. `white` = outer card, `muted` = inner panel. Server-safe. */
export function StatCard({
  value,
  label,
  tone = 'white',
  className,
}: {
  value: ReactNode;
  label: ReactNode;
  tone?: 'white' | 'muted';
  className?: string;
}) {
  return (
    <div className={cn(cardCls(tone, 'sm'), tone === 'white' && 'rounded-2xl', 'text-center', className)}>
      <div className={cn(typeCls.stat, 'tabular-nums')}>{value}</div>
      <p className={cn(typeCls.small, 'mt-2')}>{label}</p>
    </div>
  );
}
