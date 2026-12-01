import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The secondary next-step link: red text (light red on a dark surface) with a chevron that points forward in RTL.
 * Internal hrefs use next/link; `external` opens a new tab. Server-safe.
 */
export function LinkArrow({
  href,
  onDark,
  external,
  className,
  children,
}: {
  href: string;
  onDark?: boolean;
  external?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const cls = cn(
    'inline-flex min-h-11 items-center gap-1 rounded-md font-medium underline-offset-4 hover:underline',
    'focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2',
    onDark ? 'text-brand-light focus-visible:outline-dark-text' : 'text-brand focus-visible:outline-ink',
    className,
  );
  const content = (
    <>
      {children}
      <ChevronLeft aria-hidden className="size-5 shrink-0" />
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener" className={cls}>
      {content}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {content}
    </Link>
  );
}
