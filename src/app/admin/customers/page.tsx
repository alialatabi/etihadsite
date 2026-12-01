import { Download } from 'lucide-react';
import { requireAdmin } from '@/lib/auth/guard';
import { getSettings } from '@/lib/settings';
import { getStorage } from '@/lib/storage';
import { admin } from '@/content/ar';
import { AdminPageHeader, btn } from '@/components/admin/kit';
import { formatBaghdad, orderPriceView } from '../_lib';
import { WhatsappPickerProvider } from '../orders/WhatsappPicker';
import { CustomersTable } from './CustomersTable';
import type { CustomerRow } from './filter';

export const dynamic = 'force-dynamic';

export default async function CustomersPage() {
  await requireAdmin();
  const storage = getStorage();
  const [customers, orders, settings] = await Promise.all([storage.listCustomers(), storage.listOrders(), getSettings()]);
  const byId = new Map(orders.map((o) => [o.orderId, o]));
  const rows: CustomerRow[] = customers.map((c) => ({
    phone: c.phone,
    name: c.name ?? '',
    governorate: c.governorate,
    district: c.district,
    landmark: c.landmark,
    ordersCount: c.ordersCount,
    totalIqd: c.totalIqd,
    lastLabel: formatBaghdad(c.lastOrderAt),
    lastDisplayNo: c.lastDisplayNo,
    lastOrderId: byId.has(c.lastOrderId) ? c.lastOrderId : null,
    // The LAST order's own total for the WhatsApp message; an order that is gone has none (never the lifetime total).
    lastTotalIqd: byId.has(c.lastOrderId) ? orderPriceView(byId.get(c.lastOrderId)!).totalIqd : undefined,
    marketingOptIn: c.marketingOptIn === true,
  }));
  return (
    <section>
      <AdminPageHeader
        title={admin.customers.title}
        actions={
          <>
            <a href="/api/admin/customers" download className={btn.outline}>
              <Download aria-hidden className="size-[18px]" />
              {admin.customers.download}
            </a>
            <a href="/api/admin/customers?marketing=1" download className={btn.ink}>
              <Download aria-hidden className="size-[18px]" />
              {admin.customers.marketingDownload}
            </a>
          </>
        }
      />
      <WhatsappPickerProvider messages={settings.whatsappMessages ?? []}>
        <CustomersTable rows={rows} />
      </WhatsappPickerProvider>
    </section>
  );
}
