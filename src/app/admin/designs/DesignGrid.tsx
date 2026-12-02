import Link from 'next/link';
import { Download, FileText, Phone, UserRound } from 'lucide-react';
import { Ltr } from '@/components/Ltr';
import { fillLtr } from '@/components/fill-ltr';
import { Pill, btn } from '@/components/admin/kit';
import { Chip, cardCls } from '@/components/curves';
import { admin, fill } from '@/content/ar';
import { cn } from '@/lib/utils';
import { formatPhoneLocal } from '@/lib/parse/phone';
import { shapeLabel, sizeLabel } from '@/lib/order-text';
import { count } from '@/lib/plural';
import type { AiGenerationRecord } from '@/lib/types';
import { formatBaghdad } from '../_lib';
import { WhatsappButton } from '../orders/WhatsappPicker';
import { DeleteDesignButton } from './DeleteDesignButton';
import { SheetDownloadButton } from './SheetDownloadButton';
import { daysUntilDeletion } from './expiry';

const d = admin.designs;

/** A design card is narrow (two per row on a phone): the kit button may wrap its text, still at least 44px tall. */
const CARD_BTN = 'h-auto min-h-11 w-full whitespace-normal px-3 py-2 text-center text-[14px] leading-snug';

/** What a card needs from the order that used its design (loaded by the page; absent when that load failed). */
export interface DesignOrderInfo {
  displayNo: string;
  /** The name the customer gave; '' when there is none (the card then shows the placeholder, the picker gets no name). */
  customerName: string;
  /** Normalised digits, "9647XXXXXXXXX". */
  phone: string;
  /** The order's total; null = unknown (a legacy order), the picker then reads «يُحدد عند التأكيد». */
  totalIqd: number | null;
  /** The order's own print PDF can still be downloaded (not purged, single-design order). */
  pdfAvailable: boolean;
}

/**
 * Cards of generated designs, newest first. Server component: no state (only the delete, sheet and WhatsApp buttons are
 * client code). The page wraps the grid in ONE `WhatsappPickerProvider`.
 */
export function DesignGrid({
  rows,
  staffNames,
  orders,
  nowMs,
}: {
  rows: AiGenerationRecord[];
  staffNames?: Record<string, string>;
  /** By order id. */
  orders?: Record<string, DesignOrderInfo>;
  nowMs: number;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
      {rows.map((g) => {
        const order = g.orderId ? orders?.[g.orderId] : undefined;
        const daysLeft = g.orderId ? null : daysUntilDeletion(g.createdAt, new Date(nowMs));
        return (
          <li
            key={g.id}
            className={cn(cardCls('white', 'sm'), 'flex flex-col gap-2 overflow-hidden rounded-2xl p-2 sm:gap-3 sm:p-3 md:p-3')}
          >
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin-only, auth-guarded route; next/image would re-fetch it unauthenticated */}
              <img
                src={`/api/admin/designs/${g.uploadId}/image?thumb=1`}
                alt=""
                loading="lazy"
                className="aspect-square w-full rounded-xl bg-ground object-contain"
              />
              {g.staffId ? (
                // A staff design: the maker's name sits ON the picture, so it is seen at a glance in the gallery.
                <Chip tone="ink" className="absolute start-2 top-2 max-w-[calc(100%-1rem)] shadow-float">
                  <UserRound aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0 truncate">
                    {staffNames?.[g.staffId]
                      ? fill(d.staffBadge, { name: staffNames[g.staffId] })
                      : fillLtr(d.staffBadge, { name: g.staffId })}
                  </span>
                </Chip>
              ) : null}
            </div>
            <div className="flex flex-col gap-2 px-1 pb-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-medium leading-[1.4] text-ink-muted">{formatBaghdad(g.createdAt)}</span>
                {g.orderId ? (
                  <Link
                    href={`/admin/orders/${g.orderId}`}
                    className="inline-flex min-h-11 items-center rounded-pill focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <Pill tone="ok">{d.ordered}</Pill>
                  </Link>
                ) : null}
                {daysLeft !== null ? (
                  <Pill tone={daysLeft <= 1 ? 'warn' : 'neutral'}>
                    {daysLeft === 0
                      ? d.expiresToday
                      : fillLtr(d.expiresIn, {
                          days: (
                            <>
                              <Ltr>{daysLeft}</Ltr> {count(daysLeft, d.dayPlural)}
                            </>
                          ),
                        })}
                  </Pill>
                ) : null}
              </div>
              <p className="text-[15px] font-bold leading-normal text-ink">
                {shapeLabel(g.shape, g.corners)} · <Ltr>{sizeLabel(g.widthUm, g.heightUm)}</Ltr>
              </p>
              {order ? (
                <p className="break-words text-[15px] leading-normal text-ink">
                  <span className="text-[14px] text-ink-muted">{d.card.customer}: </span>
                  {order.customerName || admin.orders.noName}{' '}
                  <Ltr className="text-[14px] text-ink-muted">{formatPhoneLocal(order.phone)}</Ltr>
                </p>
              ) : null}
              {!order && !g.orderId && g.phone ? (
                // A design made with a phone from the phone gate and not ordered (yet): who made it.
                <p className="break-words text-[15px] leading-normal text-ink">
                  <span className="text-[14px] text-ink-muted">{d.card.phone}: </span>
                  <Ltr className="font-bold">{formatPhoneLocal(g.phone)}</Ltr>
                </p>
              ) : null}
              <p className="line-clamp-3 break-words text-[15px] leading-normal text-ink">
                <span className="text-[14px] text-ink-muted">{d.idea}: </span>
                {g.idea}
              </p>
              {g.lines.length > 0 ? (
                <p className="break-words text-[15px] leading-normal text-ink">
                  <span className="text-[14px] text-ink-muted">{d.printed}: </span>
                  {g.lines.join(' / ')}
                </p>
              ) : null}
            </div>
            <div className="mt-auto flex flex-col gap-2 px-1 pb-1">
              {order ? (
                <WhatsappButton
                  order={{
                    phone: order.phone,
                    name: order.customerName || undefined,
                    orderNo: order.displayNo,
                    totalIqd: order.totalIqd,
                  }}
                  label={d.card.whatsapp}
                  className={CARD_BTN}
                  iconClassName="size-4 shrink-0"
                />
              ) : null}
              <a href={`/api/admin/designs/${g.uploadId}/image?download=1`} className={cn(btn.outline, CARD_BTN)}>
                <Download aria-hidden className="size-4 shrink-0" />
                {d.card.downloadImage}
              </a>
              {g.orderId && order?.pdfAvailable ? (
                // The printed file of the order: a normal link (the route may answer with a redirect to a signed URL).
                <a href={`/api/admin/files/${g.orderId}/pdf`} className={cn(btn.outline, CARD_BTN)}>
                  <FileText aria-hidden className="size-4 shrink-0" />
                  {d.card.downloadSheet}
                </a>
              ) : (
                <SheetDownloadButton href={`/api/admin/designs/${g.uploadId}/sheet`} />
              )}
              {g.phone && !g.orderId ? (
                <>
                  <WhatsappButton
                    order={{ phone: g.phone }}
                    label={d.card.whatsapp}
                    className={CARD_BTN}
                    iconClassName="size-4 shrink-0"
                  />
                  <Link href={`/admin/designs?phone=${g.phone}`} className={cn(btn.outline, CARD_BTN)}>
                    <Phone aria-hidden className="size-4 shrink-0" />
                    {d.card.phoneDesigns}
                  </Link>
                </>
              ) : null}
              {g.orderId ? null : <DeleteDesignButton uploadId={g.uploadId} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
