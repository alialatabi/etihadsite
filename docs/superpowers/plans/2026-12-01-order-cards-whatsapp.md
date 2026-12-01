# Order cards + WhatsApp messages Implementation Plan

**Goal:** `/admin` lists orders as cards with every action under the preview; the owner's named WhatsApp messages live in settings and are picked in a dialog.

**Architecture:** `ShopSettings.whatsappMessages` (optional) edited in the existing settings form. `/admin` (server) renders `OrderCard`s inside one client provider that owns the single picker dialog. A new server action changes the status without leaving the list.

**Spec:** docs/superpowers/specs/2026-12-01-order-cards-whatsapp-design.md

## Global Constraints
- CLAUDE.md rules: no Arabic/English in components, `<Ltr>` / `<Money>` / `count()`, logical utilities, kit classes, no new dependency, `server-only` rules, 14px smallest text, 44px touch targets.
- `docs/DESIGN_SYSTEM.md`: `btn.primary` (red) is NOT used on cards; green only for WhatsApp and the Telegram check; no `rounded-full`; no filter/transform on an ancestor of a dialog.
- New copy goes in the new file `src/content/ar/whatsapp.ts` (imported directly, like `accounts.ts`); all other labels are existing strings. No golden snapshot changes.
- `updateOrderStatus`, the order page, and everything under "Handle with care" stay untouched.
- Search through graphify first; run `graphify update .` after code changes.

## Review Focus
1. Saving the settings form from a tab opened before the deploy (no `whatsappMessages` field) must keep the stored messages.
2. A customer whose name contains `{رقم الطلب}` or `$&`: inserted literally, never expanded.
3. Messages must never reach a visitor's browser (`toPublicSettings`).
4. Legacy order without `price.totalIqd` / without a name: the message still reads well; no "null"/"undefined".
5. 1000 cards: no per-card dialog or base-ui Select; previews only fetched near the viewport; purged orders fetch nothing.

## Task 1: WhatsApp messages in settings

**Files:** Create `src/content/ar/whatsapp.ts`, `src/lib/whatsapp-message.ts`, `src/lib/whatsapp-message.test.ts`, `src/app/admin/settings/WhatsappMessagesPanel.tsx`. Modify `src/lib/types.ts`, `src/lib/storage/settings-limits.ts`, `src/lib/storage/settings-schema.ts`, `src/lib/settings.ts`, `src/app/admin/settings/parse-form.ts`, `src/app/admin/settings/SettingsForm.tsx`, `docs/ARCHITECTURE.md`. Tests: `tests/unit/admin/settings-form.test.ts`, `tests/unit/lib/public-settings.test.ts`, and a storage round-trip next to the existing settings tests.

**Produces:**
- `export interface WhatsappMessage { name: string; text: string }` and `ShopSettings.whatsappMessages?: WhatsappMessage[]` in types.ts
- `MAX_WHATSAPP_MESSAGES = 30`, `WHATSAPP_NAME_MAX = 60`, `WHATSAPP_TEXT_MAX = 1000` in settings-limits.ts
- `fillWhatsappMessage(text: string, v: { name?: string; orderNo: string; totalIqd: number | null }): string` in whatsapp-message.ts (single-pass replace with a function; total = `formatIqd(n) + ' ' + common.units.iqd`, null gives `admin.orders.totalUnset`)
- `whatsapp` copy object: `title` 'رسائل الواتساب', `hint` (what they are, and that the buttons insert the customer's data), `name` 'اسم الرسالة', `text` 'نص الرسالة', `add` 'أضف رسالة', `remove` 'احذف الرسالة', `empty`, `messageN` 'رسالة {n}', `insert` 'أدرج:', `tokens` { name '{الاسم}', orderNo '{رقم الطلب}', total '{المجموع}' }, `errors` { blank, duplicate, tooMany, tooLong }; for Task 2: `send` 'إرسال رسالة على الواتساب', `dialog` { title 'اختار الرسالة', noMessage 'محادثة بدون رسالة', empty, toSettings 'أضف رسائل من الإعدادات', close }, `details` 'تفاصيل الطلب', `statusSaved`, `statusFailed`. Iraqi dialect.

Steps (TDD: failing test, implement, pass):
- [ ] `fillWhatsappMessage` tests: all three tokens, repeated tokens, name missing (no double space: "هلا {الاسم}، طلبك" gives "هلا، طلبك"), total null, name containing a token or `$&` stays literal, unknown `{شي}` kept, newlines kept.
- [ ] Schema: optional array, max 30, name trimmed 1..60, text 1..1000, unique names; stored settings without it still parse and stay without the key.
- [ ] `parseSettingsForm`: field `whatsappMessages` = JSON `[{name,text}]`. Missing field keeps current. Trims, `\r\n` becomes `\n`, rows blank in BOTH fields dropped, one blank field gives `errors.blank`, duplicate `errors.duplicate`, >30 `errors.tooMany`, too long `errors.tooLong`, not JSON / not an array / an entry that is not an object of two strings `admin.settings.invalid`. Empty list saves as `[]`.
- [ ] `toPublicSettings` deletes `whatsappMessages` (test).
- [ ] `WhatsappMessagesPanel` (client, inside `SettingsForm`, its own `Panel` after the shop panel, anchor `id="whatsapp-messages"` that does not hide under the sticky admin bar): controlled rows, stable row keys, hidden JSON input, add (max 30) / remove, textarea with insert buttons that put the token at the caret and return focus there, native `required` + `maxLength`, duplicate names blocked through `setCustomValidity` (so a server error never resets the other fields), focus moves to the new name input on add and to the add button on remove.
- [ ] `CI=1 pnpm check`, `graphify update .`, commit.

## Task 2: order cards

**Files:** Create `src/app/admin/orders/OrderCard.tsx` (server), `src/app/admin/orders/OrderStatusControl.tsx` (client), `src/app/admin/orders/status-action.ts`, `src/app/admin/orders/WhatsappPicker.tsx` (client: provider + button). Modify `src/app/admin/page.tsx`, `src/app/admin/orders/TelegramCell.tsx`, `src/components/admin/SheetPdfPreview.tsx`, `src/components/admin/sheet-preview-logic.ts`, `docs/ARCHITECTURE.md`. Tests: extend `tests/unit/pages/admin-orders-cap.test.ts`, `tests/unit/pages/admin-order-multi.test.ts`, `tests/unit/admin/sheet-preview-logic.test.ts`, `tests/e2e/admin.spec.ts`; new `tests/unit/server/order-status-action.test.ts`, `tests/unit/pages/admin-order-cards.test.ts`.

**Interfaces:**
- `setOrderStatusAction(orderId: string, status: string): Promise<{ status: 'saved' | 'invalid' | 'missing' | 'failed' }>`: `requireAdmin()` first, then `ID_RE` + `ORDER_STATUSES`, `updateOrder`; null gives missing, a throw gives failed (log the id only); `revalidatePath('/admin')` and the order page. Arguments come from the browser: non-strings give invalid.
- `PreviewVariant = 'card' | 'large'` ('thumb' had one use and is removed): card = 280 CSS px, lazy like thumb was.
- `<WhatsappPickerProvider messages={WhatsappMessage[]}>` and `<WhatsappButton order={{ phone, name?, orderNo, totalIqd }} />`.

Steps (TDD):
- [ ] Card order: header (order-number `Link`, the ONLY link whose accessible name holds the number; `StatusPill`; date), customer (name, `tel:` phone link showing the number, governorate), sticker facts (shape · size or «N تصاميم», sheets, material, total with `Money`), preview (link to the order, `aria-hidden` + `tabIndex=-1`; centred, max 280px, on a `bg-ground` panel; purged: `InfoStrip` with `admin.orders.pdfPurged`, no fetch), actions: WhatsApp full width, call + details, A4 PDF (hidden when purged) + original design (or one per design when `o.designs`), Telegram, status.
- [ ] List: `<ul>` `grid gap-4 md:grid-cols-2 xl:grid-cols-3`, each `<li>` `min-w-0` with a heading. The capped notice and empty state stay.
- [ ] Telegram block: full width, label `admin.orders.columns.telegram`; its own PDF download goes (the card has one); sent check, reason, resend, purged text, focus-to-check and the live region stay. If `telegramDownload` becomes unused leave the string (copy is pinned).
- [ ] Status: native `<select>` labelled `admin.detail.status` + button `admin.orders.changeStatus` (`btn.outline`, disabled when unchanged or pending), call the action in `startTransition` (not a form action: React would reset the select), live region for the result; the select follows the server value after a save.
- [ ] Picker: one controlled `Dialog` (`dir="rtl"`, `showCloseButton={false}` + own close button, scrolls inside on a phone, `max-h` with `dvh`), each message an `<a target="_blank" rel="noopener noreferrer" href={whatsappUrl(phone, filled)}>` showing its name and the filled text (line-clamped); click closes the dialog; focus returns to the pressed button; the no-message link is `whatsappUrl(phone)`; empty list shows text + `Link` to `/admin/settings#whatsapp-messages`.
- [ ] Tests for all of the above that static markup can show, including Review Focus 4 and 5 (no preview for purged, no dialog per card), multi-design links, exactly one link named with the order number. Update the e2e spec for the card list without weakening it.
- [ ] `docs/ARCHITECTURE.md`: the new action in the server-actions list and in invariant 8, the `/admin` row. `CI=1 pnpm check`, `graphify update .`, commit.
