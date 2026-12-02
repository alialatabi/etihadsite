/**
 * WhatsApp messages copy (admin settings section «رسائل الواتساب» and the picker dialog opened from every admin WhatsApp button).
 * Visible text.
 *
 * Lives in its own file and is NOT exported from the '@/content/ar' barrel: the copy golden test pins
 * every barrel export (names and content), and tests/unit/golden/** may not change for this feature.
 * Import it directly: `import { whatsapp } from '@/content/ar/whatsapp'`.
 * Plain data and no imports, so lib code that also runs in the browser can read the tokens.
 *
 * `tokens` are the placeholders a message may hold. They are typed, stored and replaced as exactly
 * these strings (see src/lib/whatsapp-message.ts), so changing one here changes it everywhere.
 */
export const whatsapp = {
  title: 'رسائل الواتساب',
  hint: 'هذي الرسائل اللي تختار منها لمن تدز للزبون على الواتساب. لكل رسالة اسم تعرفها بيه. وإذا تريد اسم الزبون أو رقم طلبه أو المجموع داخل الرسالة، اضغط زر من أزرار «أدرج»، ووقت الإرسال ينكتب مكانه بيانات الزبون نفسه.',
  name: 'اسم الرسالة',
  text: 'نص الرسالة',
  add: 'أضف رسالة',
  remove: 'احذف الرسالة',
  empty: 'ماكو رسائل بعد. اضغط «أضف رسالة» حتى تكتب أول رسالة.',
  messageN: 'رسالة {n}',
  insert: 'أدرج:',
  tokens: {
    name: '{الاسم}',
    orderNo: '{رقم الطلب}',
    total: '{المجموع}',
  },
  errors: {
    blank: 'كل رسالة لازم يكون إلها اسم ونص. عبّي الاثنين أو احذف الرسالة.',
    duplicate: 'هذا الاسم مستعمل برسالة ثانية، اختار اسم غيره.',
    tooMany: 'أكثر شيء 30 رسالة.',
    tooLong: 'اسم الرسالة لحد 60 حرف، ونصها لحد 1000 حرف.',
  },
  /** Every WhatsApp button in /admin (order cards, order page, designs, phones). */
  send: 'إرسال رسالة على الواتساب',
  dialog: {
    title: 'اختار الرسالة',
    noMessage: 'محادثة بدون رسالة',
    empty: 'ماكو رسائل محفوظة بعد.',
    toSettings: 'أضف رسائل من الإعدادات',
    close: 'سكّر',
    /** Under a message that holds the order number or total token when the target (a lead, a customer) has no order. */
    cannotFill: 'بيها رقم طلب أو مبلغ، وهذا الرقم ما عنده طلب',
    /** Under a message that holds the total token when the order number is known but the total is not (an older order not in the loaded list). */
    cannotFillTotal: 'بيها مبلغ، ومبلغ هذا الطلب مو معروف',
  },
  details: 'تفاصيل الطلب',
  statusSaved: 'انحفظت الحالة.',
  statusFailed: 'ما انحفظت الحالة، جرّب مرة ثانية.',
} as const;
