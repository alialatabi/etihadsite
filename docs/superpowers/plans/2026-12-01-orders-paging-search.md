# Orders list: smaller preview, paging, search, filters

**Goal (owner, 2026-12-01):** shrink the card preview; split /admin into pages; search and filters. No deploy, no migration, no new dependency.
**Follows:** 2026-12-01-order-cards-whatsapp (paging was a non-goal there; the owner has now asked for it: update that spec line and ARCHITECTURE).

## Decisions
- Filtering and paging happen in storage (never in the browser, never on top of `listOrders`, which stays untouched: golden-pinned, capped at 1000, used elsewhere).
- Page size 12 (`ORDERS_PAGE_SIZE` in config/defaults.ts).
- Filters: text search (name, order number, phone), status, from/to date (shop days), material, governorate, Telegram (sent / not sent). Query parameters: q, status, from, to, material, gov, tg, page. Bad values are dropped, never thrown.
- Status is a row of chips (links) on top, «الكل» + the four statuses, each with its count under the OTHER active filters; they keep the other filters and drop `page`. Search box + submit are always visible; the rest sits in a native `<details>` («فلاتر»), open when one of them is active, showing the number of active ones. Plain GET form, no client JS, hidden `status` input so a search keeps the chip. «امسح» link when anything is active. One line with the number of results when anything is active.
- Pager: previous / next links plus «page / pages»; links keep every filter. `page` past the end: redirect to the last page (same filters). The page fetches rows+total in one request; the counts in parallel, and failed counts only hide the numbers.
- Two empty states: no orders at all (`admin.orders.empty`) vs no result for these filters (+ clear link).
- `admin.orders.capped` and its notice go away from this page (string stays: pinned). `ORDERS_LIST_CAP` stays for the designs search.
- Card: preview box 120 CSS px wide next to the facts inside ONE panel (facts in one column beside it, preview at the inline end, both at 360px without overflow); actions stay below. Purged order: the facts then the InfoStrip, no preview box. `PREVIEW_CSS_WIDTH.card` 120, max-w 120px everywhere. The loading/error text must fit the small box. Facts with long text wrap.
- A status save or Telegram send that makes the card leave the filtered list must still be confirmed: a live region + visible note ABOVE the list (in a client provider that survives the refresh; can live in WhatsappPickerProvider's neighbour, e.g. `OrdersNotice.tsx`) says «انحفظت حالة الطلب {no}.» when the card unmounts; focus goes to that note (tabIndex -1) only if focus was inside the removed card. When the card stays, behaviour is as today (message on the card only).
- If the saved card was the last one on the last page, the redirect-to-last-page rule handles the refresh: verify it in a browser.

## Task A: storage
Create `src/lib/storage/order-filter.ts` (pure, relative imports only, modelled on generation-filter.ts; reuse phoneDigitsOf, export/reuse cleanSearchText and parseDate from there rather than copying). `OrderListFilter` in types.ts: `{ search?: string; status?: OrderStatus; since?: string; until?: string; material?: Material; governorate?: string; telegram?: 'sent' | 'unsent' }`; `StorageAdapter.listOrdersPage?(q: { limit: number; offset: number } & OrderListFilter): Promise<{ rows: OrderRecord[]; total: number }>` (optional only if a required one breaks a golden file's typecheck; otherwise required).
- `searchPattern(text)`: ONE regex source used by both adapters. Each character: letters of [اأإآٱ], [هة], [يىئ], [وؤ] become their class; every digit becomes its class of three scripts ([0٠۰]); tatweel and tashkeel in the query are dropped; anything that is not a letter, number, space or `-` becomes `.`; a run of spaces becomes ` +`. So no metacharacter, quote or backslash can ever reach PostgREST or Postgres. Empty pattern = search matches nothing.
- Supabase: `or=(record->customer->>name.imatch."p",record->>displayNo.imatch."p",record->customer->>phone.like."*digits*")` (phone clause only for phone-like text), whole value percent-encoded; status `record->>status=eq.`; material `record->price->>material=eq.`; governorate `record->customer->>governorate=eq.<encoded, validated against the site's list>`; telegram sent `record->notified->>telegram=eq.sent`, unsent `or`-safe `not.eq.sent` INCLUDING rows where it is null; dates on created_at; order `created_at.desc,order_id.desc`; Range + Prefer count=exact + 416 handling + limit 0 count exactly like aiListGenerations. Mind that two `or=` parameters combine with AND. Verified live (syntax): imatch / like / eq / neq on these json paths, nested in or=(), are accepted by the project's PostgREST.
- Local: same predicate in memory (`matchesOrderFilter`), same order and tie-break.
- Tests: pattern (hostile input: comma, parentheses, quotes, backslash, *, %, emoji, lone surrogate, 100+ chars), parity table local vs. expected, exact URLs, 416, limit 0, paging stable with equal created_at, null telegram, invalid values = no rows and no request.

## Task B: page and card
Create `src/app/admin/orders/filters.ts` (parse + query string; reuse shopDayStartIso/EndIso and pageFromParam from designs), `OrdersFilterBar.tsx` (server), `OrdersPager.tsx` or inline, `OrdersNotice.tsx` (client), new copy file `src/content/ar/orders-list.ts` (imported directly; Iraqi dialect; reuse existing strings where they exist). Modify admin/page.tsx, OrderCard, SheetPdfPreview, sheet-preview-logic, OrderStatusControl, TelegramCell, config/defaults.ts, docs/ARCHITECTURE.md, the earlier spec. Dates where from > to: swap them. Rewrite (not delete) the page tests that mock listOrders; extend tests/e2e/admin.spec.ts (search by the created order's number, status filter, no-result state, status change under a filter shows the notice). Links must be `prefetch={false}` (force-dynamic page with counts). DESIGN_SYSTEM: no red primary, 44px targets, 14px min text, ink focus outline, logical utilities. The filter bar must be short on a phone: search row + chips only (chips scroll or wrap, no page overflow).

## Review Focus
1. Arabic variants («احمد» finds «أحمد»), Arabic digits in an order number, phone typed as 0770 / +964 / ٠٧٧٠.
2. Hostile search text can neither error nor widen the filter.
3. Order counted and listed consistently; page N after deletes / status changes.
4. Nothing of the unfiltered list reaches the browser; requireAdmin first.
5. 360px: no horizontal scroll; card clearly shorter than before (about 1290 px at 390).
