import Link from 'next/link';
import { Phone } from 'lucide-react';
import { common, pages } from '@/content/ar';
import { Wordmark } from '@/components/curves';
import { Ltr } from '@/components/Ltr';
import type { ShopSettings } from '@/lib/types';

const LINK =
  'inline-flex min-h-11 items-center rounded-md underline-offset-4 transition-colors hover:text-dark-text hover:underline focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-dark-text';
const TITLE = 'text-base font-bold leading-tight text-dark-text';

/**
 * Site footer (Server Component): a full-width navy surface. Brand, hours, contact, links, files notice.
 */
export function Footer({ settings }: { settings: ShopSettings }) {
  const year = new Date().getFullYear();
  return (
    <footer data-site-footer className="surface-dark mt-16">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-1">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-md focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-dark-text"
          >
            <Wordmark tone="white" width={150} alt={settings.shopName} />
          </Link>
          <p className="mt-3 text-dark-muted">{settings.tagline}</p>
          <p className="mt-1 text-dark-muted">{settings.area}</p>
        </div>

        <div>
          <h2 className={TITLE}>{common.footer.hours}</h2>
          <p className="mt-3 leading-7 text-dark-muted">{settings.hours}</p>
        </div>

        <div>
          <h2 className={TITLE}>{common.footer.contact}</h2>
          <ul className="mt-3 text-dark-muted">
            {settings.phone ? (
              <li className="flex items-center gap-2">
                <Phone className="size-4 shrink-0" aria-hidden />
                <a href={`tel:${settings.phone.replace(/[^\d+]/g, '')}`} className={LINK}>
                  <Ltr>{settings.phone}</Ltr>
                </a>
              </li>
            ) : null}
          </ul>
        </div>

        <div>
          <h2 className={TITLE}>{pages.shell.footerLinks}</h2>
          <ul className="mt-3 text-dark-muted">
            <li>
              <Link href="/" className={LINK}>
                {common.nav.home}
              </Link>
            </li>
            <li>
              <Link href="/how-it-works" className={LINK}>
                {common.nav.howItWorks}
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-4 text-center text-sm text-dark-muted sm:flex-row sm:px-6 sm:text-start">
          <p>{common.footer.filesNotice}</p>
          <p>
            {settings.shopName} © <Ltr>{year}</Ltr> · {common.footer.rights}
          </p>
        </div>
      </div>
    </footer>
  );
}
