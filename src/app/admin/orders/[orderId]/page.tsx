import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Check, Download, Phone } from 'lucide-react';
import { SheetPdfPreview } from '@/components/admin/SheetPdfPreview';
import { AdminPageHeader, InfoStrip, Panel, Pill, StatusPill, btn, type PillTone } from '@/components/admin/kit';
import { Ltr } from '@/components/Ltr';
import { Money } from '@/components/Money';
import { admin, common, fill } from '@/content/ar';
import { requireAdmin } from '@/lib/auth/guard';
import { shapeLabel, sizeLabel } from '@/lib/order-text';
import { isCutOutDesign } from '@/lib/order-record';
import { count } from '@/lib/plural';
import { getSettings } from '@/lib/settings';
import { getStorage } from '@/lib/storage';
import { ID_RE } from '@/lib/storage/paths';
import type { OrderDesignRecord, OrderRecord } from '@/lib/types';
import { cn } from '@/lib/utils';
import { formatBaghdad, isPdfPurged, orderPriceView, telegramLabel } from '../../_lib';
import { backQuery } from '../filters';
import { WhatsappButton, WhatsappPickerProvider } from '../WhatsappPicker';
import { StatusForm } from './StatusForm';
import { noteCls } from '@/components/curves';

export const dynamic = 'force-dynamic';

/** Telegram delivery state -> pill tone (sent is ok, failed warns, skipped is neutral). */
const telegramTone: Record<OrderRecord['notified']['telegram'], PillTone> = {
  sent: 'ok',
  failed: 'warn',
  skipped: 'neutral',
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-2.5 text-[15px] leading-normal last:border-b-0">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 text-end font-medium text-ink">{children}</dd>
    </div>
  );
}

/** The designs of an order as one list: a single-design order is a list of one (its own `design` and size). */
function designsOf(o: OrderRecord): OrderDesignRecord[] {
  return (
    o.designs ?? [{ ...o.design, widthUm: o.spec.widthUm, heightUm: o.spec.heightUm }]
  );
}

const money = (v: number | null, unpublished = false) =>
  v === null ? (
    unpublished ? admin.orders.totalUnset : admin.orders.missing
  ) : (
    <Money amount={v} />
  );

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ updated?: string; back?: string | string[] }>;
}) {
  await requireAdmin();
  const { orderId } = await params;
  const { updated, back } = await searchParams;
  if (!ID_RE.test(orderId)) notFound();
  const o = await getStorage().getOrder(orderId);
  if (!o) notFound();
  const d = admin.detail;
  const pv = orderPriceView(o);
  const settings = await getSettings();
  const pdfPurged = isPdfPurged(o.createdAt, settings.retentionDays);
  const designs = designsOf(o);
  const multi = o.designs !== undefined;
  /** The list this page was opened from (validated again here); '' = plain /admin. */
  const listQuery = backQuery(back);

  return (
    <section>
      <AdminPageHeader
        title={<Ltr>{o.displayNo}</Ltr>}
        actions={
          <Link href={listQuery ? `/admin?${listQuery}` : '/admin'} prefetch={false} className={btn.outline}>
            <ArrowRight aria-hidden className="size-5" />
            {d.back}
          </Link>
        }
      >
        <StatusPill status={o.status} />
      </AdminPageHeader>
      {updated ? (
        <p
          role="status"
          className={cn(noteCls('success'), 'mb-4 flex items-center gap-2 px-4 py-3 text-[15px] font-semibold')}
        >
          <Check aria-hidden className="size-5 shrink-0" />
          {d.statusSaved}
        </p>
      ) : null}

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <WhatsappPickerProvider messages={settings.whatsappMessages ?? []}>
          <Panel title={d.customer}>
            <dl>
              <Row label={d.name}>{o.customer.name || admin.orders.noName}</Row>
              <Row label={d.phone}>
                <a
                  href={`tel:+${o.customer.phone}`}
                  className="-my-2.5 inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:underline focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <Phone aria-hidden className="size-4 shrink-0 text-ink-muted" />
                  <Ltr>+{o.customer.phone}</Ltr>
                </a>
              </Row>
              <Row label={d.governorate}>{o.customer.governorate}</Row>
              <Row label={d.district}>{o.customer.district || admin.orders.missing}</Row>
              <Row label={d.landmark}>{o.customer.landmark}</Row>
              <Row label={d.notes}>{o.customer.notes || admin.orders.missing}</Row>
            </dl>
            <WhatsappButton
              order={{ phone: o.customer.phone, name: o.customer.name || undefined, orderNo: o.displayNo, totalIqd: pv.totalIqd }}
              className="mt-4 sm:w-auto"
            />
          </Panel>
          </WhatsappPickerProvider>

          <Panel title={d.summary}>
            <dl>
              <Row label={d.shape}>{shapeLabel(o.spec.shape, o.spec.corners)}</Row>
              {multi ? (
                <Row label={d.designs}>
                  <Ltr>{designs.length}</Ltr> {count(designs.length, common.plural.design)}
                </Row>
              ) : (
                <Row label={d.size}>
                  <Ltr>{sizeLabel(o.spec.widthUm, o.spec.heightUm)}</Ltr>
                </Row>
              )}
              <Row label={d.perSheet}>
                <Ltr>{o.layout.countPerSheet}</Ltr>
              </Row>
              {/* A multi-design sheet has no cols x rows grid: its sizes and counts are in the designs panel. */}
              {multi ? null : (
              <Row label={d.layout}>
                {o.layout.turnedCount
                  ? fill(d.mixedValue, {
                      // `turned` cells are turned against the main block, so they are the upright
                      // ones when the main block itself is rotated.
                      upright: o.layout.rotated ? o.layout.turnedCount : o.layout.countPerSheet - o.layout.turnedCount,
                      rotated: o.layout.rotated ? o.layout.countPerSheet - o.layout.turnedCount : o.layout.turnedCount,
                    })
                  : fill(d.layoutValue, { cols: o.layout.cols, rows: o.layout.rows })}
                {o.layout.rotated && !o.layout.turnedCount ? ` · ${d.rotated}` : ''}
              </Row>
              )}
              <Row label={d.material}>{pv.material ? common.materials[pv.material] : admin.orders.missing}</Row>
              <Row label={d.requestedStickers}>
                {pv.requestedStickers === null ? admin.orders.missing : <Ltr>{pv.requestedStickers}</Ltr>}
              </Row>
              <Row label={d.sheets}>{pv.sheets === null ? admin.orders.missing : <Ltr>{pv.sheets}</Ltr>}</Row>
              <Row label={d.totalStickers}>
                {pv.totalStickers === null ? admin.orders.missing : <Ltr>{pv.totalStickers}</Ltr>}
              </Row>
              {multi && pv.sheets !== null && o.layout.perDesign ? (
                <Row label={d.perDesign}>
                  <Ltr>{pv.sheets * o.layout.perDesign}</Ltr>
                </Row>
              ) : null}

              <Row label={d.createdAt}>{formatBaghdad(o.createdAt)}</Row>
              <Row label={d.telegram}>
                <Pill tone={telegramTone[o.notified.telegram]}>{telegramLabel[o.notified.telegram]}</Pill>
              </Row>
            </dl>
          </Panel>

          <Panel title={d.designs}>
            <ol className="flex flex-col gap-3">
              {designs.map((g, i) => (
                <li key={i} className="border-b border-line pb-3 text-[15px] leading-normal last:border-b-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">{fill(d.designN, { n: i + 1 })}</span>
                    <Pill tone={isCutOutDesign(g) ? 'ok' : 'neutral'}>{isCutOutDesign(g) ? d.cutOut : d.notCutOut}</Pill>
                  </div>
                  <dl className="mt-1">
                    <Row label={d.originalFile}>
                      <Ltr>{g.originalName}</Ltr>
                    </Row>
                    {multi ? (
                      <Row label={d.size}>
                        <Ltr>{sizeLabel(g.widthUm, g.heightUm)}</Ltr>
                      </Row>
                    ) : null}
                    <Row label={d.dpi}>
                      {g.effectiveDpi !== undefined ? <Ltr>{Math.round(g.effectiveDpi)}</Ltr> : d.vector}
                    </Row>
                  </dl>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel>
            <dl>
              <Row label={d.unitPrice}>{money(pv.unitPriceIqd, !!pv.material)}</Row>
              <Row label={d.discount}>
                {pv.discountPercent === null ? (
                  admin.orders.missing
                ) : pv.discountPercent > 0 ? (
                  <Pill tone="discount">
                    <Ltr>{pv.discountPercent}%</Ltr>
                  </Pill>
                ) : (
                  <Ltr>{pv.discountPercent}%</Ltr>
                )}
              </Row>
              <Row label={d.subtotal}>{money(pv.subtotalIqd, !!pv.material)}</Row>
              <Row label={d.delivery}>{money(pv.deliveryFeeIqd)}</Row>
            </dl>
            {/* Dashed cut line inside the card, as in the customer price summary. */}
            <div aria-hidden className="dashed-divider my-3" />
            <dl>
              <div className="flex items-baseline justify-between gap-4 py-1">
                <dt className="text-[18px] font-bold text-ink">{d.total}</dt>
                <dd className="text-end text-[26px] font-bold leading-tight tabular-nums text-ink">
                  {money(pv.totalIqd, !!pv.material)}
                </dd>
              </div>
            </dl>
          </Panel>
        </div>

        <div className="contents min-w-0 lg:flex lg:flex-col lg:gap-6">
          <Panel title={d.status} className="order-first lg:order-none">
            <StatusForm orderId={o.orderId} status={o.status} back={listQuery} />
          </Panel>

          <Panel title={d.preview}>
            {pdfPurged ? (
              <InfoStrip className="bg-ground ring-0">{admin.orders.pdfPurged}</InfoStrip>
            ) : (
              <SheetPdfPreview orderId={o.orderId} displayNo={o.displayNo} variant="large" />
            )}
          </Panel>

          <Panel title={d.files} bodyClassName="flex flex-col gap-2">
            {pdfPurged ? (
              <InfoStrip className="bg-ground ring-0">{admin.orders.pdfPurged}</InfoStrip>
            ) : (
              <a href={`/api/admin/files/${o.orderId}/pdf`} className={cn(btn.ink, 'w-full')}>
                <Download aria-hidden className="size-5" />
                {admin.orders.downloadPdf}
              </a>
            )}
            {multi ? (
              designs.map((_, i) => (
                <a key={i} href={`/api/admin/files/${o.orderId}/design-${i + 1}`} className={cn(btn.outline, 'w-full')}>
                  <Download aria-hidden className="size-5" />
                  {fill(d.downloadDesignN, { n: i + 1 })}
                </a>
              ))
            ) : (
              <a href={`/api/admin/files/${o.orderId}/design`} className={cn(btn.outline, 'w-full')}>
                <Download aria-hidden className="size-5" />
                {admin.orders.downloadDesign}
              </a>
            )}
          </Panel>
        </div>
      </div>
    </section>
  );
}
