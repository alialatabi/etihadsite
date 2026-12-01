import { AdminPageHeader, EmptyState, InfoStrip } from "@/components/admin/kit";
import { admin } from "@/content/ar";
import { requireAdmin } from "@/lib/auth/guard";
import { getSettings } from "@/lib/settings";
import { getStorage } from "@/lib/storage";
import { ORDERS_LIST_CAP } from "@/config/defaults";
import { isPdfPurged } from "./_lib";
import { OrderCard } from "./orders/OrderCard";
import { WhatsappPickerProvider } from "./orders/WhatsappPicker";

export const dynamic = "force-dynamic";
/** The "send to Telegram" button runs resendTelegramAction under this page's limit (sendTelegram aborts after 25 s). */
export const maxDuration = 60;

/**
 * Orders as cards (a phone shows one card per row, a computer two or three). One client provider owns the single
 * WhatsApp picker dialog for the whole list. `isPdfPurged` is decided here so a card stays a plain function.
 */
export default async function OrdersPage() {
  await requireAdmin();
  const [orders, settings] = await Promise.all([getStorage().listOrders(), getSettings()]);
  const retentionDays = settings.retentionDays;
  // Only the messages go to the browser (this page is admin only), never the whole settings object.
  const messages = settings.whatsappMessages ?? [];
  const now = new Date();

  return (
    <section>
      <AdminPageHeader title={admin.orders.title} />
      {/* Older orders exist but are not listed (paging is a later task). */}
      {orders.length === ORDERS_LIST_CAP ? (
        <div role="status" className="mb-4">
          <InfoStrip>{admin.orders.capped}</InfoStrip>
        </div>
      ) : null}
      {orders.length === 0 ? (
        <EmptyState title={admin.orders.empty} />
      ) : (
        <WhatsappPickerProvider messages={messages}>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {orders.map((o) => (
              <li key={o.orderId} className="min-w-0">
                <OrderCard o={o} pdfPurged={isPdfPurged(o.createdAt, retentionDays, now)} />
              </li>
            ))}
          </ul>
        </WhatsappPickerProvider>
      )}
    </section>
  );
}
