# WhatsApp picker everywhere in admin + phones/IPs search, filters, heavy users

**Goal (owner, 2026-12-02):** (1) every WhatsApp button in /admin works like the one on the order cards (opens the message picker). (2) /admin/designs/phones: search and filter phones, and the IPs linked to phones or the other way round; whoever uses the design feature a lot daily is listed FIRST and their card turns RED.

## Global constraints
Project CLAUDE.md. No migration, no dependency, no golden/copy-barrel change: new copy in directly imported files (`src/content/ar/phones-list.ts`, `whatsapp.ts`). RTL logical utilities, 44px targets, 14px min text, AA contrast, `<Ltr>`. A phone or IP is never logged and never in an error text. Graphify before search; `graphify update .` after. No deploy/push.

## Decisions
### Task A: WhatsApp
- `PickerOrder.orderNo` and `totalIqd` become optional (`undefined` = this target has no order). `fillWhatsappMessage`: undefined orderNo / total: token and the one space before it removed, like a missing name; `null` total keeps `totalUnset` (order cards unchanged). A message holding a token this target cannot fill shows a short line under it in the dialog («بيها رقم طلب أو مبلغ، وهذا الرقم ما عنده طلب»).
- Replace ALL of: order detail page, DesignGrid (ordered card: name, no, total; lead card: phone only), phones page, CustomersTable (mobile + desktop). Same label `whatsapp.send`, one provider per page (messages from getSettings on the server). Customers: name, last order no, and the LAST order's total (from `listOrders`, fail-soft: unknown order = undefined, never the lifetime total). `DesignOrderInfo` gains totalIqd. `noName` placeholder text is never passed as a name. The old canned texts are not sent any more (strings stay, copy is pinned).
- A test asserts that no admin file except WhatsappPicker builds a whatsappUrl.
### Task B: phones page data (pure + storage)
- Storage: optional `aiListAllLeads(max)` (newest first, paged by 1000 with a stable order, cap `PHONES_LOAD_CAP = 5000`; a notice when reached) and optional `aiPhoneDays(sinceIso)` -> `{phone, day, count}[]` from ai_generations (phone not null, staff_id null, created_at >= since; select only phone, created_at; day = shop day). Both adapters, via `leadReq`.
- Pure module `src/app/admin/designs/heavy.ts`. Window = the last 7 shop days including today. HEAVY = in at least one of today/yesterday the day count >= `max(3, perIpDailyLimit - 1)` (4 with the live limit 5), OR designs on at least 3 different days of the window. (Live: median 1-2, p90 about 3, max 5.) Phone counts come from aiPhoneDays (its OWN designs, never the sum of its IPs: carrier IPs are shared). IP counts come from ai_usage kind image. Failed usage loads: no heavy marks + a notice, list still works.
- Blocked ones still count as heavy but sort after unblocked heavy ones.
- IP list = union of lead IPs, window usage IPs and ai_blocks, grouped by ipKey ('' dropped), each with its phones (and per-phone count/last), so an IP with no phone appears too.
### Task C: phones page UI
- Views as segment links: `?view=phone` (default) / `?view=ip`. One search box matching phone digits (any of 0770 / 964 / Arabic digits / separators) OR IP text (substring of the stored IP incl. IPv6, lower-cased); applies in both views (phone view: phone or any linked IP; ip view: IP or any linked phone). Text of neither kind matches nothing.
- Filters (GET form, same look and patterns as OrdersFilterBar incl. `autoComplete=off` and key): state all/active/blocked; usage all/heavy/today; links: phone view all / more than one IP, ip view all / more than one phone / no phone; from-to dates on last activity. Chips with counts for الكل / استخدام عالي / محظورين. Clear link. Page size 24, pager; past the end redirects to the last page. Invalid params dropped.
- Order: heavy unblocked, heavy blocked, then the rest by last activity; within heavy: today's count desc, window total desc, last activity desc.
- Heavy card RED: solid `bg-brand` card, white text, the reason in words («اليوم 5 تصاميم», «صمّم 4 أيام من آخر 7»), inner IP/phone list and buttons on a white inner panel so every contrast stays AA. Not by colour alone: a labelled pill «استخدام عالي». Add the documented exception to docs/DESIGN_SYSTEM.md.
- Phone card shows today / 7 days / all designs; each linked IP: link to the IP view filtered by it, block/unblock. IP card: usage today / 7 days, linked phones each with link to the phone view, WhatsApp button and block; block/unblock IP; view designs.
- Block/unblock phone returns to the same list (view, filters, page) through a `back` value rebuilt from validated params (as `backQuery` in orders/filters.ts). IP block actions stay in place.
- The limit-alerts panel on /admin/designs is unchanged.
- ARCHITECTURE.md row updated.

## Review focus
1. Shared carrier IP: one IP with many phones must not make each phone heavy.
2. Storage without the new methods / failing usage: page still lists.
3. >1000 leads paging; stable order.
4. Search «0», «964», IP fragments such as «5.62», IPv6 «2001:db8», Arabic digits; hostile text.
5. Lead with no name/order: message reads well; no undefined/null/«بلا اسم».
6. Shop-day vs UTC around midnight.

## Corrections after review (override the text above)
- `aiListAllLeads` order is `last_at desc, phone asc` (a heavy phone is recent, so the cap never cuts one).
- `aiPhoneDays(sinceDay)` reads `phone, day` and filters on the stored `ai_generations.day` (always filled, equal to the Baghdad day), so it agrees with `ai_usage.day`.
- Group by `ipKey`; search every stored IP text of that key; an IP text may be empty.
- WhatsApp: "works like" is the click. Keep each button's current size and label where space is tight (customers table cell, design cards); elsewhere the full label. Wrap at PAGE level; update every importer and test of DesignGrid / CustomersTable.
- The repo is PUBLIC: fixtures, docs and commits use only invented phones and documentation IPs (192.0.2.x, 198.51.100.x, 2001:db8::).
- The heavy rule's numbers are named constants in one place.
