import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, PhoneOff, SearchX } from 'lucide-react';
import { fillLtr } from '@/components/fill-ltr';
import { AdminPageHeader, EmptyState, InfoStrip, btn } from '@/components/admin/kit';
import { DEFAULT_SETTINGS } from '@/config/defaults';
import { admin } from '@/content/ar';
import { phonesList as L } from '@/content/ar/phones-list';
import { requireAdmin } from '@/lib/auth/guard';
import { formatPhoneLocal } from '@/lib/parse/phone';
import { count } from '@/lib/plural';
import { getSettings } from '@/lib/settings';
import { shopDayKey } from '@/lib/shop-time';
import { getStorage } from '@/lib/storage';
import type { AiBlock, AiLeadRecord, AiPhoneDay, AiUsageRow, StorageAdapter, WhatsappMessage } from '@/lib/types';
import { listAiBlocks } from '../blocks';
import { buildIpEntries, buildPhoneEntries, heavyDailyThreshold, windowStart } from '../heavy';
import { chipCounts, matchIps, matchPhones, searchNeedle, stateAndUsage, type PhonesFilter } from '../phones-filter';
import {
  PHONES_FALLBACK_LIMIT,
  NO_FILTERS,
  PHONES_LOAD_CAP,
  PHONES_PAGE_SIZE,
  parsePhonesParams,
  phonesHref,
  phonesQuery,
  type PhonesEcho,
} from '../phones-params';
import { WhatsappPickerProvider } from '../../orders/WhatsappPicker';
import { IpCard } from './IpCard';
import { PhoneCard } from './PhoneCard';
import { PhonesFilterBar } from './PhonesFilterBar';
import { PhonesPager } from './PhonesPager';

export const dynamic = 'force-dynamic';

const d = admin.designs;
const p = d.phones;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

interface LoadedLeads {
  leads: AiLeadRecord[];
  /** False = the phone tables are missing or the call failed (the notice says so). */
  ready: boolean;
  /** More leads exist than were loaded; `cap` is the most the call could return. */
  capped: boolean;
  cap: number;
}

/**
 * Past the cap a saved phone must still be found, blocked and unblocked (a blocked phone stops moving in the order, so
 * it is among the first to fall past the cap). When the search holds a phone, or a phone link is set, those leads are
 * asked from storage and added to the loaded ones. A failing lookup adds nothing (the list still shows).
 */
async function leadsPastCap(storage: StorageAdapter, echo: PhonesEcho, have: readonly AiLeadRecord[]): Promise<AiLeadRecord[]> {
  const found: AiLeadRecord[] = [];
  try {
    if (echo.phone && storage.aiGetLead) {
      const one = await storage.aiGetLead(echo.phone);
      if (one) found.push(one);
    }
    const n = searchNeedle(echo.q);
    // Storage matches digits (3 or more) inside the phone: a short prefix or a typed tail cannot be asked from it.
    if (n.phone !== '' && storage.aiListLeads) {
      found.push(...(await storage.aiListLeads({ limit: PHONES_FALLBACK_LIMIT, search: n.phone })));
    }
  } catch {
    // below: what was found before the failure is still used
  }
  const seen = new Set(have.map((l) => l.phone));
  return found.filter((l) => !seen.has(l.phone) && seen.add(l.phone));
}

/**
 * Every lead (newest activity first), paged by the adapter up to the cap. A storage without `aiListAllLeads` (an older
 * adapter) falls back to its short list so the page still lists; a missing table or a failing call is an empty list
 * and a notice, never an error page. A phone is never logged and no error text is shown.
 */
async function loadLeads(storage: StorageAdapter, echo: PhonesEcho): Promise<LoadedLeads> {
  try {
    if (storage.aiListAllLeads) {
      const r = await storage.aiListAllLeads(PHONES_LOAD_CAP);
      const leads = r.capped ? [...r.leads, ...(await leadsPastCap(storage, echo, r.leads))] : r.leads;
      return { leads, ready: true, capped: r.capped, cap: PHONES_LOAD_CAP };
    }
    if (storage.aiListLeads) {
      const leads = await storage.aiListLeads({ limit: PHONES_FALLBACK_LIMIT });
      return { leads, ready: true, capped: leads.length >= PHONES_FALLBACK_LIMIT, cap: PHONES_FALLBACK_LIMIT };
    }
  } catch {
    // below
  }
  return { leads: [], ready: false, capped: false, cap: 0 };
}

/** A missing method and a failed call are the same here: null = "could not count", never "no usage". */
async function loadPhoneDays(storage: StorageAdapter, since: string): Promise<AiPhoneDay[] | null> {
  if (!storage.aiPhoneDays) return null;
  try {
    return await storage.aiPhoneDays(since);
  } catch {
    return null;
  }
}

async function loadUsageRows(storage: StorageAdapter, since: string): Promise<AiUsageRow[] | null> {
  if (!storage.aiUsage) return null;
  try {
    return await storage.aiUsage(since, 'image');
  } catch {
    return null;
  }
}

/** The WhatsApp messages for the picker and the daily limit the heavy rule reads; a failing settings read never breaks the list. */
async function loadSettings(): Promise<{ messages: WhatsappMessage[]; perIpDailyLimit: number }> {
  try {
    const s = await getSettings();
    return { messages: s.whatsappMessages ?? [], perIpDailyLimit: s.ai.perIpDailyLimit };
  } catch {
    return { messages: [], perIpDailyLimit: DEFAULT_SETTINGS.ai.perIpDailyLimit };
  }
}

/**
 * The people who use the AI designer, as cards: a view of phones (default) or of IPs, one search box for both, the
 * filters, 24 cards a page. Heavy users come first and their card is red (see `heavy.ts` for the rule and for why a
 * phone's count never comes from its IPs). Search and filters run here, on the loaded leads, never in the browser.
 */
export default async function PhonesPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const { echo, page, error, sinceIso, untilIso, active, detailCount } = parsePhonesParams(await searchParams);
  const storage = getStorage();

  // ONE shop day for everything: the phone counts and the IP counts must cover the same window.
  const today = shopDayKey(new Date());
  const since = windowStart(today);
  const [loaded, blocks, settings, usageRows, phoneDays] = await Promise.all([
    loadLeads(storage, echo),
    listAiBlocks().catch((): AiBlock[] => []),
    loadSettings(),
    loadUsageRows(storage, since),
    loadPhoneDays(storage, since),
  ]);

  const inputs = { leads: loaded.leads, blocks, usageRows, phoneDays, today, perIpDailyLimit: settings.perIpDailyLimit };
  const phones = buildPhoneEntries(inputs);
  const ips = buildIpEntries(inputs);
  const isIp = echo.view === 'ip';

  // A usage that could not be counted gives no marks; its filter is ignored rather than hiding everything.
  const usageKnown = isIp ? usageRows !== null : phoneDays !== null;
  const filter: PhonesFilter = { echo, sinceIso, untilIso, usageKnown, phonesKnown: loaded.ready };

  const total = isIp ? ips.length : phones.length;
  const phoneBase = isIp ? [] : matchPhones(phones, ips, filter);
  const ipBase = isIp ? matchIps(ips, filter) : [];
  const counts = chipCounts(isIp ? ipBase : phoneBase);
  const phoneList = isIp ? [] : stateAndUsage(phoneBase, filter);
  const ipList = isIp ? stateAndUsage(ipBase, filter) : [];
  const shown = isIp ? ipList.length : phoneList.length;

  // A page past the end (rows left the list since the link was made): the last page instead.
  const pages = Math.max(1, Math.ceil(shown / PHONES_PAGE_SIZE));
  if (page > pages) redirect(phonesHref(echo, { page: pages }));
  const from = (page - 1) * PHONES_PAGE_SIZE;
  const back = phonesQuery(echo, { page });

  // What the exact filters from a card's link are called (the IP text, the local phone).
  const exact = {
    ...(echo.ip ? { ip: ips.find((i) => i.ipKey === echo.ip)?.ips[0] ?? echo.ip.slice(0, 8) } : {}),
    ...(echo.phone ? { phone: formatPhoneLocal(echo.phone) } : {}),
  };

  const notice =
    error === 'invalid' ? p.invalid : error === 'failed' ? p.blockFailed : error === 'notReady' || !loaded.ready ? p.notReady : null;
  // The bar (it holds the view links) goes only when BOTH views are empty; an empty view with the other full keeps it.
  const nothingAtAll = !active && phones.length === 0 && ips.length === 0;
  const emptyView = !active && total === 0;
  // Clearing keeps the view the owner is in (the view is not a filter).
  const clear = (
    <Link href={phonesHref(NO_FILTERS, { set: { view: echo.view } })} prefetch={false} className={btn.outline}>
      {d.filters.clear}
    </Link>
  );
  const unit = isIp ? <>{count(shown, L.ipPlural)}</> : <>{count(shown, p.phonePlural)}</>;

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

      {loaded.ready && (phoneDays === null || usageRows === null) ? (
        <div role="status">
          <InfoStrip>{L.usageFailed}</InfoStrip>
        </div>
      ) : null}

      {loaded.capped ? (
        <div role="status">
          <InfoStrip>{fillLtr(p.capped, { n: loaded.cap, unit: <>{count(loaded.cap, p.phonePlural)}</> })}</InfoStrip>
        </div>
      ) : null}

      {nothingAtAll ? null : (
        <PhonesFilterBar
          echo={echo}
          counts={counts}
          usageKnown={usageKnown}
          detailCount={detailCount}
          threshold={heavyDailyThreshold(settings.perIpDailyLimit)}
          exact={exact}
        />
      )}

      {active && shown > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p role="status" className="text-[15px] font-medium text-ink-muted">
            {fillLtr(L.found, { n: shown, unit })}
          </p>
          {clear}
        </div>
      ) : null}

      {shown === 0 ? (
        emptyView ? (
          <EmptyState icon={PhoneOff} title={isIp ? L.emptyIp : p.empty} />
        ) : (
          <EmptyState icon={SearchX} title={L.noResult}>
            <p>{L.noResultHint}</p>
            <div className="mt-3">{clear}</div>
          </EmptyState>
        )
      ) : (
        <WhatsappPickerProvider messages={settings.messages}>
          <ul className="grid gap-4 lg:grid-cols-2">
            {isIp
              ? ipList.slice(from, from + PHONES_PAGE_SIZE).map((e) => (
                  <li key={e.ipKey} className="min-w-0">
                    <IpCard entry={e} back={back} phonesKnown={loaded.ready} />
                  </li>
                ))
              : phoneList.slice(from, from + PHONES_PAGE_SIZE).map((e) => (
                  <li key={e.phone} className="min-w-0">
                    <PhoneCard entry={e} back={back} />
                  </li>
                ))}
          </ul>
        </WhatsappPickerProvider>
      )}

      <PhonesPager echo={echo} page={page} pages={pages} />
    </section>
  );
}
