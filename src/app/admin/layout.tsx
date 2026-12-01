import Link from 'next/link';
import type { Metadata } from 'next';
import { AdminNav } from '@/components/admin/AdminNav';
import { BrandMark, btnCls } from '@/components/curves';
import { admin } from '@/content/ar';
import { verifySession } from '@/lib/auth/session';
import { getSettings } from '@/lib/settings';
import { DAY_MS, shopDayKey } from '@/lib/shop-time';
import { getStorage } from '@/lib/storage';
import { logoutAction } from './actions';
import { listAiBlocks } from './designs/blocks';
import { alertBadgeCount, designsSummary } from './designs/summary';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: admin.title, robots: { index: false, follow: false } };

/**
 * Customers (distinct IP keys) at today's/yesterday's per-IP limit and not yet blocked, for the nav badge.
 * Never breaks the layout.
 */
async function designAlertCount(): Promise<number> {
  try {
    const storage = getStorage();
    if (!storage.aiUsage) return 0;
    const now = Date.now();
    const [settings, usage, blocks] = await Promise.all([
      getSettings(),
      storage.aiUsage(shopDayKey(new Date(now - DAY_MS)), 'image'),
      listAiBlocks(),
    ]);
    const blockedKeys = new Set(blocks.map((b) => b.ipKey));
    return alertBadgeCount(designsSummary(usage, shopDayKey(new Date(now)), settings.ai.perIpDailyLimit, blockedKeys).alerts);
  } catch {
    return 0;
  }
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const authed = await verifySession();
  const alertCount = authed ? await designAlertCount() : 0;
  return (
    <>
      {authed ? (
        <div className="glass-bar sticky top-0 z-40 w-full">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 sm:px-6 md:flex-nowrap">
            <div className="order-1 flex min-w-0 items-center gap-3">
              <BrandMark size={36} priority />
              <span className="truncate text-xl font-bold text-ink">{admin.title}</span>
            </div>
            <div className="order-2 ms-auto flex shrink-0 items-center gap-1 md:order-3">
              <Link
                href="/"
                className={btnCls('ghost')}
              >
                {admin.nav.site}
              </Link>
              <form action={logoutAction}>
                <button
                  type="submit"
                  className={btnCls('outline')}
                >
                  {admin.nav.logout}
                </button>
              </form>
            </div>
            <AdminNav
              designAlerts={alertCount}
              className="order-3 -mx-4 -my-1.5 w-[calc(100%+2rem)] overflow-x-auto px-4 py-1.5 scroll-px-4 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 sm:scroll-px-6 md:order-2 md:mx-0 md:w-auto md:min-w-0 md:flex-1 md:px-1.5"
            />
          </div>
        </div>
      ) : null}
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">{children}</div>
    </>
  );
}
