import type { ComponentPropsWithoutRef, ElementType, Ref } from 'react';
import { cn } from '@/lib/utils';
import { cardCls } from './classes';

type CardProps = Omit<ComponentPropsWithoutRef<'div'>, 'className'> & {
  as?: 'div' | 'section' | 'article' | 'li' | 'aside' | 'figure' | 'form';
  tone?: Parameters<typeof cardCls>[0];
  size?: Parameters<typeof cardCls>[1];
  className?: string;
  ref?: Ref<HTMLElement>;
  /** A server action or URL, when `as="form"`. */
  action?: string | ((formData: FormData) => void | Promise<void>);
};

/** `cardCls` on one element. Server-safe; extra props (id, aria-*, data-*, role, tabIndex) go to the element. */
export function Card({ as = 'div', tone = 'white', size = 'md', className, ref, ...rest }: CardProps) {
  const Comp = as as ElementType;
  return <Comp ref={ref} className={cn(cardCls(tone, size), className)} {...rest} />;
}
