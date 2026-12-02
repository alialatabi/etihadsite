/**
 * Copy of the phones page's search, filters, heavy-user cards and notes (/admin/designs/phones). Visible text.
 *
 * Lives in its own file and is NOT exported from the '@/content/ar' barrel (the copy golden test pins every
 * barrel export, and tests/unit/golden/** may not change for this feature). Import it directly:
 * `import { phonesList } from '@/content/ar/phones-list'`. Plain data, no imports.
 * Reuses (does not repeat) `admin.designs.phones` for the phone card's words, `admin.designs.filters` for the
 * from/to labels and the submit / clear buttons, `admin.designs.prev/next` for the pager, `ordersList.pager` /
 * `pageOf` for its names and `common.plural.design` for «تصميم».
 */
export const phonesList = {
  /** Name of the two view links (phones / IPs). */
  viewsLabel: 'شنو تعرض',
  views: { phone: 'الأرقام', ip: 'العناوين (IP)' },
  /** The whole search and filter area (a `search` landmark). */
  label: 'بحث وفلترة الأرقام والعناوين',
  search: 'بحث',
  /** Short: the box is about 190px wide on a 360px phone. */
  searchPlaceholder: 'رقم أو IP',
  /** Under the box: what it understands. */
  searchHint: 'اكتب 3 أرقام أو أكثر من الموبايل (كله أو جزء منه، بمسافات أو شرطات مو نقاط) أو جزء من عنوان IP، مثل 192 أو 192.0.',
  /** Name of the chips row. */
  chipsLabel: 'التصنيف',
  chips: { all: 'الكل', heavy: 'استخدام عالي', blocked: 'محظورين' },
  /** Summary line of the collapsed filters. */
  filters: 'فلاتر',
  any: 'الكل',
  state: { label: 'الحالة', active: 'شغّال', blocked: 'محظور' },
  usage: { label: 'الاستخدام', heavy: 'استخدام عالي', today: 'صمّم اليوم' },
  links: {
    label: 'الارتباط',
    /** Phone view: a phone that designed from more than one IP. */
    phoneMulti: 'أكثر من عنوان IP',
    /** IP view: an IP used by more than one phone / by none. */
    ipMulti: 'أكثر من رقم',
    ipNone: 'بلا رقم',
  },
  /** The date range filters the last activity. */
  dates: 'آخر نشاط',
  /** An exact filter that came from a link (a card's «بطاقة العنوان» / the phone link). {what} = the IP or the phone. */
  exactIp: 'مفلتر على العنوان',
  exactPhone: 'مفلتر على الرقم',
  exactRemove: 'شيل الفلتر',
  /** {n} = result count, {unit} = the plural of «رقم» / «عنوان». */
  found: 'لقينا {n} {unit}',
  ipPlural: { zero: 'عناوين', one: 'عنوان', two: 'عنوانين', few: 'عناوين', many: 'عنوان', other: 'عنوان' },
  /** Nothing matches the search or the filters (there are rows, though). */
  noResult: 'ماكو شي يطابق البحث أو الفلاتر.',
  noResultHint: 'غيّر البحث أو الفلاتر، أو امسحها كلها.',
  /** The IP view with no IP at all. */
  emptyIp: 'ماكو عناوين بعد.',
  /**
   * How the red mark is decided. {n} = designs in one day, {unit} = the plural of «تصميم» (via count()), {days} = days, {w} = the window in days;
   * {dayUnit} / {windowUnit} = the plural of «يوم» for each number (via count()).
   */
  heavyRule:
    'الأحمر = يصمّم كثير: {n} {unit} أو أكثر باليوم (اليوم أو أمس)، أو صمّم بـ{days} {dayUnit} من آخر {w} {windowUnit}.',
  dayPlural: { zero: 'أيام', one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم', other: 'يوم' },
  /** The labelled pill on a heavy card (never colour alone). */
  heavyBadge: 'استخدام عالي',
  /** Why a card is heavy. {n} = designs (or days), {unit} = its plural. */
  reason: {
    today: 'اليوم {n} {unit}',
    yesterday: 'أمس {n} {unit}',
    days: 'صمّم {n} {unit} من آخر {w} {wunit}',
  },
  /** Counts on a card. {w} = the window in days, {unit} = its plural. */
  stats: { today: 'اليوم', window: 'آخر {w} {unit}', all: 'كل التصاميم' },
  /** A card whose counts could not be loaded. */
  statsUnknown: 'ما گدرنا نقرا عدد التصاميم.',
  /** A usage load failed: the list still shows, without the red marks of what could not be counted. */
  usageFailed: 'ما گدرنا نقرا عدد التصاميم، فبعض علامات «استخدام عالي» ما تظهر.',
  /** Phone card: an IP row's link to the IP view. */
  ipCard: 'بطاقة العنوان',
  /** IP card. */
  ipUnnamed: 'عنوان بلا نص',
  otherTexts: 'نصوص ثانية لنفس العنوان',
  lastActivity: 'آخر نشاط',
  phonesOfIp: 'الأرقام اللي صمّمت من هذا العنوان',
  noPhones: 'ماكو رقم مرتبط بهذا العنوان.',
  noPhonesBadge: 'بلا رقم',
  /** The leads could not be read: the IP card does not know its phones (it must not say «no phone»). */
  phonesUnknown: 'ما گدرنا نقرا الأرقام المرتبطة بهذا العنوان.',
  /** Card lists are cut: the first rows show, the next ones sit in a «عرض الباقي» box; {n} = rows in the box. */
  showRest: 'عرض الباقي ({n})',
  /** Past the cut: {n} = rows not shown. The link opens the full list (24 a page). */
  beyond: 'ظاهر الأحدث بس، والباقي ({n}) بالقائمة الكاملة.',
  viewAllPhones: 'شوف كل الأرقام',
  viewAllIps: 'شوف كل العناوين',
  blockIp: 'احظر العنوان',
  unblockIp: 'ألغِ حظر العنوان',
  phoneCard: 'بطاقة الرقم',
  /** The IP card says it once: what blocking does. */
  ipBlockNote: 'حظر العنوان يمنع كل من يصمّم منه، وحظر الرقم يمنع الرقم بس.',
  /** Pager name. */
  pager: 'صفحات الأرقام',
} as const;
