import type { ElementType, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';
import { typeCls } from './classes';

/** A plain bold section heading: `md` is the `h2` type, `sm` the `h3` type. Server-safe. */
export function SectionTitle({
  as = 'h2',
  size = 'md',
  align = 'start',
  id,
  tabIndex,
  ref,
  className,
  children,
}: {
  as?: 'h2' | 'h1' | 'h3';
  size?: 'md' | 'sm';
  align?: 'start' | 'center';
  id?: string;
  tabIndex?: number;
  ref?: Ref<HTMLHeadingElement>;
  className?: string;
  children: ReactNode;
}) {
  const Comp = as as ElementType;
  return (
    <Comp
      ref={ref}
      id={id}
      tabIndex={tabIndex}
      className={cn(size === 'md' ? typeCls.h2 : typeCls.h3, align === 'center' ? 'text-center' : 'text-start', className)}
    >
      {children}
    </Comp>
  );
}
