# ZUJ Faculty of Business Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn EcoWasteAI into a working pilot for the Al-Zaytoonah Faculty of Business: real building, QR stations, three private account spaces, an operations agent that follows up the waste company, an awareness agent, a stronger sorting game, and a meeting pack.

**Architecture:** Rules live in Postgres (SECURITY DEFINER functions, RLS) so they are testable in PGlite; Edge Functions (Deno) only schedule, call those functions and write MSA text with Gemini (with fixed fallbacks); the React site adds a Faculty page, a staff area and a provider portal, and rebuilds the home page over a video of the real faculty.

**Tech Stack:** React 19 + Vite, Supabase (Postgres 15, RLS, pg_cron, Auth email OTP), Deno Edge Functions, Gemini, Playwright, node:test, PGlite.

**Spec:** `docs/superpowers/specs/2026-12-20-zuj-business-pilot-design.md`

## Global Constraints

- Deadline: everything working on the demo tenant by 2026-12-25.
- All Arabic copy is Modern Standard Arabic; every new strings file is added to the dialect guard in `src/lib/__tests__/copy.test.js`; generated agent text passes the Deno dialect regex in `supabase/functions/tests/agent_copy.test.ts`.
- Zero cost: free tiers only (Supabase, Netlify, Gemini free tier). No new paid services.
- Browser never writes points or operations rows directly; writes go through SECURITY DEFINER functions with explicit `revoke … from public, anon` and grants.
- Community roles (`student`, `faculty`, `staff`) can never read `pickup_requests`, `providers`, `station_scans` of others, `campaigns`, accumulation or provider reports.
- A provider reads only its own `pickup_requests` and the stations those requests reference.
- Staff roles (`facilities`, `admin`, `provider`) come only from email-bound invites on universities where `invite_codes_allowed = false`; codes keep working only where it is `true` (the old demo university).
- Migrations are additive; enum values are added in their own migration file (Postgres cannot use a new enum value in the same transaction).
- Phone first; no sideways scroll at 360, 390 and 1366 px in Arabic and English on every new page.
- Initial JS stays ≤ 250 KB gzip (existing manifest e2e test).
- Times: the pilot runs in Amman (`Asia/Amman`); "today" for the daily challenge and routine pickups is the Amman date.
- Matterport model: `AbQNVxxUzHQ`; base embed URL `https://my.matterport.com/show/?m=AbQNVxxUzHQ&play=1`.
- QR link format: `https://<site>/?s=<qr_token>`; scan window for full points: 15 minutes; photo without a recent scan: half points (rounded down) only at universities with at least one `active` station.
- Pickup defaults: `pickup_threshold_kg` 15 per material (paper, plastic, metal); provider `ack_hours` 24, `pickup_hours` 72; escalation 24 hours after the reminder.
- Daily challenge: 5 items; practice: 10 items; baseline: first round of 10 items; re-test offered 14 days after the baseline; faculty ranking: daily-challenge accuracy over 7 days, minimum 5 players.

## Review Focus

1. **A student opens a QR link before onboarding** (no profile yet): the scan must survive onboarding and still count for full points within 15 minutes. → Task 9, test `qr scan before onboarding is applied after it`.
2. **An invite email typed with different case or spaces** (`Yara@Gmail.com ` vs `yara@gmail.com`): redemption must still match. → Task 2, test `email-bound invite matches case-insensitively`.
3. **The operations run fires twice in the same hour** (cron retry or "run now" pressed twice): no duplicate requests, reminders or escalations. → Task 3, test `operations_tick is idempotent`.
4. **A provider acts on another provider's request, or collects twice**: refused; the weight is not overwritten. → Task 3, test `provider cannot touch other requests or collect twice`.
5. **Around midnight in Amman** (21:30–23:59 UTC): the daily challenge items and "counted once per day" use the Amman date, not UTC. → Task 4 (`daily challenge uses the Amman date`) and Task 11 (`dailyItems uses the Amman date`).

---

### Task 1: Stations, QR scans and station-verified points

**Files:**
- Create: `supabase/migrations/20261221120000_stations.sql`
- Modify: `tests/sql/helpers.mjs` (load new migrations in `freshDb`, export their paths)
- Test: `tests/sql/stations.test.mjs`

**Interfaces:**
- Produces:
  - `locations` columns: `floor text`, `tour_url text`, `status text not null default 'active' check (status in ('proposed','active'))`, `qr_token text unique` (default `encode(gen_random_bytes(12),'hex')`), `photo text`.
  - `station_scans(id uuid pk, user_id uuid → auth.users, university_id uuid, location_id uuid → locations, created_at timestamptz default now())`, RLS: read own.
  - `record_station_scan(p_token text) returns jsonb` (authenticated): `{ location_id, name, floor, status, university_id }`; raises `invalid_station` for unknown token or a token of another university than the caller's profile; raises `no_profile` when the caller has no profile.
  - `recycling_events.verification` check widened to `('station','photo','self_reported')`.
  - `log_recycling_event(...)` same signature as today (`p_user, p_item, p_category, p_bin, p_quantity, p_location, p_source, p_image_hash`): if the user has a scan of an `active` station of their university in the last 15 minutes and a photo hash is given → `verification='station'`, full points, `location_id` = that station (when `p_location` is null); photo without such a scan → `'photo'`, half points (`floor(points/2)`) only when the university has ≥1 active station, otherwise full as today; no photo → `'self_reported'`, 0.
  - `stations_public(p_university uuid) returns table(id, name, floor, status, tour_url, photo, materials)` (authenticated, own university only).

- [ ] **Step 1: Write failing tests** in `tests/sql/stations.test.mjs`: `scan of active station then photo log gives station verification and full points` (expect `verification='station'`, `points=10`, `location_id` = station); `photo without scan gives half points where stations are active` (`points=5`, `'photo'`); `photo without scan keeps full points at the old demo university` (`points=10`); `scan older than 15 minutes does not count` (update `created_at` to `now() - interval '16 minutes'`, expect `'photo'`); `scan of a proposed station records but does not verify`; `token of another university raises invalid_station`; `member cannot read others' station_scans`.
- [ ] **Step 2: Run** `npm run test:sql -- --test-name-pattern=station` → FAIL (`relation "station_scans" does not exist`).
- [ ] **Step 3: Write the migration** with the columns, table, RLS, functions and grants above (`record_station_scan`, `stations_public` to `authenticated`; `log_recycling_event` stays service-role only). Use `drop function if exists` + `create function` for `log_recycling_event`, as the verified-points migration does.
- [ ] **Step 4: Run** `npm run test:sql` → all PASS (existing verification tests unchanged).
- [ ] **Step 5: Commit** `feat(db): bin stations with QR scans and station-verified points`.

### Task 2: Provider role, providers and email-bound staff invites

**Files:**
- Create: `supabase/migrations/20261221120100_provider_role.sql` (only `alter type public.user_role add value if not exists 'provider';`)
- Create: `supabase/migrations/20261221120200_staff_accounts.sql`
- Modify: `tests/sql/helpers.mjs` (add `staffUser(db, id, email)` that inserts `auth.users` with `email`, `is_anonymous=false`)
- Test: `tests/sql/staff.test.mjs`

**Interfaces:**
- Produces:
  - `universities`: `invite_codes_allowed boolean not null default true`, `faculties text[]` (null = free text), `pilot_faculty text`.
  - `providers(id uuid pk, university_id uuid, name text, contact_email text, whatsapp text, ack_hours int default 24, pickup_hours int default 72, active boolean default true)`; RLS: officials (`admin`,`facilities`) of the university read; a provider reads its own row.
  - `profiles.provider_id uuid → providers` with check `(role = 'provider') = (provider_id is not null)`.
  - `role_invites`: `email text`, `provider_id uuid`; role check widened to `('facilities','admin','provider')`; `code_hash` nullable.
  - `my_provider() returns uuid` (security definer, like `my_role()`).
  - `create_staff_invite(p_email text, p_role public.user_role, p_provider uuid default null) returns uuid` — caller must be `admin` of their university; `p_role` in `('facilities','admin','provider')`; provider must belong to that university; stores `lower(trim(p_email))`; one active invite per email (re-invite replaces).
  - `redeem_staff_invite() returns public.profiles` — caller must be non-anonymous with an email; finds an unexpired invite whose email equals `lower(trim(auth email))`; creates/updates the profile (role, university, provider_id); raises `invalid_invite` otherwise.
  - `redeem_invite(p_code)` raises `invalid_invite` when the invite's university has `invite_codes_allowed = false`.
  - `create_profile` raises `invalid_faculty` when the university has `faculties` and `p_faculty` is not in it.
  - `list_staff(p_university uuid)` and `list_invites(p_university uuid)` for admins (email, role, provider name, created/redeemed).

- [ ] **Step 1: Write failing tests**: `admin creates provider invite and the matching email redeems it` (profile role `provider`, `provider_id` set); `email-bound invite matches case-insensitively` (invite `' Yara@Gmail.com '`, user email `yara@gmail.com`); `anonymous user cannot redeem a staff invite`; `other email cannot redeem`; `non-admin cannot create invites`; `invite codes are refused where invite_codes_allowed is false`; `DEMO-ADMIN still works at the old demo university`; `create_profile rejects a faculty outside the list`; `provider reads only its own provider row`.
- [ ] **Step 2: Run** `npm run test:sql -- --test-name-pattern=invite` → FAIL.
- [ ] **Step 3: Write both migrations** with the interfaces above; `auth.users.email` and `is_anonymous` are read inside the security definer functions.
- [ ] **Step 4: Run** `npm run test:sql` → all PASS.
- [ ] **Step 5: Commit** `feat(db): provider role, providers and email-bound staff invites`.

### Task 3: Pickup requests and the operations rules

**Files:**
- Create: `supabase/migrations/20261221120300_pickups.sql`
- Test: `tests/sql/pickups.test.mjs`

**Interfaces:**
- Consumes: `providers`, `my_provider()`, `my_role()`, `locations.status`.
- Produces:
  - `universities`: `pickup_threshold_kg jsonb not null default '{"paper":15,"plastic":15,"metal":15}'`, `routine_pickup jsonb not null default '{}'` (material → ISO weekday 1–7).
  - `pickup_requests(id, university_id, provider_id, station_ids uuid[], material text check in ('paper','plastic','metal'), est_kg numeric, reason text check in ('full_report','routine','threshold','manual'), status text check in ('requested','acknowledged','collected','missed','cancelled'), requested_at, ack_due_at, collect_due_at, ack_at, reminded_at, escalated_at, collected_at, weight_kg numeric check (weight_kg > 0 and weight_kg <= 5000), message_ar text, note text)`; partial unique index: one open (`requested`,`acknowledged`) request per (university, material).
  - RLS: officials read all of their university; provider reads rows with `provider_id = my_provider()`; nobody else.
  - `station_accumulation(p_university uuid) returns table(location_id uuid, material text, est_kg numeric)` — officials and service role; sums correct events since that material's last collected pickup including the station.
  - `operations_tick(p_university uuid, p_now timestamptz default now()) returns jsonb` (service role only) — applies, in order: create (full report at an active station → `full_report`; routine weekday in Amman → `routine`, once per Amman date; university accumulation ≥ threshold → `threshold`), remind (`requested` past `ack_due_at`, not yet reminded), escalate (reminded ≥ 24 h ago, still `requested`, not escalated), miss (`requested`/`acknowledged` past `collect_due_at` → `missed`). Skips universities with no active provider. Returns `{ created: [ids], reminded: [ids], escalated: [ids], missed: [ids] }`.
  - `request_pickup(p_material text, p_station_ids uuid[], p_note text) returns uuid` — officials; reason `manual`.
  - `provider_acknowledge(p_request uuid) returns pickup_requests`, `provider_collect(p_request uuid, p_weight_kg numeric) returns pickup_requests` — provider of that request only; collect allowed from `requested` or `acknowledged`, once.
  - `set_pickup_message(p_request uuid, p_message text)` — service role.
  - `provider_report(p_university uuid, p_from timestamptz, p_to timestamptz) returns jsonb` — officials: `{ sent, acknowledged, median_ack_hours, on_time_pct, missed, kg_by_material: {paper, plastic, metal}, sorting_accuracy_pct }`.

- [ ] **Step 1: Write failing tests**: `full report at an active station creates one request for its material`; `routine day creates one request per Amman date` (call tick at `2026-12-27 22:30Z` and `2026-12-28 05:00Z` with routine Monday → exactly one); `threshold creates a request`; `operations_tick is idempotent` (call twice with same `p_now`, second returns empty arrays, row counts unchanged); `reminder after ack_due_at, escalation 24h after reminder, missed after collect_due_at` (drive `p_now` forward); `no active provider means no requests`; `provider acknowledges and collects with weight`; `provider cannot touch other requests or collect twice` (second collect raises `invalid_state`, weight unchanged); `student cannot read pickup_requests`; `provider_report numbers` on a fixed fixture (2 sent, 1 collected on time, 1 missed → `on_time_pct=50`, `missed=1`).
- [ ] **Step 2: Run** `npm run test:sql -- --test-name-pattern=pickup` → FAIL.
- [ ] **Step 3: Write the migration.** Amman date: `(p_now at time zone 'Asia/Amman')::date`; ISO weekday: `extract(isodow from …)`.
- [ ] **Step 4: Run** `npm run test:sql` → all PASS.
- [ ] **Step 5: Commit** `feat(db): pickup requests and deterministic operations rules`.

### Task 4: Game answers, ranking and campaigns

**Files:**
- Create: `supabase/migrations/20261221120400_game_campaigns.sql`
- Test: `tests/sql/game_campaigns.test.mjs`

**Interfaces:**
- Produces:
  - `game_answers(id, user_id, university_id, faculty, item_id text, category text, chosen_bin text, correct boolean, mode text check in ('daily','practice','baseline','retest'), play_date date, created_at)`; unique `(user_id, play_date, item_id)` where `mode='daily'`; RLS: read own.
  - `record_game_answer(p_item text, p_category text, p_chosen_bin text, p_correct boolean, p_mode text) returns jsonb` (authenticated): sets `play_date = (now() at time zone 'Asia/Amman')::date`; a repeated daily answer is ignored (`{counted:false}`).
  - `my_game_progress() returns jsonb`: `{ baseline_at, baseline_pct, retest_due (bool, baseline ≥ 14 days ago and no retest), retest_pct, missed_items: [item_id …] }`.
  - `game_ranking(p_university uuid) returns table(faculty text, players int, accuracy_pct numeric)` — daily answers, last 7 Amman days, `players >= 5`.
  - `campaigns(id, university_id, faculty, focus_category text, focus_items text[], message_ar, message_en, baseline_error_rate numeric, result_error_rate numeric, verdict_ar text, week_start date, created_at)`; RLS: officials read.
  - `current_campaign() returns jsonb` (authenticated): `{ focus_category, focus_items }` of the caller's university latest campaign, or null.
  - `top_mistake(p_university uuid, p_faculty text, p_from timestamptz, p_to timestamptz) returns jsonb` (service role): `{ category, error_rate, sample }` from wrong events at active stations plus wrong game answers by users of `p_faculty`; null when `sample < 10`.
  - `save_campaign(...)`, `close_campaign(p_campaign uuid, p_result_error_rate numeric, p_verdict_ar text)` (service role).

- [ ] **Step 1: Write failing tests**: `daily answer counts once per Amman day`; `daily challenge uses the Amman date` (insert at `2026-12-27 22:30Z` → `play_date = 2026-12-28`); `retest is due 14 days after baseline`; `ranking hides faculties with fewer than 5 players`; `top_mistake picks the most-missed category and returns null on small samples`; `students see current_campaign focus but cannot read campaigns`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Write the migration.** **Step 4: Run** `npm run test:sql` → PASS.
- [ ] **Step 5: Commit** `feat(db): game answers, faculty ranking and awareness campaigns`.

### Task 5: ZUJ tenant and ZUJ demo tenant seeds

**Files:**
- Create: `supabase/seed/zuj.sql` (real tenant, id `00000000-0000-4000-8000-0000000000a1`)
- Create: `supabase/seed/zuj_demo.sql` (demo tenant, id `00000000-0000-4000-8000-0000000000d1`, re-runnable: deletes and recreates only itself and users `eeeeeeee-0000-4000-8000-%`)
- Create: `src/pages/faculties.js` (ZUJ faculty list, MSA + English, shared by onboarding and seeds' values)
- Test: `tests/sql/zuj_seed.test.mjs`

**Interfaces:**
- Produces:
  - Both tenants: name `جامعة الزيتونة الأردنية` / demo `جامعة الزيتونة – نسخة العرض`, country `JO`, `default_language 'ar'`, the four standard bins (`general`, `paper`, `plastic`, `metal`, same labels and colours as the old demo minus `drop_off`), `invite_codes_allowed=false`, `faculties` = the list in `faculties.js` ids, `pilot_faculty='business'`.
  - Six stations (both tenants, same names): `المدخل الرئيسي`, `الكافتيريا`, `ممر القاعات – الطابق الأرضي`, `ممر القاعات – الطابق الأول`, `مختبرات الحاسوب`, `مكتبة الكلية`; real tenant `status='proposed'`, demo `active`; `tour_url` null until the owner sends links (Task 13 fills them).
  - Demo only: provider `شركة النظافة (تجريبية)`; 5 weeks of events (~400, mixed correct/wrong, at stations), game answers for ≥ 6 faculties with ≥ 5 players each, one closed campaign (paper cups, 42% → 28%) and one open, pickups: 3 collected (one late), 1 missed, 1 `requested` overdue for the live demo; `public_demo=true`.
  - Real tenant: no provider, no events, `public_demo=false`.
- [ ] **Step 1: Write failing tests**: `zuj seed loads with 6 proposed stations and no provider`; `zuj demo seed loads, is re-runnable, and provider_report returns non-zero numbers`; `operations_tick skips the real tenant`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Write the seeds and `faculties.js`.** **Step 4: Run** `npm run test:sql` → PASS.
- [ ] **Step 5: Commit** `feat(seed): Al-Zaytoonah tenant and meeting demo tenant`.

### Task 6: Operations agent (Edge Function)

**Files:**
- Create: `supabase/functions/operations/index.ts`, `supabase/functions/operations/handler.ts`, `supabase/functions/operations/messages.ts`
- Create: `supabase/migrations/20261221120500_operations_cron.sql` (vault secret `operations_url`, hourly `cron.schedule('ecowaste-operations', '7 * * * *', …)` with `x-cron-secret`, same shape as the insights cron)
- Test: `supabase/functions/tests/operations.test.ts`

**Interfaces:**
- Consumes: `operations_tick`, `set_pickup_message`, `verify_cron_secret`, `getUser`, `restGet`.
- Produces:
  - `handleOperations(req: Request): Promise<Response>` — auth either `x-cron-secret` (all active universities) or a user JWT whose profile role is `admin`/`facilities` (only their university; "run now"). Returns `{ created, reminded, escalated, missed }` counts.
  - The same endpoint with a staff token and body `{ action: 'report_summary', from, to }` returns `{ text }`: a one-paragraph MSA summary of `provider_report` for the caller's university (Gemini, fallback template).
  - `writeMessage(kind: 'created'|'reminded'|'escalated'|'missed', req: PickupRow, providerName: string): Promise<string>` in `messages.ts` — Gemini with a 6 s timeout; on any error returns `fallbackMessage(kind, req, providerName)` (fixed MSA templates). Output must pass the dialect regex.
- [ ] **Step 1: Write failing tests**: `401 without secret or staff token`; `cron run ticks every active university and stores a message per action`; `staff run only ticks the caller's university`; `student token gets 403`; `model failure falls back to the template` (mock Gemini 500); `fallback templates pass the dialect guard`.
- [ ] **Step 2: Run** `npm run test:functions` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(agent): operations agent follows up the waste company`.

### Task 7: Awareness agent (extends weekly insights)

**Files:**
- Modify: `supabase/functions/insights/handler.ts`
- Create: `supabase/functions/insights/campaign.ts`
- Test: `supabase/functions/tests/insights.test.ts` (extend)

**Interfaces:**
- Consumes: `top_mistake`, `save_campaign`, `close_campaign`, `universities.pilot_faculty`.
- Produces: `runCampaign(uni: { id, name, default_language, pilot_faculty }, now: Date): Promise<'created'|'skipped'>` — closes last week's open campaign with the error rate for the same category this week and an MSA verdict (`انخفض الخطأ في فرز X من A٪ إلى B٪` / `ارتفع …` / `لم يتغيّر …`), then, when `pilot_faculty` is set and `top_mistake` is not null, creates a new campaign: focus items = game item ids of that category (passed from a static map in `campaign.ts` mirroring `src/pages/game/items.js` categories), MSA and English post text by Gemini with fallback.
- [ ] **Step 1: Write failing tests**: `creates a campaign for the pilot faculty`; `closes last week's campaign with a verdict`; `skips universities without pilot_faculty`; `campaign text falls back on model failure and passes the dialect guard`.
- [ ] **Step 2–4:** run → FAIL, implement, run `npm run test:functions` → PASS.
- [ ] **Step 5: Commit** `feat(agent): awareness agent runs a weekly campaign and measures it`.

### Task 8: Agent knows the station; client data helpers

**Files:**
- Modify: `supabase/functions/agent/handler.ts`, `supabase/functions/agent/types.ts`, `supabase/functions/agent/tools/log_recycling.ts`, `supabase/functions/agent/prompt.ts`
- Create: `src/lib/staff.js`, `src/lib/stations.js`, `src/lib/operations.js`, `src/lib/game.js`
- Test: `supabase/functions/tests/agent_tools.test.ts`, `supabase/functions/tests/agent_handler.test.ts`, `src/lib/__tests__/stations.test.js`

**Interfaces:**
- Produces:
  - Agent request body accepts `stationId` (uuid); `ToolContext.station?: { id: string; name: string }` (read with the user's token from `stations_public`); prompt line "The user is at station <name>"; `log_recycling` uses `ctx.station.id` when the model gives no `location_id`; the logged card's `detail` shows `موثّقة عند المحطة` for `verification='station'` and `نصف النقاط: امسح رمز المحطة للحصول على النقاط كاملة` for photo at stations-enabled universities.
  - `src/lib/stations.js`: `listStations(universityId, client?)`, `recordScan(token, client?)`, `tourUrl(station, base = MATTERPORT_BASE)`, `PENDING_SCAN_KEY = 'eco_pending_scan'`, `rememberScan(token)`, `takePendingScan()`.
  - `src/lib/staff.js`: `sendCode(email, client?)` (`signInWithOtp({ email, options: { shouldCreateUser: true } })`), `verifyCode(email, code, client?)` (`verifyOtp({ email, token: code, type: 'email' })`), `redeemStaffInvite(client?)`, `createStaffInvite({ email, role, providerId }, client?)`, `listStaff(universityId, client?)`, `listInvites(universityId, client?)`, `listProviders(client?)`.
  - `src/lib/operations.js`: `listPickups(client?)`, `acknowledge(id, client?)`, `collect(id, kg, client?)`, `requestPickup({ material, stationIds, note }, client?)`, `getAccumulation(universityId, client?)`, `getProviderReport(universityId, from, to, client?)`, `runOperationsNow(client?)` (POST `functions/v1/operations` with the user token), `getReportSummary(from, to, client?)` (same endpoint, `action: 'report_summary'`), `whatsappLink(phone, text)` → `https://wa.me/<digits>?text=<encoded>`.
  - `src/lib/game.js`: `recordAnswer({ itemId, category, chosenBin, correct, mode }, client?)`, `getProgress(client?)`, `getRanking(universityId, client?)`, `getCampaign(client?)`, `listCampaigns(client?)`.
- [ ] **Step 1: Write failing tests**: Deno `log_recycling uses the station from context`, `handler rejects a non-uuid stationId`, `station card detail for station and half points`; node `tourUrl keeps ss and sr parameters and falls back to the model start`, `whatsappLink strips non-digits and encodes Arabic text`, `pending scan is remembered and taken once`.
- [ ] **Step 2–4:** run → FAIL, implement, run `npm run test:functions && npm run test:web` → PASS.
- [ ] **Step 5: Commit** `feat: station-aware agent and client helpers for stations, staff, operations and game`.

### Task 9: Faculty page, QR entry and printable QR sheet

**Files:**
- Create: `src/pages/Faculty.jsx`, `src/pages/faculty.css`, `src/pages/QrSheet.jsx`, `src/pages/facultyText.js` (MSA + English strings; add to the dialect guard)
- Modify: `src/App.jsx` (nav item `faculty`, `?s=` handling, `?staff` route placeholder used by Task 10), `src/pages/copy.js` (`nav.faculty`), `src/agent/AgentPage.jsx` and `src/agent/AgentChat.jsx` (pass `stationId`, show "أنت عند محطة …" chip), `src/agent/Onboarding.jsx` (faculty select when the university has `faculties`; after `createProfile` apply `takePendingScan()`), `package.json` (QR library `qrcode-generator@1.4.4`, MIT)
- Test: `tests/e2e/faculty.e2e.mjs`, `tests/e2e/harness.mjs` (backend fixtures `stations`, `scan`)

**Interfaces:**
- Consumes: `listStations`, `recordScan`, `tourUrl`, `rememberScan`, `takePendingScan`.
- Produces: Faculty page shows the Matterport iframe (`title` "جولة افتراضية في كلية الأعمال"), station list (name, floor, `مقترحة`/`فعّالة`, bins); choosing a station sets the iframe `src` to `tourUrl(station)` and also offers "افتح في نافذة جديدة"; officials additionally see estimated fill per material and open reports. QrSheet (officials only): one printable A4 page per station with the QR of `${location.origin}/?s=${qr_token}`, name and the four bins with one MSA line each; `@media print` hides the app shell.
- [ ] **Step 1: Write failing e2e tests**: `faculty page lists stations and switches the tour`; `qr link records a scan and opens the agent with the station`; `qr scan before onboarding is applied after it`; `officials see fill estimates and the QR sheet, students do not`; `no sideways scroll on the faculty page at 360/390/1366 in ar and en`.
- [ ] **Step 2: Run** `npm run build && npm run test:e2e -- --test-name-pattern=faculty` → FAIL.
- [ ] **Step 3: Implement.** Before relying on deep links, open the tour with a real `ss`/`sr` link from the owner (or `&start=`) in the e2e-free manual check and note which parameter works in `tourUrl`.
- [ ] **Step 4: Run** `npm run lint && npm run test:web && npm run test:e2e` → PASS.
- [ ] **Step 5: Commit** `feat(site): faculty page with the real tour, QR stations and printable QR sheet`.

### Task 10: Staff sign-in, operations area and provider portal

**Files:**
- Create: `src/staff/StaffApp.jsx`, `src/staff/SignIn.jsx`, `src/staff/Operations.jsx`, `src/staff/ProviderPortal.jsx`, `src/staff/staff.css`, `src/staff/staffText.js` (add to the dialect guard)
- Modify: `src/App.jsx` (`?staff` or footer link "دخول فريق الجامعة" opens `StaffApp`), `src/agent/Onboarding.jsx` (remove the password staff path for universities with `invite_codes_allowed=false`; link to staff sign-in instead)
- Test: `tests/e2e/staff.e2e.mjs`, `tests/e2e/harness.mjs` (auth OTP routes, staff/provider profiles, pickups fixtures)

**Interfaces:**
- Consumes: all of `src/lib/staff.js`, `src/lib/operations.js`, `listCampaigns`, `getProviderReport`.
- Produces:
  - SignIn: email → "أرسلنا رمزاً إلى بريدك" → 6-digit code → `redeemStaffInvite()` when no staff profile → routes by role; errors in MSA (wrong code, no invite).
  - Operations (admin/facilities), tabs: `الطلبات` (open first; status chips; overdue and escalated highlighted; WhatsApp button; "اطلب استلاماً" form; "شغّل الوكيل الآن"), `المحطات` (accumulation per material, open reports, link to QR sheet), `أداء الشركة` (date range, the `provider_report` numbers, agent summary paragraph, a section "دليل لفئة النفايات في تصنيف GreenMetric" with kg per material and sorting accuracy, print button), `الحملات` (current and past, copy post button), `الفريق` (admin only: invite by email and role, list staff and invites, add provider).
  - ProviderPortal (provider): list of its requests, big buttons "تم استلام الطلب" and "تم الجمع" + kg field (validates 0 < kg ≤ 5000).
- [ ] **Step 1: Write failing e2e tests**: `staff signs in with an email code and lands in operations`; `provider acknowledges and records weight`; `admin sees provider report numbers`; `student is sent away from the staff area`; `admin invites a provider by email`; `no sideways scroll on staff pages at 360/390/1366`.
- [ ] **Step 2–4:** build, run → FAIL, implement, run `npm run lint && npm run test:e2e` → PASS.
- [ ] **Step 5: Commit** `feat(site): staff sign-in, operations area and company portal`.

### Task 11: Sorting game upgrade

**Files:**
- Create: `src/pages/game/items.js` (bank: `{ id, bin, category, name: {ar,en}, rule: {ar,en}, image }`; starts with the 8 current items; owner's photos add entries as they arrive under `public/items/`)
- Modify: `src/pages/game/rules.js`, `src/pages/game/SortingGame.jsx`, `src/pages/game/game.css`, `src/pages/Learn.jsx`, `src/pages/copy.js` (`game.*` new strings)
- Test: `src/pages/__tests__/rules.test.js`, `tests/e2e/game.e2e.mjs`

**Interfaces:**
- Consumes: `recordAnswer`, `getProgress`, `getRanking`, `getCampaign`.
- Produces (rules.js, pure):
  - `ammanDate(now: Date): string` (`YYYY-MM-DD` in Asia/Amman via `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Amman' })`).
  - `dailyItems(dateStr: string, bank: Item[], focusIds: string[] = [], n = 5): Item[]` — deterministic from a hash of `dateStr`; up to 2 focus items included when present.
  - `practiceItems(bank: Item[], missedIds: string[], rnd: () => number, n = 10): Item[]` — missed items first.
  - `baselineItems(bank: Item[]): Item[]` — fixed first 10 by bank order (the same set is used for the re-test).
  - `answer(state, binId)` keeps its current contract but over the round's item list (`state.items`).
- UI: mode picker (تحدّي اليوم · تدريب · اختبار المستوى / إعادة الاختبار when due), faculty ranking card, "challenge of the week" banner from `getCampaign`, end card shows baseline vs re-test when available.
- [ ] **Step 1: Write failing unit tests**: `dailyItems is the same for the same Amman date and changes the next day`; `dailyItems uses the Amman date` (`ammanDate(new Date('2026-12-27T22:30:00Z')) === '2026-12-28'`); `dailyItems includes focus items`; `practiceItems puts missed items first`; `baselineItems is stable`.
- [ ] **Step 2: Write failing e2e**: `daily challenge plays 5 items and records answers`; `practice brings missed items first`; `ranking shows faculties`; existing 8-round tests updated to the practice mode.
- [ ] **Step 3–4:** implement; run `npm run test:web && npm run build && npm run test:e2e -- --test-name-pattern=game` → PASS.
- [ ] **Step 5: Commit** `feat(game): daily challenge, practice with mistakes first, baseline and faculty ranking`.

### Task 12: Home page over the real faculty

**Files:**
- Modify: `src/pages/Home.jsx`, `src/pages/pages.css`, `src/pages/copy.js` (`home.screens` rewritten in MSA and English for the pilot: the faculty, scan the station, right bin and full points, the company is followed up, start), `tests/e2e/home.e2e.mjs`
- Create: `public/faculty/poster.webp` (from the owner's recording; until it arrives a frame captured from the public tour or a neutral limestone gradient), `public/faculty/tour.webm`, `public/faculty/tour.mp4` (≤ 4 MB together)

**Interfaces:**
- Consumes: nothing new; the last screen calls `onFaculty` (new prop from App) and `onStart`.
- Produces: `<video autoplay muted loop playsinline poster>` full-bleed behind the five screens (scrim and snap scrolling unchanged); reduced motion → poster image only; UI cards over the video for screens 2–4 (scan card, "+10" chip, "تم إرسال طلب الاستلام ✓"); no three.js on the home page.
- [ ] **Step 1: Update e2e**: `home has 5 screens over the faculty video`; `reduced motion shows the poster, not the video`; `last screen opens the faculty page`; `three.js is not loaded on the home page` (no request for the Scene chunk).
- [ ] **Step 2–4:** run → FAIL, implement, run `npm run build && npm run test:e2e` → PASS.
- [ ] **Step 5: Commit** `feat(home): the real Faculty of Business behind the story`.

### Task 13: Production rollout and owner guide

**Files:**
- Modify: `docs/AGENT_SETUP.md` (new MSA section: email code template `{{ .Token }}`, Site URL/redirects, migrations list, operations cron, demo tenant reset, how to invite the company), `README.md`
- Modify: `supabase/seed/zuj.sql`, `supabase/seed/zuj_demo.sql` (`tour_url` values from the owner's links)

- [ ] **Step 1:** Apply migrations 20261221120000…120500 to project `uwxksbwlzjrjlccbdjtk` with the Supabase tools, in order; run `get_advisors` (security) → no new warnings.
- [ ] **Step 2:** Run `zuj.sql` and `zuj_demo.sql`; verify with SQL: 6 stations each, demo `provider_report` non-zero, real tenant has no provider.
- [ ] **Step 3:** Deploy `agent`, `insights`, `operations` with the full shared bundle; call `operations` with the cron secret on the demo tenant → 200 with counts.
- [ ] **Step 4:** Create the owner's demo admin invite and the company invite on the demo tenant for the two emails she gives.
- [ ] **Step 5:** Run the whole local suite: `npm run lint && npm run test:web && npm run test:sql && npm run test:functions && npm run build && npm run test:e2e` → all PASS; `node scripts/phone-audit.mjs` → no overlaps or sideways scroll.
- [ ] **Step 6: Commit** `docs: pilot setup guide and production rollout`; open the PR with the deploy-preview link.

### Task 14: Meeting pack (not in the repo)

- [ ] **Step 1:** Pitch deck (~10 slides, MSA) as a claude.ai Slides artifact: problem, the faculty, four agents, live demo, pilot plan and metrics, the ask, roadmap.
- [ ] **Step 2:** One-page pilot plan as a document: baseline week, 6 weeks of use, closing count; metrics; the ask (approval, bins at the six stations, facilities contact, company contact, tour permission); next phase (facilities agent, Matterport SDK markers, email to the company with a sending domain).
- [ ] **Step 3:** Demo script for two phones on the demo tenant: QR scan → photo → full points → staff "run now" → request appears → company phone acknowledges and records 35 kg → company report updates.
- [ ] **Step 4:** Rehearse the script end to end on the deploy preview on 2026-12-25; fix anything that fails; send the owner the three links.
