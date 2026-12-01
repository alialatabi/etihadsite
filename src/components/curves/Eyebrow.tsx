import type { ElementType, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { typeCls } from './classes';

/** A short label above a heading (grey; `text-brand-light` on a dark surface). Server-safe. */
export function Eyebrow({
  as = 'p',
  onDark,
  className,
  children,
}: {
  as?: 'p' | 'span';
  onDark?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const Comp = as as ElementType;
  return <Comp className={cn(typeCls.eyebrow, onDark && 'text-brand-light', className)}>{children}</Comp>;
}
