import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Ltr } from '@/components/Ltr';
import { btn } from '@/components/admin/kit';
import { admin, fill } from '@/content/ar';
import { ordersList } from '@/content/ar/orders-list';
import { phonesList } from '@/content/ar/phones-list';
import { phonesHref, type PhonesEcho } from '../phones-params';

/**
 * Previous / next links and «page / pages» under the phones list. Every link keeps the view and every filter; "next"
 * points LEFT and "previous" RIGHT (RTL). Plain links with prefetch off: the page is dynamic. Nothing for one page.
 */
export function PhonesPager({ echo, page, pages }: { echo: PhonesEcho; page: number; pages: number }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={phonesList.pager} className="flex items-center justify-between gap-4">
      {page > 1 ? (
        <Link href={phonesHref(echo, { page: page - 1 })} prefetch={false} className={btn.outline}>
          <ArrowRight aria-hidden className="size-5" />
          {admin.designs.prev}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-[15px] font-medium text-ink-muted">
        <span aria-hidden="true">
          <Ltr>
            {page} / {pages}
          </Ltr>
        </span>
        <span className="sr-only">{fill(ordersList.pageOf, { page, pages })}</span>
      </p>
      {page < pages ? (
        <Link href={phonesHref(echo, { page: page + 1 })} prefetch={false} className={btn.outline}>
          {admin.designs.next}
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
