/**
 * Copy of the admin orders list's search, filters, pager and notices (/admin). Visible text.
 *
 * Lives in its own file and is NOT exported from the '@/content/ar' barrel (the copy golden test pins every
 * barrel export, and tests/unit/golden/** may not change for this feature). Import it directly:
 * `import { ordersList } from '@/content/ar/orders-list'`. Plain data, no imports.
 * Reuses (does not repeat) `admin.designs.filters` for the from/to labels, the submit and clear buttons,
 * `order.status` and `common.materials` for the choices, `admin.designs.prev/next` for the pager and
 * `admin.designs.orderPlural` for «طلب».
 */
export const ordersList = {
  /** The whole search and filter area (a `search` landmark). */
  label: 'بحث وفلترة الطلبات',
  /** Name of the status chips row. */
  statusNav: 'حالة الطلب',
  search: 'بحث',
  /** Short: the box is about 190px wide on a 360px phone. */
  searchPlaceholder: 'اسم، رقم طلب، موبايل',
  /** Summary line of the collapsed filters. */
  filters: 'فلاتر',
  material: 'الخامة',
  governorate: 'المحافظة',
  telegram: 'تيليغرام',
  /** First option of the material / governorate / Telegram lists. */
  any: 'الكل',
  telegramSent: 'وصل تيليغرام',
  telegramUnsent: 'ما وصل تيليغرام',
  /** {n} = result count, {unit} = the plural of «طلب». Shown when a search or filter is active. */
  found: 'لقينا {n} {unit}',
  /** No order matches the search or the filters (there are orders, though). */
  noResult: 'ماكو طلبات تطابق البحث أو الفلاتر.',
  noResultHint: 'غيّر البحث أو الفلاتر، أو امسحها كلها.',
  /** Pager name and «{page} / {pages}» reading for a screen reader. */
  pager: 'الصفحات',
  pageOf: 'صفحة {page} من {pages}',
  /** Said once an order has left the list because of what the owner just did. {no} = the order number. */
  statusSavedGone: 'انحفظت حالة الطلب {no}.',
  telegramSentGone: 'انرسل الطلب {no} للتيليغرام.',
} as const;
