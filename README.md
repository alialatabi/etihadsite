# مطبعة سوفتي / Softy Printing

موقع عربي (من اليمين لليسار) لطلب ستيكرات مطبوعة على ورق A4. / An Arabic-only (RTL) site for ordering A4 sticker sheets.

---

## بالعربي (لصاحب المطبعة)

### شنو يسوي الموقع؟
الزبون يختار الشكل (دائري، مستطيل، أو مخصص)، يرفع تصميمه (PNG أو JPG أو PDF)، يكتب القياس بالسنتيمتر، فيشوف ورقة A4 مرتبة قدامه مع عدد الستيكرات بالورقة. بعدين يختار الخامة (ورقي أو بلاستك) ويكتب عدد الأوراق (أو يضغط زر اختيار سريع: 10 / 20 / 50 / 100)، وكل ما زاد العدد يزيد الخصم على سعر الورقة. يكتب اسمه وعنوانه ورقمه، ويرسل الطلب. الطلب يوصلك على تيليغرام، ويطلع لك ملف PDF جاهز للطباعة بالقياس الحقيقي.

**المصمم بالذكاء الاصطناعي:** الزبون ممكن بدال ما يرفع تصميم يكتب فكرته بخانة وحدة، والموقع يسوي له التصميم (بحد أقصى 5 تصاميم لكل زبون باليوم و300 للموقع كله، وتغيّرهم من الإعدادات). التصميم يكمل بنفس مسار الطلب. من لوحة الإدارة، صفحة **التصاميم**، تشوف كل التصاميم والعدّادات وتحظر أي عنوان IP. يحتاج `OPENAI_API_KEY`، وبدونه الميزة تنطفي والطلبات تشتغل عادي.

صفحة «شلون نشتغل؟» تحسب أرقامها من نفس محرك الترتيب، فإذا غيّرت الهامش أو الفراغات من الإعدادات تتغير الأرقام لحالها.

### تشغيل الموقع على جهازك
```bash
pnpm install
cp .env.example .env.local     # على ويندوز: copy .env.example .env.local
pnpm dev
```
افتح <http://localhost:3000>. افتح `.env.local` وغيّر كلمة سر الإدارة (`ADMIN_PASSWORD`) والمفتاح السري (`SESSION_SECRET`: نص عشوائي طويل).

### لوحة الإدارة
افتح `/admin` وسجّل الدخول بكلمة السر اللي حطيتها بـ `ADMIN_PASSWORD`. من هناك تشوف الطلبات وتنزّل ملفات الطباعة وتغيّر حالة الطلب (جديد، قيد الطباعة، مكتمل، ملغي).

بنفس اللوحة:
- **الإحصائيات:** الزيارات، الطلبات، المبيعات، من وين يجون الزبائن، وبأي خطوة يطلعون. العدّ بدون كوكيز وبدون حفظ أي معلومة شخصية.
- **الزبائن:** كل زبون طلب منك (الاسم، الرقم، العنوان، عدد طلباته ومجموعها). زر «تنزيل Excel» ينزّل القائمة كملف CSV يفتح ببرنامج Excel.

### شلون أغيّر السعر أو رقم الواتساب؟
من لوحة الإدارة: **الإعدادات**.
- **رقم الواتساب:** يتغير مباشرة، ويستخدمه زر «راسلنا على واتساب» العايم ورسائل الطلبات (ما يظهر بالهيدر والفوتر بعد).
- **رقم الهاتف، أوقات العمل، المنطقة:** تتغير مباشرة وتظهر بالفوتر.
- **الأسعار:** سعر الورقة لكل خامة (ورقي، بلاستك) وتقدر تطفّي خامة، أقل وأكثر عدد أوراق، شرائح الخصم حسب العدد، وأزرار الاختيار السريع. الافتراضي: ورقي 800 د.ع وبلاستك 1,500 د.ع للورقة، أقل طلب 10 أوراق، خصم 10% من 20 ورقة و15% من 50 و20% من 100.
- **«إظهار الأسعار للزبائن»:** مفعّل افتراضياً. إذا طفّيته الموقع يعرض «السعر يُحدد عند التأكيد» ولا يعرض أي رقم.
- **التوصيل:** 5,000 د.ع افتراضياً، تتغير من نفس الصفحة.
- **الهامش والفراغات بين الستيكرات:** من نفس الصفحة (الافتراضي: هامش 3 ملم؛ دوائر 2 ملم بين الأعمدة والصفوف متلاصقة).
- **رابط صفحة الموظفين:** يظهر بنفس الصفحة (بس إذا حطيت `STAFF_PAGE_KEY`). انسخه وارسله للموظفين فقط.

اكتب رقم الواتساب بالصيغة الدولية بدون + (مثال: `9647701234567`).

### شلون أسوي بوت تيليغرام لاستلام الطلبات؟
1. افتح تيليغرام وابحث عن **@BotFather**، اكتب `/newbot` واختار اسم للبوت. راح يعطيك **توكن** (نص طويل).
2. افتح البوت اللي سويته واضغط Start وأرسل له أي رسالة (إذا تريد الطلبات بكروب: أضف البوت للكروب وأرسل رسالة).
3. افتح بالمتصفح: `https://api.telegram.org/bot<التوكن>/getUpdates` وابحث عن `"chat":{"id":...}`. هذا هو **chat id** (ويكون سالب للكروبات).
4. بملف `.env.local`:
   ```
   ORDER_TRANSPORT=telegram
   TELEGRAM_BOT_TOKEN=التوكن
   TELEGRAM_CHAT_ID=الرقم
   ```
5. أعد تشغيل الموقع. اعمل طلب تجريبي وتأكد يوصلك.

قبل ما تسوي البوت خلّ `ORDER_TRANSPORT=console` (الطلبات تظهر بشاشة السيرفر فقط وتنحفظ بالإدارة).

### وين تنحفظ الملفات؟
بمجلد `./data` على نفس الجهاز (الطلبات، التصاميم المرفوعة، وملفات PDF). المجلد ما ينرفع على git. خذ منه نسخة احتياطية بين فترة وفترة.

**الحذف بعد 30 يوم:** شغّل هذا الأمر (يفضل مرة باليوم عبر Task Scheduler على ويندوز):
```bash
pnpm purge:orders
```
يحذف ملفات الطباعة PDF الأقدم من مدة الاحتفاظ (30 يوم افتراضياً) والملفات المرفوعة اللي ما صارت طلب. الطلبات وتصاميمها وقائمة الزبائن ما تنحذف (الطلبات القديمة قبل تاريخ `KEEP_DESIGNS_FROM` بس تنحذف كاملة مثل أول). حتى تشوف شنو راح ينحذف بدون ما ينحذف شي: `pnpm purge:orders --dry-run`.

### نصائح الطباعة (مهم)
- اطبع ملف PDF بحجم **100% / «الحجم الفعلي» (Actual size)**. لا تختار أبداً **«Fit to page»** أو «ملاءمة الصفحة»، لأنها تصغّر الورقة وتخرب القياس.
- الملف فيه التصاميم و**4 نقاط سودة بالزوايا** (علامات لمكينة القص بالكاميرا). المكينة تقرأ الورقة المطبوعة بس، فلا تحتاج ملف قص. لا تغطي النقاط ولا تقص أطراف الورقة.
- الستيكرات ما تقرب من النقاط (3 ملم فراغ حولها).
- رقم الطلب محفوظ بخصائص الملف (Metadata) وليس مطبوعاً على الورقة.
- مقاس الورقة 21 × 29.7 سم والهامش 3 ملم من كل جهة (الافتراضي)، والترتيب مركّز بالمنتصف.

### صفحة الموظفين (سرية)
رابطها `/staff/<المفتاح>` والمفتاح هو قيمة `STAFF_PAGE_KEY` (24 حرف أو أكثر). أي واحد عنده الرابط يفتحها، فلا تنشره. الموظف يرفع كذا تصميم (PNG أو JPG أو PDF)، يكتب القياس لكل تصميم، ويضغط «نزّل ملفات PDF» فينزل ملف PDF لكل تصميم (صفحة A4 وحدة بكل ملف)، فيه النقاط السودة وجاهز للطباعة والقص. إذا المتصفح سأل عن تنزيل أكثر من ملف اختار «سماح»، وكل تصميم بعد عنده زر تنزيل خاص بيه. الملفات تبقى بجهاز الموظف وما تنرفع للسيرفر. اطبع الملف بحجم 100% (Actual size). لتغيير الرابط غيّر `STAFF_PAGE_KEY` على Vercel وأعد النشر.

### الموقع على الإنترنت
- الرابط: **https://softy-print.vercel.app** (مشروع Vercel اسمه `etihad-print`).
- الطلبات والملفات والإعدادات محفوظة بـ **Supabase** (مشروع `etihad`)، مو على الحاسبة.
- لوحة التحكم: `https://softy-print.vercel.app/admin` بكلمة السر الخاصة بالموقع المنشور (غير كلمة السر المحلية).
- كل يوم تنحذف تلقائياً ملفات الطباعة PDF الأقدم من 30 يوم. الطلبات وتصاميمها (المرفوعة والمولّدة) وقائمة الزبائن تبقى.
- للنشر من جديد بعد أي تعديل: `vercel deploy --prod`.
- باقي: باقة **Vercel Pro** للاستخدام التجاري، و `ORDER_TRANSPORT=telegram` حتى توصلك الطلبات على تيليگرام.
- **Cloudflare Turnstile** (ضد الطلبات الوهمية) مو مكتمل: الفحص موجود بالسيرفر بس الموقع ما بيه خانة التحقق. لا تحط قيمة لـ `TURNSTILE_SECRET_KEY`، لأن وقتها كل الطلبات تنرفض.

---

## English (for the shop owner and developers)

### What it does
Customers pick a sticker shape (circle, rectangle with rounded or sharp corners, or custom die-cut), upload one design (PNG, JPG or PDF, first page only), enter the size in cm and see a live A4 preview with the per-sheet count. They pick a material (paper or plastic) and a number of sheets (typed, or a quick-pick button; the per-sheet price drops by volume discount tiers) and submit name, phone and address. The shop receives the order on Telegram plus a print-ready artwork-only PDF, and can manage orders, customers, statistics and settings in `/admin`.

**AI sticker designer.** Instead of uploading, a customer can describe the sticker in one text field. The server fixes the spelling of the text to print, shows it for review, then generates the artwork with OpenAI (`gpt-image-2.6-flare`) from a fixed prompt template; the result continues through the normal arrangement and order flow. Limits: 5 generations per IP and 300 for the whole site per day (editable in settings), a failed try is not counted. `/admin/designs` shows counters, a gallery of every generated design, alerts for IPs at the limit and an IP block button. Without `OPENAI_API_KEY` the feature is off and ordering is unaffected. See "AI sticker designer" in `docs/ARCHITECTURE.md`.

The «شلون نشتغل؟» page (`/how-it-works`) computes its numbers with the same layout engine (`computeLayout`) using the live settings, so it never drifts from the builder. With the defaults, a 3 cm circle gives 54 stickers per sheet.

### Stack
Next.js 16 (App Router), TypeScript, Tailwind v4, shadcn/ui (base-nova, RTL), pnpm. `pdf-lib` and `sharp` on the server, `pdfjs-dist` in the browser preview, zod, jose (admin session). Start with `docs/ARCHITECTURE.md` (how the code is organised and what must not change) and `docs/STACK_NOTES.md` (framework gotchas). `docs/PLAN.md` is the original, historical product plan.

### Run locally
```bash
pnpm install
cp .env.example .env.local
pnpm dev            # http://localhost:3000
```
Checks: `pnpm check` (runs `pnpm typecheck && pnpm test && pnpm lint && pnpm lint:rtl`).

### Environment
| Variable | Purpose |
|---|---|
| `ADMIN_PASSWORD` | Password for `/admin` |
| `SESSION_SECRET` | Long random string used to sign the admin cookie |
| `ORDER_TRANSPORT` | `console` (default) or `telegram` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Telegram delivery |
| `STORAGE` | `local` (files under `DATA_DIR`) or `supabase` (hosting) |
| `DATA_DIR` | Folder for `STORAGE=local` (default `./data`); also read by `pnpm purge:orders` |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Supabase project URL and **secret** key (server only), for `STORAGE=supabase` |
| `CRON_SECRET` | Bearer secret Vercel Cron sends to `/api/cron/purge` (16+ chars) |
| `TRUST_PROXY` | `1` on Vercel (per-customer rate limits from `x-forwarded-for`) |
| `OPENAI_API_KEY` | **Secret.** OpenAI key of the AI sticker designer (`/api/design/brief`, `/api/design/generate`). Empty = the designer is off; orders are never affected. `OPENAI_BASE_URL` is optional (tests only) |
| `STAFF_PAGE_KEY` | Secret key of the hidden staff page `/staff/<key>` (24+ chars; missing or shorter = the page is a 404). Generate with `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"` |
| `TURNSTILE_SECRET_KEY` | **Leave unset.** The check exists on the server only: no page renders a Turnstile widget or sends a token, so setting the secret makes every order fail with `captcha_failed`. `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is not read by any code yet |

### Admin and settings
`/admin` has five sections:
- **Orders** (`/admin`, `/admin/orders/<id>`): list, detail, downloads of the A4 PDF and the original design, status (جديد، قيد الطباعة، مكتمل، ملغي). The print PDF is removed after `retentionDays`; the order page then says so.
- **Designs** (`/admin/designs`): AI designer counters (today, month, all time), the gallery of every generated design with its idea, printed lines and order link, alerts for IPs that reached the daily limit, and block / unblock (stops generation only; the customer can still upload and order). The full IP is shown here by owner decision.
- **Statistics** (`/admin/stats`): visits, funnel, orders, revenue, sources, devices and cities for the last 7, 30 or 90 days, from first-party cookieless events.
- **Customers** (`/admin/customers`): one row per phone number with search and a governorate filter; «تنزيل Excel» downloads `GET /api/admin/customers` as CSV.
- **Settings** (`/admin/settings`; also shows the staff link when `STAFF_PAGE_KEY` is set): shop name, tagline, phone, WhatsApp (international digits, no `+`, e.g. `9647701234567`), hours, area, Telegram chat id; per-sheet price and on/off switch for each material, minimum and maximum sheets, volume discount tiers, quick-pick sheet counts, delivery fee; layout margin, gaps and rotation; retention days of the print PDF; the AI designer switch and its two daily limits.

Prices are shown while «إظهار الأسعار للزبائن» is on (the default). When it is off the site shows «السعر يُحدد عند التأكيد» and no number. The server always recomputes the price from the material and the sheet count; the browser never sends one.

### Telegram bot
1. Talk to **@BotFather**, `/newbot`, copy the token.
2. Send any message to the bot (or add it to a group and post).
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` and read `message.chat.id`.
4. Set `ORDER_TRANSPORT=telegram`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` in `.env.local`, restart.

### Data and retention
Local: orders, uploads, generated PDFs, settings, the customer list and analytics events live under `./data` (gitignored). Purge with `pnpm purge:orders` (`--dry-run` only lists); schedule it daily. It runs `scripts/purge-orders.ts`, which removes print PDFs and unused uploads older than the retention period (default 30 days). Orders and their design files, generated AI designs, customers and analytics events are kept (orders created before `KEEP_DESIGNS_FROM` in `src/config/defaults.ts` keep the old rule: removed whole).

Hosted (`STORAGE=supabase`): tables `orders`, `settings`, `events`, `customers`, `ai_usage`, `ai_generations`, `ai_blocks` and the private bucket `etihad` (schema in `supabase/migrations/`, RLS on with no policies, so only the secret key can touch them). Vercel Cron calls `GET /api/cron/purge` daily (`vercel.json`) with `Authorization: Bearer $CRON_SECRET`; it removes print PDFs older than `retentionDays`, uploads that no order or AI generation uses, direct uploads that were never committed (older than 3 h), analytics events older than 400 days, and AI usage counters (`ai_usage`) older than 400 days (the local `pnpm purge:orders` does not remove AI counters). Orders and their designs, AI generations and customers are never deleted (except orders created before `KEEP_DESIGNS_FROM`, which keep the old rule). `?dry=1` only reports.

Uploads on Vercel go browser → bucket through a one-time signed URL (`POST /api/upload/direct`, then `/api/upload/direct/commit`, where the server re-checks size and magic bytes), because Vercel caps request and response bodies at 4.5 MB. Admin downloads redirect to 60-second signed links for the same reason.

### Printing
The PDF contains the artwork and the 4 black cutter dots (5 mm wide, centre 7 mm from both nearest edges, in the `sk_marks` layer); no cut paths, tick marks or text. The plotter's camera reads only the printed paper, so no cut file is needed. Print at 100% / "Actual size", never "Fit to page" (shrinking moves the dots off the plotter's template; the PDF also asks viewers not to scale). The order id is stored in the PDF metadata.

### Staff page
Employees open the hidden link `/staff/<STAFF_PAGE_KEY>` (shown to the owner in `/admin/settings`), add several designs, type a size for each and download one PDF file per design (one A4 page each, with the dots; the owner changed this on 2026-11-12 from a single multi-page PDF). It is built in the browser; nothing is uploaded. Same layout rules as the website, so counts match. Not in the sitemap or robots.txt, `noindex`, and ignored by analytics. Change the link by changing the variable on Vercel and redeploying.

### Layout rules (defaults, editable in settings)
A4 21 × 29.7 cm, 3 mm margin, 4 cutter dots (stickers keep 3 mm away from them), block centred. Circle: 2 mm between columns, rows touching. Rounded rectangle: 2 mm. Sharp rectangle: 0. Custom: 2 mm and requires a transparent PNG.

### Icons and metadata
The icons (`src/app/{favicon.ico,icon.png,apple-icon.png}` and `public/icon-*.png`) are committed files derived from `public/brand/softy-mark.png`. No script generates them: to change the logo, replace those files by hand. The Open Graph image (`src/app/opengraph-image.tsx`) reads `public/brand/softy-logo.png` and adds Latin text, so it needs no Arabic font at build time. `metadataBase` is not set in the root layout, so the sitemap URLs are relative paths.

### Deployment
Live at https://softy-print.vercel.app (Vercel project `etihad-print`, region `bom1` next to the Supabase project `etihad` in ap-south-1). Production env: `STORAGE=supabase`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `CRON_SECRET`, `ORDER_TRANSPORT=console`, `TRUST_PROXY=1`, `STAFF_PAGE_KEY`, and (after the AI designer ships) `OPENAI_API_KEY`. Redeploy with `vercel deploy --prod`. `.vercelignore` keeps `data/`, `.env*` and test output out of uploads.

**Before deploying the WhatsApp-offers opt-in:** apply `supabase/migrations/20261122000000_marketing_opt_in.sql` on the production Supabase project FIRST. The new code falls back to the old `upsert_customer` when the migration is missing (customers are still recorded), but then nobody's opt-in is stored and those customers would have to opt in again. The migration is additive (two columns and a new function `upsert_customer_v2`; the old function stays).

**Production checklist for the AI designer** (also in `docs/ARCHITECTURE.md` section 9):
1. Apply `supabase/migrations/20261121000000_ai_designer.sql` on the live Supabase project **before** deploying the code (the code needs the new tables and RPCs). After the deploy, on the live site, run `GET /api/cron/purge?dry=1` with `Authorization: Bearer $CRON_SECRET` and open `/admin/designs`: both must answer 200 (this confirms PostgREST reads the `count` column). Then make one test generation.
2. Set `OPENAI_API_KEY` in Vercel (use a fresh key, not one pasted in chat; set a monthly budget on the OpenAI account).
3. Set `KEEP_DESIGNS_FROM` in `src/config/defaults.ts` to the deploy instant or slightly **earlier**, never later (orders before it keep the old delete rule), and commit it with the deploy.
4. Rollback warning: before rolling back to a deployment older than the AI designer, set `retentionDays` to 3650 in `/admin/settings` first (the old purge deletes orders and designs, which are now kept forever).

**Before deploying the staff designer (AI designer v2, `/team`):** apply `supabase/migrations/20261126000000_staff_designer.sql` on the production Supabase project FIRST. It adds the `staff_accounts` table, widens the `ai_usage` kind check to the staff kinds and adds `instructions` and `staff_id` to `ai_generations`. Customers keep working without it (a generation insert that fails on the new columns is retried without them), but `/team/login` and `/admin/staff` then say the feature is not ready. No new environment variable is needed (the session uses `SESSION_SECRET`). After the deploy open `/admin/staff`, add the staff accounts and give them the `/team/login` link.

**Before deploying the phone gate + protected previews (2026-12-01):** apply `supabase/migrations/20261201000000_phone_gate.sql` on the production Supabase project FIRST. It adds `ai_generations.phone`, the `ai_leads` / `ai_lead_ips` tables and the `ai_touch_lead` RPC. Customers keep working without it, but no phone is saved and `/admin/designs/phones` shows the not-ready notice. After the deploy make one AI design on the live site, enter a phone at the gate, and check that the number appears on `/admin/designs/phones` with your IP and on the design's card in `/admin/designs`.

Still open: Vercel **Pro** (Hobby forbids commercial use), `ORDER_TRANSPORT=telegram`, a Turnstile client widget (until one exists keep `TURNSTILE_SECRET_KEY` unset, see the table above), and a cross-instance rate limiter (the in-memory one is per serverless instance; a Vercel Firewall rate-limit rule on `/api/upload/direct` and `/api/orders` covers it).

### Copy
All Arabic text lives in `src/content/ar/*` and is pinned by `tests/unit/golden/copy.golden.test.ts`. `docs/copy-review.md` is a historical review of the first wording.

## ملاحظات أمان وإعدادات إضافية / Security and extra settings

- **كلمة السر والمفتاح السري:** السيرفر يرفض القيم القصيرة أو قيم المثال. `ADMIN_PASSWORD` لازم 8 أحرف على الأقل، و`SESSION_SECRET` 32 حرف على الأقل. ولّد مفتاح عشوائي بهذا الأمر:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- **`TRUST_PROXY`:** افتراضياً `0`، يعني الموقع يتجاهل ترويسة `x-forwarded-for` ويستخدم حدود عامة لكل مسار. إذا شغّلت الموقع خلف nginx أو Caddy حط `TRUST_PROXY=1` حتى تصير الحدود لكل زبون على حدة.
- **Secrets:** the server rejects short or placeholder values: `ADMIN_PASSWORD` needs 8+ characters and `SESSION_SECRET` 32+ characters (generate one with the command above).
- **`TRUST_PROXY`:** default `0` ignores `x-forwarded-for` and applies global per-route rate limits. Behind a reverse proxy (nginx/Caddy) set `TRUST_PROXY=1` for per-IP limits. Details in `docs/STACK_NOTES.md`.
- **Uploads** must send a `Content-Length` header (browsers always do); bodies are size-capped before parsing.
- **Tests:** `pnpm test` (unit), `pnpm test:coverage` (unit with a coverage report in `./coverage`), `pnpm e2e` (Playwright; starts a dev server on port 3199 with `./data-e2e`; if a local `data-e2e/settings.json` still has a 7 mm margin, delete it first). `tests/unit/golden/` pins current behaviour; see `docs/ARCHITECTURE.md` before updating a snapshot there.
