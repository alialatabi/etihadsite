# Orders as cards + WhatsApp messages: design (approved by the owner 2026-12-01)

**Why.** The owner runs the shop from a phone. `/admin` is an 11-column table; a phone shows 3 columns and hides every action, and status change / file downloads exist only on the order page. They want each order as one full-width card with every action under the preview, and their own named WhatsApp messages to pick from.

## Owner's decisions
- Every order is a card; on a phone one card takes the whole width. All actions of the order sit UNDER the preview.
- Pressing «إرسال رسالة على الواتساب» opens a dialog listing the saved messages; the owner picks one and WhatsApp opens on the customer's chat with it. No built-in message: the owner writes them all.
- Settings get a full section «رسائل الواتساب»: add / edit / delete messages; each has its own name.
- Approved from the first proposal: status changes from the card and stays on the list; clearer, lazily loaded preview; a purged print file says so; 2-3 cards per row on a computer; the order page is unchanged.

## Our calls
- Approaches: (A) cards at every width, chosen; (B) table on desktop + cards on phones, doubles up to 1000 orders in the page; (C) CSS-restyled table, actions cannot sit under the preview.
- Messages may hold three placeholders, inserted by buttons: `{الاسم}`, `{رقم الطلب}`, `{المجموع}`. Replaced once when the link is built. Unknown braces stay as typed. No name: the placeholder goes, with one space before it. Total unknown: `admin.orders.totalUnset`.
- The dialog always also offers «محادثة بدون رسالة». With no saved messages it says so and links to the settings section.
- Stored as `ShopSettings.whatsappMessages?: { name, text }[]` (optional, not in DEFAULT_SETTINGS; no migration). Removed by `toPublicSettings`. Saved by the same settings form and Save button; a form without the field keeps what is stored. Limits: 30 messages, name 60, text 1000, names unique.
- One dialog for the whole page (not one per card); native `<select>` for status (1000 cards must stay light).
- Non-goals: sending through the WhatsApp API, changing the order page, reordering messages. (Paging was a non-goal here; the owner asked for it on 2026-12-01 and it is done: see `docs/superpowers/plans/2026-12-01-orders-paging-search.md`. The list now shows 12 cards a page with search and filters, and the card's preview is 120 CSS px.)
