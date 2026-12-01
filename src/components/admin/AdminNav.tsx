'use client';

import Link, { useLinkStatus } from 'next/link';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Ltr } from '@/components/Ltr';
import { admin } from '@/content/ar';
import { accounts } from '@/content/ar/accounts';

type Item = { href: string; label: string; match: (path: string) => boolean; badge?: number };

const under = (prefix: string) => (path: string) => path === prefix || path.startsWith(`${prefix}/`);

/**
 * Pending cue for a nav pill: while its navigation is in flight, a faint pulse over the pill.
 * Absolutely positioned and text-less, so nothing shifts; `motion-safe:` keeps reduced-motion users still.
 * Must sit inside the pill's <Link> (useLinkStatus reads that link).
 */
export function NavPending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-pill bg-current/15 motion-safe:animate-pulse" />
  ) : null;
}

/**
 * Admin top-bar navigation (client island: needs the current path for the active pill).
 * Orders is active on `/admin` and `/admin/orders/*`; every other pill on its own prefix.
 * `designAlerts` is the number shown on the Designs pill (hidden when 0).
 */
export function AdminNav({ designAlerts = 0, className }: { designAlerts?: number; className?: string }) {
  const pathname = usePathname() ?? '';
  const navRef = useRef<HTMLElement>(null);
  // On phones the pill row scrolls sideways: bring the active pill into view.
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [pathname]);
  const items: Item[] = [
    { href: '/admin', label: admin.nav.orders, match: (p) => p === '/admin' || under('/admin/orders')(p) },
    { href: '/admin/stats', label: admin.nav.stats, match: under('/admin/stats') },
    { href: '/admin/accounts', label: accounts.nav, match: under('/admin/accounts') },
    { href: '/admin/customers', label: admin.nav.customers, match: under('/admin/customers') },
    {
      href: '/admin/designs',
      label: admin.nav.designs,
      match: (p) => under('/admin/designs')(p) && !under('/admin/designs/phones')(p),
      badge: designAlerts,
    },
    { href: '/admin/designs/phones', label: admin.nav.phones, match: under('/admin/designs/phones') },
    { href: '/admin/staff', label: admin.staff.nav, match: under('/admin/staff') },
    { href: '/admin/settings', label: admin.nav.settings, match: under('/admin/settings') },
  ];
  return (
    <nav ref={navRef} aria-label={admin.title} className={className}>
      <ul className="flex w-max items-center gap-1">
        {items.map((item) => {
          const active = item.match(pathname);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                onFocus={(e) => e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' })}
                className={
                  'relative inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-pill px-4 text-[15px] transition-colors focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink ' +
                  (active ? 'bg-ink font-semibold text-white' : 'font-medium text-ink-soft hover:bg-ground')
                }
              >
                {item.label}
                {item.badge && item.badge > 0 ? (
                  <span className="rounded-pill bg-brand-tint px-2 text-[14px] font-semibold leading-6 text-brand-ink">
                    <Ltr>{item.badge}</Ltr>
                  </span>
                ) : null}
                <NavPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
