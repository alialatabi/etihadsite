# Phone gate + protected AI previews — spec (2026-12-01)

Owner request (Arabic, 2026-12-01): after a customer's FIRST AI design, show a dialog over a blurred page that cannot be closed until they enter a phone number and press «استكمال التصميم». Customer previews must be low resolution and protected so nobody designs here and prints elsewhere.

## Owner decisions
- Gate only for AI designs on the public builder. Uploaded designs («عندي تصميم جاهز») are never gated or watermarked.
- A faint, repeated «مطبعة سوفتي» watermark sits on the customer preview.
- The phone is not sent to Telegram. It shows in /admin/designs:
  - every design is linked to its phone;
  - each phone lists the IPs it designed from;
  - the owner can block a phone.
- Blocking a phone never auto-blocks its IPs. The IPs are listed with the existing «احظر» IP button next to them.
- The gate is asked once per device. The phone is prefilled at checkout.
- No OTP, no Meta Lead event, no Telegram.
- Staff (/team, /staff) and admin keep full resolution and no guards.

## Core rule
Once the browser holds only a watermarked preview, **no path may let browser bytes become the print file** for a protected (customer AI) design. This is enforced on the server (the order route guard below), not only in the client.

## 1. Generate response (contract change, report under invariant 7)
- `GenerateResponse` in `src/lib/types.ts`:
  - `png` becomes optional;
  - add `preview?: string` (base64 PNG);
  - add `protected?: true`.
- **Customer actor** (`staffId === null`) returns `{ ok, uploadId, preview, pxWidth, pxHeight, remainingToday, protected: true }`, in that key order. There is **no `png`**, so a tab opened before the deploy fails loudly (`pngFileFromBase64(undefined)` throws, and an error box shows) instead of silently using the preview as the print file.
- **Staff actor** stays byte-identical to today (`png` = the stored file), and the tests assert it.
- `pxWidth`/`pxHeight` are always the true stored print-file pixels.

## 2. Preview maker (server)
New file `src/lib/ai/preview.ts` (`import 'server-only'`) exports `makeProtectedPreview(png: Buffer, shape): Promise<{ png: Buffer; width: number; height: number }>`.

**Scale.** `scale = min(1, sqrt(AI_PREVIEW_MAX_PIXELS / (w*h)), AI_PREVIEW_MAX_LONG / max(w,h))`.
- The constants live in `src/lib/ai/config.ts`: `AI_PREVIEW_MAX_PIXELS = 262_144` (512²) and `AI_PREVIEW_MAX_LONG = 1600`.
- The cap is by area, so a 10:1 outpainted sticker stays readable instead of becoming a sliver.
- Resize with sharp (lanczos). Never upscale.

**Watermark.** Composite the tile with `tile: true`.
- Use `blend: 'atop'` when the image has alpha (custom shape), so transparent pixels stay untouched and the trim box stays the same. Otherwise use `'over'`.
- Output is PNG, keeping alpha for custom shapes (the client `decodeDesign` needs alpha for custom → `no_alpha` otherwise).

**Tile.**
- Pre-render it once with `scripts/make-watermark-tile.ts`: SVG text «مطبعة سوفتي», rotated about -30°, white fill (~0.35 opacity) with a thin dark stroke (~0.25 opacity), so it shows on both light and dark designs. It is about 200×130 px, tuned so a 512 px preview shows about 3 repeats across.
- The script writes `src/lib/ai/watermark-tile.ts` → `export const WATERMARK_TILE_PNG_BASE64 = '…'`.
- **Never render Arabic text with sharp at runtime** (Vercel has no Arabic fonts), and never read it from `public/`.
- The generated module is committed. It is run locally on Windows, which has Arabic fonts.
- Verify by rendering previews of a black design and a white design and looking at the PNGs.

**Upload meta.** In `runGenerate` for customers, the generation upload's meta gets `protected: true` (`StoredFileMeta.protected?: true`, an optional field).

## 3. Phone on generate + blocking
- The customer generate route body accepts an optional `phone?: string`. The team route ignores it.
- The server normalises it with `normalisePhone`. An invalid phone is **ignored**, not an error.
- **Customers only, before `reserve_ai`:** if a valid phone is given and `aiIsPhoneBlocked?.(phone)` is true, return exactly the same response as an IP block.
  - A missing method or table means "not blocked" (fail open), with `reportError` given a fixed code only.
  - Staff are never checked.
- After a successful generation with a valid phone:
  - store `phone` on the `ai_generations` row (`AiGenerationRecord.phone?: string | null`);
  - call `aiTouchLead?.(phone, ip, ipKey, true)`. This is best effort and never fails the generation.
- **A phone never goes to logs, Sentry or `reportError` messages.**

## 4. New route `POST /api/design/lead`
- **Body:** `{ phone: string, uploadId?: string }`.
- **Checks, in order:**
  1. `aiRequestRejection` (same-origin + JSON);
  2. limiter `lead` (generous: 20 per 10 min per IP; follow the existing `SCALED`/`BACKFILLED`/`Limiters` pattern in `src/lib/rate-limit.ts`);
  3. `readJsonCapped`;
  4. zod.
- **Errors:**
  - an invalid phone returns `400 { ok:false, error:'invalid_phone' }`;
  - a limiter refusal returns 429 with the existing pattern.
- **Then:**
  1. call `aiTouchLead?.(phone, ip, ipKey, false)`;
  2. if `uploadId` matches `ID_RE` and `aiGetGeneration(uploadId)` is a customer row (`staffId` null/undefined) whose `phone` is empty, call `aiSetGenerationPhone?.(uploadId, phone)` and count it as a design for the lead (`aiTouchLead` with `design=true` instead of false in this case).
- **Any storage failure still returns `{ ok: true }`** (best effort, a fixed code to `reportError`).

## 5. New route `POST /api/design/stretch`
- **Body:** `{ uploadId, widthUm, heightUm }`. The ints are bounded like the order schema spec.
- **Rejected:** same-origin, plus limiter `stretch`.
- **Allowed** only when the upload's meta has `protected: true`, or `aiGetGeneration(uploadId)` is a customer row.
- **Behaviour:**
  1. read the stored original;
  2. stretch it **exactly like `src/lib/design/stretch.client.ts`** (port its math to sharp: same target pixel size and fit, alpha kept for custom);
  3. save a new upload with meta `{ mime:'image/png', originalName:'ai-stretch.png', derivedFrom: uploadId, protected: true }`;
  4. return `{ ok:true, uploadId: newId }`.
- **Missing upload:** `404 { ok:false, error:'upload_missing' }`.
- Add `StoredFileMeta.derivedFrom?: string` (optional).

## 6. Order route guard (`src/app/api/orders/route.ts`)
- If `req.aiUploadId` is present and that upload's meta has `protected: true`, then `req.uploadId` must equal `req.aiUploadId` or be an upload whose meta has `derivedFrom === req.aiUploadId`.
- Otherwise reject with the route's existing error format, using code `design_expired` (HTTP 409).
- Apply the same rule in the multi-design path if it carries `aiUploadId`.
- Generations made before the deploy have no `protected` meta and are unaffected.

## 7. Data: migration `supabase/migrations/20261201000000_phone_gate.sql`
It carries the "APPLY THIS BEFORE DEPLOYING" header like `20261126000000_staff_designer.sql`.

- `alter table ai_generations add column if not exists phone text check (phone ~ '^964[0-9]{10}$')`, plus an index on `phone`.
- `ai_leads(phone text primary key check (...), first_at timestamptz not null default now(), last_at timestamptz not null default now(), designs int not null default 0, blocked boolean not null default false, blocked_at timestamptz)`.
- `ai_lead_ips(phone text not null references ai_leads(phone) on delete cascade, ip_key text not null, ip text not null default '', first_at, last_at, count int not null default 1, primary key (phone, ip_key))`.
- RPC `ai_touch_lead(p_phone text, p_ip text, p_ip_key text, p_design boolean)` upserts the lead (`last_at`, `designs + case when p_design`) and the ip row (`count+1`, `last_at`, `ip`) atomically. It skips the ip row when `p_ip_key` is empty.
- RLS on, no policies, revoke from anon/authenticated, `security invoker`, execute granted to `service_role` only. Mirror `reserve_ai`.
- **Retention:** leads and lead IPs are kept and never purged, like `customers`. `ai_generations.phone` goes with its row under the 7-day rule.

**Types** (`src/lib/types.ts`, all optional or additive):
- `AiLeadIp { ipKey, ip, firstAt, lastAt, count }`
- `AiLeadRecord { phone, firstAt, lastAt, designs, blocked, blockedAt: string | null, ips: AiLeadIp[] }`
- `AiGenerationFilter.phone?: string`

**`StorageAdapter`** gets optional methods, always called with `?.`:
- `aiTouchLead?(phone, ip, ipKey, design: boolean): Promise<void>`
- `aiSetGenerationPhone?(uploadId, phone): Promise<void>`
- `aiListLeads?(opts: { limit: number; search?: string }): Promise<AiLeadRecord[]>`
- `aiGetLead?(phone): Promise<AiLeadRecord | null>`
- `aiSetLeadBlocked?(phone, blocked: boolean): Promise<void>`
- `aiIsPhoneBlocked?(phone): Promise<boolean>`

**Adapters:**
- **Supabase:** the unknown-column retry in `aiRecordGeneration` also strips `phone`. A missing table or RPC must not break generation or order.
- **Local** (`local.ts`: relative imports only, no server-only): `data/ai/leads.json`.

## 8. Client
**Lead store.** New file `src/components/builder/lead-store.ts`.
- localStorage key `ub:lead:v1` = `{ v:1, phone:'9647…', savedAt }`, with `loadLead()`, `saveLead(phone)` and validation.
- This is a deliberate exception to "phone never in localStorage", and it is in the owner report.

**`useAiDesign`** (shared with /team; keep the change response-driven):
- If `res.protected && res.preview`:
  - `file = pngFileFromBase64(res.preview)`;
  - `pxScale = res.pxWidth / previewWidth`, where `previewWidth` is read from the PNG IHDR (new helper `pngSize(bytes)`);
  - `AiResultData` gets `protected?: true` and `pxScale?: number`.
- If neither `png` nor `preview` is present → generic error.
- The request body includes `phone` when `host.leadPhone?.()` returns one.
- `accept` passes `protected`/`pxScale` to `host.acceptAi`.

**`useBuilder`:**
- New state `aiProtected` and `aiPxScale`.
- `loadDesign` with AI opts multiplies the decoded `pxWidth`/`pxHeight` (and the trim/DPI dimensions) by `pxScale`, so DPI, `aiAcceptedSize` and `aiSizeDrifted` behave exactly as with the full file.
- Both are persisted as optional fields in the draft form and re-applied on reload restore and on shape-change re-decode. Old drafts without them behave as today.
- **Stretch:** when the design is protected, `prepare` calls `/api/design/stretch` and gets an uploadId. `submitFlow` uses it without uploading any file.
- **`upload_missing`:** for a protected design, show the new error `design_expired` and never re-upload.
- Expose `leadPhone()` and `rememberLead(phone)`.
  - `rememberLead` saves to the lead store and fills `fields.phone` with the local format if empty.
  - On mount, a stored lead prefills `fields.phone` when empty, without breaking the restore effect.

**`PhoneGateDialog`** (`src/components/builder/ai/PhoneGateDialog.tsx`), mounted from `Builder.tsx` (public builder only):
- **Open when:** an AI result is shown (`ai.result && resultShown(ai.phase, true)`) and there is no stored lead.
- **Non-dismissable:**
  - controlled `open`, `onOpenChange` ignoring close reasons, `disablePointerDismissal`, no close button;
  - overlay `bg-black/40 backdrop-blur-md`, built from `DialogPortal`/`DialogOverlay` plus a base-ui Popup (do not edit `src/components/ui/dialog.tsx`);
  - `dir="rtl"`.
- **Form:**
  - a phone input like checkout (`+964` prefix in `<Ltr>`, `type="tel"`, `dir="ltr"`, `inputMode="numeric"`, `autoComplete="tel-national"`);
  - an error under the field;
  - the submit button «استكمال التصميم».
- **Submit:**
  1. `normalisePhone`; if invalid, show the error;
  2. otherwise POST the lead with `{ phone, uploadId: ai.result.uploadId }` and an 8 s timeout;
  3. on any outcome except `400 invalid_phone`, call `rememberLead` and close. A server outage, missing migration or 429 never traps a customer.
- While the gate is open, accept/retry cannot run: guard in `Builder`/`AiResult`, not in the shared hook.

**Capture guard** (new file `src/components/builder/protect.tsx`):
- `useCaptureGuard()` returns `hidden`, which is true on window `blur`, `document.hidden`, the PrintScreen key (for about 1.5 s) and `beforeprint`, and false again on `focus`/`visible`/`afterprint`.
- `ProtectedFrame`:
  - `onContextMenu`/`onDragStart` call `preventDefault`;
  - classes `select-none [-webkit-touch-callout:none]`;
  - child images get `pointer-events-none`, `draggable={false}` and a transparent overlay div above them;
  - it applies a strong blur when `hidden`.
- `@media print`: hide `.design-protected`.
- **Apply to the builder's design views:** the AI result `DesignImage`, the `DesignStep` thumbnails, `MultiSizeStep`, `PreviewPanels` (panel, mobile, full-screen dialog), plus `SheetPreview`/`MultiSheetPreview` **only through a new `protect?: boolean` prop** (default false), so the staff `StaffCard`/`ReceiptCard` stay unchanged.
- The a11y rules stay: `alt={builder.ai.resultAlt}`, no `alt=""` inside the AI result, and the live region keeps its attributes.

**AI result note** (under the image): «هذي معاينة بجودة قليلة وعليها علامة مائية. الطباعة تكون بالجودة الكاملة وبدون العلامة.»

## 9. Copy (`src/content/ar/*`; the owner approved this feature, so the copy golden is updated once)
**`builder.phoneGate`:**
- `title` «تصميمك جاهز! اكتب رقمك حتى نكمل»
- `body` «اكتب رقم موبايلك حتى نحفظ التصميم باسمك ونتواصل وياك إذا احتجت مساعدة.»
- `label` «رقم الموبايل»
- `placeholder` «770 123 4567»
- `button` «استكمال التصميم»
- `invalid` «اكتب رقم موبايل عراقي صحيح يبدأ بـ 07»
- `note` «رقمك يبقى عدنا وما ننطيه لأحد.»
- `sending` «لحظة…»

**`builder.ai`:**
- `previewNote` (the text above)
- `errors.design_expired` «هذا التصميم انحذف لأن مضى عليه وقت. سوّي تصميم جديد.»

**Admin** strings for the phones page and card in `src/content/ar/admin.ts`, including a lead WhatsApp text without an order number.

## 10. Admin
**/admin/designs cards:**
- When `d.phone` is set and there is no order, show the phone (`formatPhoneLocal` in `<Ltr>`), a WhatsApp link, and a link «تصاميم هذا الرقم» (`?phone=…`).
- When there is an order, keep today's display.

**Filter:**
- `phone` param in `parseDesignFilters`, plus `generation-filter` in both adapters (`phone=eq.`).
- The text search also matches the generation phone digits.

**New page `/admin/designs/phones` «أرقام الزبائن»** (`requireAdmin()` first):
- linked from the designs page header;
- lists leads, latest first, searchable by digits;
- for each lead: phone, design count, first/last seen, blocked state, its IPs (ip, count, last), each with the existing block-IP action, block/unblock phone, «عرض التصاميم», and WhatsApp.

**Actions:** `blockPhoneAction` and `unblockPhoneAction` (`requireAdmin()`, zod `^964\d{10}$`, `revalidatePath`).

## 11. Tests (`CI=1 pnpm check` must pass)
**New tests:**
- the preview maker: size caps, alpha preserved, and transparent pixels untouched for custom;
- the generate route (customer gets `preview` + `protected`, no `png`; staff byte-identical);
- the phone block (customers only, fail open);
- the lead route;
- the stretch route;
- the order guard (a protected design never prints from a non-derived upload);
- the lead store;
- `pngSize`;
- the gate open/close logic as a pure helper;
- the `pxScale` DPI equivalence.

**Updates:** the copy golden (one file), the generate-route tests, the `bStub`/`aiStub` stubs, and the e2e helpers/specs (fill the gate).

**Untouched:** the byte-pinned PDF/layout files.

## Non-goals
OTP, Telegram, Meta Lead, gating uploads, protecting staff/admin views, auto-blocking IPs.
