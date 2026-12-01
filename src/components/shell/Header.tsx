import Link from 'next/link';
import { common, pages } from '@/content/ar';
import { BrandMark, ctaCls } from '@/components/curves';
import { cn } from '@/lib/utils';
import type { ShopSettings } from '@/lib/types';
import { NavLink } from './NavLink';

/**
 * Site header (Server Component): a sticky translucent bar with a hairline, h-14 (h-16 from sm: keep --header-h in globals.css in step).
 * It has no fixed descendants. Only NavLink is a client island. Rendered in app/layout.tsx with the current settings.
 */
export function Header({ settings }: { settings: ShopSettings }) {
  return (
    <header data-site-header className="glass-bar sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6">
        <Link
          href="/"
          aria-label={pages.shell.homeAria}
          className="flex min-h-11 min-w-11 shrink items-center justify-center gap-1.5 rounded-md focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink sm:gap-3"
        >
          <BrandMark size={36} priority className="size-8 shrink-0 sm:size-9" />
          {/* Under 375px the name would be cut to a stub: the mark alone shows, the link keeps its aria-label. */}
          <span className="hidden min-w-0 truncate text-[15px] font-bold leading-none text-ink min-[375px]:inline sm:text-xl">{settings.shopName}</span>
        </Link>

        <nav aria-label={pages.shell.menuLabel} className="flex items-center gap-1 sm:gap-3">
          <NavLink href="/how-it-works" className="whitespace-nowrap">
            {common.nav.howItWorks}
          </NavLink>
          <Link href="/#builder" className={cn(ctaCls('sm'), 'px-3 text-[15px] leading-none sm:px-5 sm:text-base')}>
            {common.nav.start}
          </Link>
        </nav>
      </div>
    </header>
  );
}
