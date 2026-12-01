import Link from 'next/link';
import { Download, Phone } from 'lucide-react';
import { SheetPdfPreview } from '@/components/admin/SheetPdfPreview';
import { InfoStrip, StatusPill, btn } from '@/components/admin/kit';
import { cardCls, typeCls } from '@/components/curves';
import { Ltr } from '@/components/Ltr';
import { Money } from '@/components/Money';
import { admin, common, fill } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import { shapeLabel, sizeLabel } from '@/lib/order-text';
import { count } from '@/lib/plural';
import type { OrderRecord } from '@/lib/types';
import { cn } from '@/lib/utils';
import { formatBaghdad, orderPriceView, telegramLabel } from '../_lib';
import { OrderStatusControl } from './OrderStatusControl';
import { TelegramCell, TelegramSentMark } from './TelegramCell';
import { WhatsappButton } from './WhatsappPicker';

const c = admin.orders;

const FOCUS = 'focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink';

/** A group inside the card: a quiet panel on the card's white. */
const PANEL = 'squircle rounded-xl bg-ground p-4';

function Fact({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', wide && 'col-span-2')}>
      <dt className="text-[14px] leading-[1.4] text-ink-muted">{label}</dt>
      <dd className="break-words text-[15px] font-medium leading-normal text-ink">{children}</dd>
    </div>
  );
}

/**
 * One order of the orders list. A plain server component with no hooks and no async work (the page
 * decides `pdfPurged`), so a list of 1000 stays cheap: the only client parts are small buttons and
 * the preview, which loads when the card nears the viewport and not at all for a purged order.
 * The facts and the small preview (120 CSS px, at the inline end) share ONE panel so the card stays short; every
 * action of the order sits under it. `data-order-id` lets the notice above the list know which card held focus.
 * No red button here: `btn.primary` is the one
 * red action of a view and /admin has none.
 */
export function OrderCard({ o, pdfPurged, listQuery = '' }: { o: OrderRecord; pdfPurged: boolean; listQuery?: string }) {
  const pv = orderPriceView(o);
  // The order page's back link returns to this very list (page, chip, search, filters): `listQuery` is its query string.
  const orderHref = listQuery ? `/admin/orders/${o.orderId}?back=${encodeURIComponent(listQuery)}` : `/admin/orders/${o.orderId}`;
  const phone = o.customer.phone;

  return (
    <article data-order-id={o.orderId} className={cn(cardCls('white', 'sm'), 'flex h-full flex-col gap-4')}>
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className={cn(typeCls.h3, 'min-w-0')}>
          <Link
            href={orderHref}
            className={cn('inline-flex min-h-11 items-center underline-offset-4 hover:text-brand-ink hover:underline', FOCUS)}
          >
            <Ltr>{o.displayNo}</Ltr>
          </Link>
        </h2>
        <StatusPill status={o.status} />
        <p className="w-full text-[14px] leading-[1.4] tabular-nums text-ink-muted">{formatBaghdad(o.createdAt)}</p>
      </header>

      <div className="flex flex-col">
        <p className="break-words text-[16px] font-semibold leading-normal text-ink">{o.customer.name || c.noName}</p>
        <a
          href={`tel:+${phone}`}
          className={cn('inline-flex min-h-11 items-center self-start font-medium text-ink underline-offset-4 hover:underline', FOCUS)}
        >
          <Ltr>+{phone}</Ltr>
        </a>
        <p className="break-words text-[14px] leading-[1.4] text-ink-soft">{o.customer.governorate}</p>
      </div>

      <div className={cn(PANEL, 'p-3 sm:p-4', pdfPurged ? 'flex flex-col gap-3' : 'flex items-start gap-3')}>
        <dl className={cn('min-w-0', pdfPurged ? 'grid grid-cols-2 gap-x-4 gap-y-3' : 'flex flex-1 flex-col gap-3')}>
          <Fact label={c.columns.spec} wide>
            {shapeLabel(o.spec.shape, o.spec.corners)} ·{' '}
            {o.designs ? (
              <>
                <Ltr>{o.designs.length}</Ltr> {count(o.designs.length, common.plural.design)}
              </>
            ) : (
              // One block: the size moves to the next line whole instead of breaking between its width and its height.
              <Ltr className="inline-block">{sizeLabel(o.spec.widthUm, o.spec.heightUm)}</Ltr>
            )}
          </Fact>
          <Fact label={c.columns.sheets}>{pv.sheets === null ? c.missing : <Ltr>{pv.sheets}</Ltr>}</Fact>
          <Fact label={c.columns.material}>{pv.material ? common.materials[pv.material] : c.missing}</Fact>
          <Fact label={c.columns.total} wide>
            <span className="font-bold">{pv.totalIqd === null ? c.missing : <Money amount={pv.totalIqd} />}</span>
          </Fact>
        </dl>
        {pdfPurged ? (
          <InfoStrip className="bg-white ring-0">{c.pdfPurged}</InfoStrip>
        ) : (
          // The number link in the header is the accessible one; this is a bigger click target.
          <Link href={orderHref} tabIndex={-1} aria-hidden="true" className="block w-[120px] max-w-[120px] shrink-0">
            <SheetPdfPreview orderId={o.orderId} displayNo={o.displayNo} variant="card" />
          </Link>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <WhatsappButton order={{ phone, name: o.customer.name, orderNo: o.displayNo, totalIqd: pv.totalIqd }} />
        <div className="grid grid-cols-2 gap-2">
          <a href={`tel:+${phone}`} className={cn(btn.outline, 'min-w-0')}>
            <Phone aria-hidden className="size-5 shrink-0" />
            {c.call}
          </a>
          <Link href={orderHref} className={cn(btn.outline, 'min-w-0')}>
            {whatsapp.details}
          </Link>
        </div>
        {pdfPurged ? null : (
          <a href={`/api/admin/files/${o.orderId}/pdf`} className={cn(btn.outline, 'w-full')}>
            <Download aria-hidden className="size-5 shrink-0" />
            {c.downloadPdf}
          </a>
        )}
        {o.designs ? (
          o.designs.map((_, i) => (
            <a key={i} href={`/api/admin/files/${o.orderId}/design-${i + 1}`} className={cn(btn.outline, 'w-full')}>
              <Download aria-hidden className="size-5 shrink-0" />
              {fill(admin.detail.downloadDesignN, { n: i + 1 })}
            </a>
          ))
        ) : (
          <a href={`/api/admin/files/${o.orderId}/design`} className={cn(btn.outline, 'w-full')}>
            <Download aria-hidden className="size-5 shrink-0" />
            {c.downloadDesign}
          </a>
        )}
      </div>

      <div className={cn(PANEL, 'flex flex-col gap-2')}>
        <p className="text-[15px] font-semibold leading-normal text-ink">{c.columns.telegram}</p>
        {o.notified.telegram === 'sent' ? (
          <TelegramSentMark />
        ) : (
          <TelegramCell orderId={o.orderId} orderNo={o.displayNo} reason={telegramLabel[o.notified.telegram]} pdfPurged={pdfPurged} />
        )}
      </div>

      <OrderStatusControl orderId={o.orderId} orderNo={o.displayNo} status={o.status} />
    </article>
  );
}
