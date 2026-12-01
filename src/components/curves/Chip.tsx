import type { ElementType, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { chipCls } from './classes';

/** A capsule label: `chipCls(tone)` on a `span` (or `p`). Server-safe. */
export function Chip({
  tone = 'muted',
  as = 'span',
  className,
  children,
}: {
  tone?: Parameters<typeof chipCls>[0];
  as?: 'span' | 'p';
  className?: string;
  children: ReactNode;
}) {
  const Comp = as as ElementType;
  return <Comp className={cn(chipCls(tone), className)}>{children}</Comp>;
}
