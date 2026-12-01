import Link from 'next/link';
import { ArrowRight, PhoneOff, Search } from 'lucide-react';
import { Ltr } from '@/components/Ltr';
import { fillLtr } from '@/components/fill-ltr';
import { AdminPageHeader, EmptyState, InfoStrip, Panel, Pill, btn, field } from '@/components/admin/kit';
import { PendingSubmit } from '@/components/admin/PendingSubmit';
import { cardCls } from '@/components/curves';
import { admin, common } from '@/content/ar';
import { requireAdmin } from '@/lib/auth/guard';
import { formatPhoneLocal } from '@/lib/parse/phone';
import { count } from '@/lib/plural';
import { getSettings } from '@/lib/settings';
import { getStorage } from '@/lib/storage';
import type { AiBlock, AiLeadRecord } from '@/lib/types';
import { cn } from '@/lib/utils';
import { formatBaghdad } from '../../_lib';
import { blockIpAction, blockPhoneAction, unblockIpAction, unblockPhoneAction } from '../actions';
import { listAiBlocks } from '../blocks';
import { WhatsappButton, WhatsappPickerProvider } from '../../orders/WhatsappPicker';
import { PHONES_LIST_CAP, PHONES_PATH, parsePhonesParams } from '../phones-params';

export const dynamic = 'force-dynamic';

const d = admin.designs;
const p = d.phones;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The phone numbers customers gave at the phone gate, newest activity first. A storage without the phone tables
 * (migration not applied yet) or a failing call shows an empty list and a notice, never an error page.
 * A phone is never logged.
 */
async function loadLeads(search: string): Promise<{ leads: AiLeadRecord[]; ready: boolean }> {
  const storage = getStorage();
  if (!storage.aiListLeads) return { leads: [], ready: false };
  try {
    const leads = await storage.aiListLeads({ limit: PHONES_LIST_CAP, ...(search ? { search } : {}) });
    return { leads, ready: true };
  } catch {
    return { leads: [], ready: false };
  }
}

export default async function PhonesPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const { q, search, error } = parsePhonesParams(await searchParams);

  const [{ leads, ready }, blocks, messages] = await Promise.all([
    loadLeads(search),
    listAiBlocks().catch((): AiBlock[] => []),
    // The saved WhatsApp messages for the picker; a failing settings read never breaks the list.
    getSettings().then(
      (s) => s.whatsappMessages ?? [],
      (): never[] => [],
    ),
  ]);
  const blockedKeys = new Set(blocks.map((b) => b.ipKey));
  const notice =
    error === 'invalid' ? p.invalid : error === 'failed' ? p.blockFailed : error === 'notReady' || !ready ? p.notReady : null;

  return (
    <section className="flex flex-col gap-6">
      <AdminPageHeader
        className="!mb-0"
        title={p.title}
        description={p.intro}
        actions={
          <Link href="/admin/designs" className={btn.outline}>
            <ArrowRight aria-hidden className="size-5" />
            {p.back}
          </Link>
        }
      />

      {notice ? (
        <div role="alert">
          <InfoStrip>{notice}</InfoStrip>
        </div>
      ) : null}

      <Panel>
        <form method="get" action={PHONES_PATH} role="search" aria-label={p.searchLabel} className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-1 basis-60 flex-col gap-1.5">
            <span className={field.label}>{p.searchLabel}</span>
            <input
              type="search"
              name="q"
              dir="ltr"
              defaultValue={q}
              maxLength={30}
              inputMode="numeric"
              placeholder={p.searchPlaceholder}
              enterKeyHint="search"
              className={cn(
                field.input,
                'w-full min-w-0 border text-ink focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink',
              )}
            />
          </label>
          <button type="submit" className={btn.ink}>
            <Search aria-hidden className="size-5" />
            {p.searchSubmit}
          </button>
          {q ? (
            <Link href={PHONES_PATH} className={btn.outline}>
              {p.searchClear}
            </Link>
          ) : null}
        </form>
      </Panel>

      {leads.length >= PHONES_LIST_CAP ? (
        <div role="status">
          <InfoStrip>
            {fillLtr(p.capped, { n: PHONES_LIST_CAP, unit: <>{count(PHONES_LIST_CAP, p.phonePlural)}</> })}
          </InfoStrip>
        </div>
      ) : null}

      {leads.length === 0 ? (
        <EmptyState icon={PhoneOff} title={p.empty} />
      ) : (
        <WhatsappPickerProvider messages={messages}>
          <ul className="flex flex-col gap-4">
            {leads.map((lead) => (
              <li key={lead.phone} className={cn(cardCls('white', 'sm'), 'flex flex-col gap-4')}>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Ltr className="text-[18px] font-bold text-ink">{formatPhoneLocal(lead.phone)}</Ltr>
                  {lead.blocked ? <Pill tone="warn">{p.blockedBadge}</Pill> : <Pill>{p.activeBadge}</Pill>}
                  <Pill tone="info">
                    <Ltr>{lead.designs}</Ltr> {count(lead.designs, common.plural.design)}
                  </Pill>
                </div>

                <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-[15px] sm:grid-cols-2">
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-ink-muted">{p.columns.firstSeen}:</dt>
                    <dd className="font-medium text-ink">{formatBaghdad(lead.firstAt)}</dd>
                  </div>
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-ink-muted">{p.columns.lastSeen}:</dt>
                    <dd className="font-medium text-ink">{formatBaghdad(lead.lastAt)}</dd>
                  </div>
                </dl>

                <div className="flex flex-col gap-2">
                  <h2 className="text-[15px] font-bold text-ink-soft">{p.columns.ips}</h2>
                  {lead.ips.length === 0 ? (
                    <p className="text-[15px] text-ink-muted">{p.noIps}</p>
                  ) : (
                    <ul className="divide-y divide-line rounded-md ring-1 ring-line">
                      {lead.ips.map((ip) => (
                        <li key={ip.ipKey} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                          <Ltr className="text-[16px] font-bold text-ink">{ip.ip || ip.ipKey.slice(0, 8)}</Ltr>
                          <span className="text-[14px] font-medium text-ink-muted">
                            {fillLtr(p.ipCount, { n: ip.count, unit: <>{count(ip.count, p.timesPlural)}</> })}
                          </span>
                          <span className="text-[14px] font-medium text-ink-muted">
                            {p.ipLast}: {formatBaghdad(ip.lastAt)}
                          </span>
                          <div className="ms-auto flex flex-wrap items-center gap-2">
                            <Link href={`/admin/designs?ip=${ip.ipKey}`} className={btn.outline}>
                              {d.view}
                            </Link>
                            {blockedKeys.has(ip.ipKey) ? (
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
                    </ul>
                  )}
                  <p className="text-[14px] leading-normal text-ink-muted">{p.ipsNote}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/designs?phone=${lead.phone}`} className={btn.outline}>
                    {p.viewDesigns}
                  </Link>
                  <WhatsappButton order={{ phone: lead.phone }} className="w-auto" />
                  <form action={lead.blocked ? unblockPhoneAction : blockPhoneAction} className="ms-auto">
                    <input type="hidden" name="phone" value={lead.phone} />
                    <input type="hidden" name="q" value={q} />
                    <PendingSubmit className={lead.blocked ? btn.outline : btn.danger}>
                      {lead.blocked ? p.unblockPhone : p.blockPhone}
                    </PendingSubmit>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </WhatsappPickerProvider>
      )}
    </section>
  );
}
