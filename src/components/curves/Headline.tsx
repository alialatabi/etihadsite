import type { ElementType, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';
import { typeCls } from './classes';

/** The heading of a public page. The text is exactly its children (never split). Server-safe. */
export function Headline({
  as = 'h1',
  size = 'display',
  align = 'center',
  id,
  tabIndex,
  ref,
  className,
  children,
}: {
  as?: 'h1' | 'h2' | 'p';
  size?: 'display' | 'h1' | 'h2';
  align?: 'center' | 'start';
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
      className={cn(typeCls[size], 'text-balance', align === 'center' ? 'text-center' : 'text-start', className)}
    >
      {children}
    </Comp>
  );
}
