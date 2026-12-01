import Link from 'next/link';
import { Ltr } from '@/components/Ltr';
import { fillLtr } from '@/components/fill-ltr';
import { Pill, btn } from '@/components/admin/kit';
import { PendingSubmit } from '@/components/admin/PendingSubmit';
import { admin } from '@/content/ar';
import { phonesList as L } from '@/content/ar/phones-list';
import { formatPhoneLocal } from '@/lib/parse/phone';
import { count } from '@/lib/plural';
import { cn } from '@/lib/utils';
import { formatBaghdad } from '../../_lib';
import { blockIpAction, blockPhoneAction, unblockIpAction, unblockPhoneAction } from '../actions';
import type { IpEntry } from '../heavy';
import { LINKED_MAX, NO_FILTERS, phonesHref } from '../phones-params';
import { WhatsappButton } from '../../orders/WhatsappPicker';
import { CardShell, HeavyPill, LinkedRows, Reason, StatTiles } from './parts';

const d = admin.designs;
const p = d.phones;

/**
 * One IP (every stored text of it, IPv6 included): its image usage, the phones that designed from it (each with a link
 * to the phone's card, its WhatsApp button and its block button) and the IP's own block button. An IP with no phone is
 * a card too. `back` is the query of the list the owner is on; blocking a phone returns to exactly that list, while
 * blocking the IP stays in place like every IP block action. The IP's own actions come BEFORE the phones so a busy
 * carrier IP never pushes them far down; the phones list is cut (see `LinkedRows`). `phonesKnown` false = the leads
 * could not be read: the card does not claim that no phone is linked.
 */
export function IpCard({ entry, back, phonesKnown = true }: { entry: IpEntry; back: string; phonesKnown?: boolean }) {
  const heavy = entry.heavy !== null;
  const [main, ...others] = entry.ips;
  const ipText = main ?? entry.ipKey.slice(0, 8);
  return (
    <CardShell
      heavy={heavy}
      head={
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Ltr className={cn('min-w-0 break-all text-[20px] font-bold', heavy ? 'text-white' : 'text-ink')}>{ipText}</Ltr>
            {heavy ? <HeavyPill /> : null}
            {entry.blocked ? (
              heavy ? (
                <span className="inline-flex items-center gap-1.5 rounded-pill bg-white px-3 py-1 text-sm font-semibold text-ink">{p.blockedBadge}</span>
              ) : (
                <Pill tone="warn">{p.blockedBadge}</Pill>
              )
            ) : null}
            {phonesKnown && entry.phones.length === 0 ? <Pill tone="info">{L.noPhonesBadge}</Pill> : null}
          </div>
          {entry.heavy ? <Reason reason={entry.heavy} /> : null}
        </>
      }
    >
      <StatTiles usage={entry.usage} />

      {entry.lastAt ? (
        <p className="flex flex-wrap gap-x-2 text-[15px]">
          <span className="text-ink-muted">{L.lastActivity}:</span>
          <span className="font-medium text-ink">{formatBaghdad(entry.lastAt)}</span>
        </p>
      ) : null}

      {others.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-[15px] font-bold text-ink-soft">{L.otherTexts}</h2>
          <ul className="flex flex-col gap-1">
            {others.map((t) => (
              <li key={t}>
                <Ltr className="break-all text-[15px] font-medium text-ink">{t}</Ltr>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/designs?ip=${entry.ipKey}`} className={btn.outline}>
            {p.viewDesigns}
          </Link>
          {entry.blocked ? (
            <form action={unblockIpAction} className="ms-auto">
              <input type="hidden" name="ipKey" value={entry.ipKey} />
              <PendingSubmit className={btn.outline}>{L.unblockIp}</PendingSubmit>
            </form>
          ) : (
            <form action={blockIpAction} className="ms-auto">
              <input type="hidden" name="ipKey" value={entry.ipKey} />
              <input type="hidden" name="ip" value={main ?? ''} />
              <PendingSubmit className={btn.danger}>{L.blockIp}</PendingSubmit>
            </form>
          )}
        </div>
        <p className="text-[14px] leading-normal text-ink-muted">{L.ipBlockNote}</p>
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="text-[15px] font-bold text-ink-soft">{L.phonesOfIp}</h2>
        {entry.phones.length === 0 ? (
          <p className="text-[15px] text-ink-muted">{phonesKnown ? L.noPhones : L.phonesUnknown}</p>
        ) : (
          <LinkedRows
            total={entry.phones.length}
            moreHref={phonesHref(NO_FILTERS, { set: { view: 'phone', ip: entry.ipKey } })}
            moreLabel={L.viewAllPhones}
            rows={entry.phones.slice(0, LINKED_MAX).map((ph) => (
              <li key={ph.phone} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <Link
                  href={phonesHref(NO_FILTERS, { set: { view: 'phone', phone: ph.phone } })}
                  prefetch={false}
                  className="inline-flex min-h-11 items-center text-[16px] font-bold text-ink underline-offset-4 hover:underline focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <Ltr>{formatPhoneLocal(ph.phone)}</Ltr>
                </Link>
                {ph.blocked ? <Pill tone="warn">{p.blockedBadge}</Pill> : null}
                <span className="text-[14px] font-medium text-ink-muted">{fillLtr(p.ipCount, { n: ph.count, unit: <>{count(ph.count, p.timesPlural)}</> })}</span>
                <span className="text-[14px] font-medium text-ink-muted">
                  {p.ipLast}: {formatBaghdad(ph.lastAt)}
                </span>
                <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
                  <WhatsappButton order={{ phone: ph.phone }} className="w-auto" />
                  <form action={ph.blocked ? unblockPhoneAction : blockPhoneAction}>
                    <input type="hidden" name="phone" value={ph.phone} />
                    <input type="hidden" name="back" value={back} />
                    <PendingSubmit className={ph.blocked ? btn.outline : btn.danger}>{ph.blocked ? p.unblockPhone : p.blockPhone}</PendingSubmit>
                  </form>
                </div>
              </li>
            ))}
          />
        )}
      </div>
    </CardShell>
  );
}
