'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** The only client component in the shell: marks the current page's link (a ghost capsule; the current one is filled). */
export function NavLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href;
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      // Plain join, not cn(): keeps this client island tiny, and these classes never conflict.
      className={[
        'inline-flex min-h-11 items-center rounded-pill px-2 text-[14px] transition-colors hover:bg-ground hover:text-ink focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink sm:px-4 sm:text-[15px]',
        active ? 'bg-ground font-semibold text-ink' : 'font-medium text-ink-soft',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </Link>
  );
}
