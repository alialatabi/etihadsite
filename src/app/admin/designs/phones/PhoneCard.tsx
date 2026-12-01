import Link from 'next/link';
import { Ltr } from '@/components/Ltr';
import { fillLtr } from '@/components/fill-ltr';
import { Pill, btn } from '@/components/admin/kit';
import { PendingSubmit } from '@/components/admin/PendingSubmit';
import { admin } from '@/content/ar';
import { phonesList as L } from '@/content/ar/phones-list';
import { formatPhoneLocal } from '@/lib/parse/phone';
import { count } from '@/lib/plural';
import { formatBaghdad } from '../../_lib';
import { blockIpAction, blockPhoneAction, unblockIpAction, unblockPhoneAction } from '../actions';
import type { PhoneEntry } from '../heavy';
import { LINKED_MAX, NO_FILTERS, phonesHref } from '../phones-params';
import { WhatsappButton } from '../../orders/WhatsappPicker';
import { CardShell, HeavyPill, LinkedRows, Reason, StatePill, StatTiles } from './parts';

const d = admin.designs;
const p = d.phones;

/**
 * One phone: its counts, the IPs it designed from (each with a link to that IP's card and its own block button) and
 * the actions. `back` is the query of the list the owner is on; blocking the phone returns to exactly that list.
 */
export function PhoneCard({ entry, back }: { entry: PhoneEntry; back: string }) {
  const heavy = entry.heavy !== null;
  return (
    <CardShell
      heavy={heavy}
      head={
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Ltr className={heavy ? 'text-[20px] font-bold text-white' : 'text-[20px] font-bold text-ink'}>{formatPhoneLocal(entry.phone)}</Ltr>
            {heavy ? <HeavyPill /> : null}
            <StatePill blocked={entry.blocked} heavy={heavy} />
          </div>
          {entry.heavy ? <Reason reason={entry.heavy} /> : null}
        </>
      }
    >
      <StatTiles usage={entry.usage} all={entry.designs} />

      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-[15px] sm:grid-cols-2">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-muted">{p.columns.firstSeen}:</dt>
          <dd className="font-medium text-ink">{formatBaghdad(entry.firstAt)}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-muted">{p.columns.lastSeen}:</dt>
          <dd className="font-medium text-ink">{formatBaghdad(entry.lastAt)}</dd>
        </div>
      </dl>

      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="text-[15px] font-bold text-ink-soft">{p.columns.ips}</h2>
        {entry.ips.length === 0 ? (
          <p className="text-[15px] text-ink-muted">{p.noIps}</p>
        ) : (
          <LinkedRows
            total={entry.ips.length}
            moreHref={phonesHref(NO_FILTERS, { set: { view: 'ip', phone: entry.phone } })}
            moreLabel={L.viewAllIps}
            rows={entry.ips.slice(0, LINKED_MAX).map((ip) => (
              <li key={ip.ipKey} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <Ltr className="min-w-0 break-all text-[16px] font-bold text-ink">{ip.ip || ip.ipKey.slice(0, 8)}</Ltr>
                {ip.blocked ? <Pill tone="warn">{p.blockedBadge}</Pill> : null}
                <span className="text-[14px] font-medium text-ink-muted">
                  {fillLtr(p.ipCount, { n: ip.count, unit: <>{count(ip.count, p.timesPlural)}</> })}
                </span>
                <span className="text-[14px] font-medium text-ink-muted">
                  {p.ipLast}: {formatBaghdad(ip.lastAt)}
                </span>
                <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
                  <Link href={phonesHref(NO_FILTERS, { set: { view: 'ip', ip: ip.ipKey } })} prefetch={false} className={btn.outline}>
                    {L.ipCard}
                  </Link>
                  <Link href={`/admin/designs?ip=${ip.ipKey}`} className={btn.outline}>
                    {d.view}
                  </Link>
                  {ip.blocked ? (
                    <form action={unblockIpAction}>
                      <input type="hidden" name="ipKey" value={ip.ipKey} />
                      <PendingSubmit className={btn.outline}>{d.unblock}</PendingSubmit>
                    </form>
                  ) : (
                    <form action={blockIpAction}>
                      <input type="hidden" name="ipKey" value={ip.ipKey} />
                      <input type="hidden" name="ip" value={ip.ip} />
                      <PendingSubmit className={btn.danger}>{d.block}</PendingSubmit>
                    </form>
                  )}
                </div>
              </li>
            ))}
          />
        )}
        <p className="text-[14px] leading-normal text-ink-muted">{p.ipsNote}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/admin/designs?phone=${entry.phone}`} className={btn.outline}>
          {p.viewDesigns}
        </Link>
        <WhatsappButton order={{ phone: entry.phone }} className="w-auto" />
        <form action={entry.blocked ? unblockPhoneAction : blockPhoneAction} className="ms-auto">
          <input type="hidden" name="phone" value={entry.phone} />
          <input type="hidden" name="back" value={back} />
          <PendingSubmit className={entry.blocked ? btn.outline : btn.danger}>{entry.blocked ? p.unblockPhone : p.blockPhone}</PendingSubmit>
        </form>
      </div>
    </CardShell>
  );
}
