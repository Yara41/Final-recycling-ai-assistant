# EcoWasteAI: Al-Zaytoonah Faculty of Business pilot

Date: 2026-12-20. Status: direction approved in conversation (option 1), written for review.
Deadline: everything working by Friday 2026-12-25; the owner rehearses on 26–27; meeting with the
university's Innovation department and business incubators on Monday 2026-12-28.

## Why

Al-Zaytoonah University of Jordan (ZUJ, Amman) liked the app and wants to discuss it with its Innovation
department and incubators. The owner wants to walk in with something real, not a promise:

- a pilot in **one faculty, the Faculty of Business**;
- the app grounded in that real building;
- AI agents that act on their own and produce numbers the university cares about;
- a clear plan to ask for (pilot approval, bins at the proposed stations, contact with facilities and
  the contracted waste company).

Facts that shape the design:

- ZUJ already has a contract with a waste company, but the company **does not respond well**, and the
  owner does not know its name. Nobody at the university has data on how the company performs.
- The Faculty of Business has **no sorting bins with fixed places** yet.
- ZUJ takes part in UI GreenMetric (world rank 266 in 2025); waste is one of its scored categories.
- The faculty's official virtual tour is a **Matterport 3D scan** of the building interior, public on the
  faculty site (`https://www.zuj.edu.jo/FAC/tour.aspx?ID=202`, model `AbQNVxxUzHQ`,
  `https://my.matterport.com/show/?m=AbQNVxxUzHQ`). The owner says the university has no problem with
  her using it.
- The owner fears two things: that students lack awareness of sorting, and that the full chain to the
  company is too much. Evidence (UBC's sorting game with instant feedback improved real bin accuracy and
  the gain lasted) supports leading with awareness; the company loop is kept, but small and strict.

## Goals

1. **Real place.** The home page shows the real Faculty of Business (video from the Matterport tour);
   a Faculty page shows the live tour next to the sorting stations.
2. **Stations and QR.** Sorting stations are records with a place in the tour and a QR code. Full
   points are awarded only when the student scanned the station's QR shortly before logging.
3. **Three private spaces.** Community (students, faculty, staff) uses the agent, game and points and
   never sees operations. Officials (sustainability office, facilities) sign in with email, by invite
   only. The waste company signs in with email, by invite from an official, and sees only its own
   pickup requests.
4. **Company loop.** An operations agent decides when a station needs a pickup, creates the request,
   follows up (reminder, then escalation to officials), and records the collected weight. A company
   performance report shows response time, on-time rate, missed pickups and kg collected.
5. **Awareness agent.** Every week it finds the Faculty of Business's most common sorting mistake,
   launches a focused campaign (challenge items in the game plus a ready-to-post message), and the
   next week measures whether that mistake dropped.
6. **Stronger sorting game.** A larger item bank of local items, mistakes come back, a daily challenge
   with a faculty ranking, and a baseline test followed by a re-test after 14 days to measure learning.
7. **Meeting pack.** A short pitch deck, a one-page pilot plan and a step-by-step demo script, in MSA.

## Non-goals

- The facilities agent (route and priority planning for cleaners): shown in the plan as the next phase.
- Markers inside the Matterport model (needs the Matterport developer SDK and the model owner's
  account): next phase, to be asked of the university.
- Sensors or any hardware other than printed QR stickers.
- Paying the university or students money; handling invoices or contracts with the company.
- Native mobile apps.
- Changes to the procedural 3D campus beyond removing it from the home page.

## Anti-goals (a failure even if it works)

- Any Arabic dialect anywhere in the UI or agent output (the existing guard tests stay and cover new strings).
- Any student able to see stations' fill estimates, pickup requests, the company or its report.
- The company able to see anything except its own requests at its own university.
- Anyone able to make themselves an official or a company user.
- Demo data mixed into the real ZUJ pilot data.
- Any paid service. Everything stays on free tiers (Supabase, Netlify, Gemini free tier).
- Promising numbers we do not measure.

## Constraints

- Stack stays as it is: React 19 + Vite static site on Netlify; Supabase (Postgres with RLS, Edge
  Functions in Deno, pg_cron); Gemini via the existing `agent` function; three.js only where it is today.
- Writes that change points or operations go through SECURITY DEFINER functions called by Edge Functions
  with the service role, as today. The browser never writes points.
- Phone first. No sideways scroll at 360, 390 and 1366 px (existing e2e checks extend to new pages).
- All Arabic copy in Modern Standard Arabic, in `src/pages/copy.js`, `src/agent/strings.js`,
  `src/campus/text.js` or a new strings file that the dialect guard test also scans.
- The owner merges PRs; production deploys follow merges. Migrations are additive.

## Approaches considered

For the scope of this week (chosen by the owner: **option 1**):

1. **Real foundation (chosen).** Everything in Goals working; facilities agent and in-tour markers as
   next phase. Strongest demo (the "company" confirms a pickup live in front of the committee).
2. Lighter: same, but the company loop shown as a plan only. Safer, loses the strongest demo moment.
3. Everything, including the facilities agent. Too much for the time; risk of rushed work.

For the real building (owner chose the official tour, then approach 1 below):

1. **Embed the public Matterport tour, stations listed beside it, each station deep-links to its spot
   in the tour (chosen).** Free, real, ready this week.
2. Matterport SDK markers inside the scan. Most impressive; needs a developer key and possibly the
   model owner's account. Next phase.
3. The university places Mattertags itself. Depends on them. Next phase.

## Design

### 1. Tenants and demo data

- A new university row: **Al-Zaytoonah University of Jordan**, default language `ar`, bins: the four
  standard bins (general, paper and cardboard, plastic, metals) with MSA and English labels. This is the
  real pilot tenant; it starts empty except for stations.
- A separate **demo tenant** ("جامعة الزيتونة – نسخة العرض" / "ZUJ demo") with the same stations and
  seeded history (several weeks of events, game answers, a campaign, past pickups and one overdue
  request), used by the home page, the meeting demo and the e2e tests. Seeding is a SQL script that can
  be re-run to reset the demo.
- The existing demo university stays for the procedural campus pages (agent and game backgrounds).

### 2. Stations and the Faculty page

- `locations` with `kind = 'bin_station'` gains: `floor` (text), `tour_url` (the Matterport share link
  for that spot, with its `ss`/`sr` parameters), `status` (`proposed` | `active`), `qr_token` (random,
  unguessable, unique), `photo` (optional URL). Fill thresholds per material live on the university
  (see 5).
- The owner sends 4–6 tour links (entrance, cafeteria or kiosk, corridors near lecture halls, computer
  labs exit). Until they arrive, stations are created with names only and open the tour at its start.
- New nav item **الكلية / Faculty**: the Matterport iframe (`my.matterport.com/show/?m=AbQNVxxUzHQ&play=1`)
  and a list of stations (name, floor, status label "مقترحة" or "فعّالة", which bins are there). Choosing
  a station reloads the iframe at that station's `tour_url`. If deep links do not land on the spot inside
  the iframe (forum reports say `ss`/`sr` can be ignored in some embeds; test `start` as well), the
  station card falls back to a button that opens the tour link in a new tab, plus the station photo.
- Officials see each station's estimated fill per material and open reports on the same page; the
  community does not.
- A printable QR sheet for officials: one page per station with the QR (encoding
  `https://<site>/?s=<qr_token>`), the station name and the four bins with what goes in each, in MSA.
  QR images are generated in the browser (a small MIT-licensed library), no paid service.

### 3. QR scan and verified points

- Opening `/?s=<token>` records a **station scan** for the signed-in (anonymous is fine) user through a
  new function (`record_station_scan`), then opens the agent with the station as context ("أنت عند محطة
  المدخل الرئيسي").
- `log_recycling_event` gains a station-aware verification level: if the user scanned a station of the
  same university within the last **15 minutes** and logs with a photo, verification is `station` and
  points are full; photo without a recent scan is `photo` and earns **half** points; no photo stays
  `self_reported` with 0 points, as today. The event's `location_id` is the scanned station. The daily
  points cap still applies.
- Known limit, stated in the pilot plan: a photo of the QR could be shared. The daily cap limits abuse;
  rotating tokens is next phase.

### 4. Accounts and roles

- New role value `provider` in `user_role`, and a `providers` table: `id`, `university_id`, `name`,
  `contact_email`, `whatsapp` (optional), `ack_hours` (default 24), `pickup_hours` (default 72).
  `profiles` gains `provider_id` (required when role is provider, null otherwise).
- **Officials and company users sign in with email** using Supabase Auth email one-time codes (no
  passwords). Community users keep the current anonymous sign-in and self-service roles.
- **Invites bound to an email:** `role_invites` gains `email` and `provider_id`. An official (admin)
  creates an invite for an email and a role (`facilities`, `admin`, or `provider` with a provider). The
  invite is redeemed only by a signed-in, non-anonymous user whose email matches. Self-service sign-up
  can never produce `facilities`, `admin` or `provider`. The very first admin of ZUJ is created by a
  one-off SQL step (documented), for the owner's own email.
- A new **staff sign-in page** (`/staff` link in the footer, not in the main nav): email → code →
  redirected to the operations area for officials or the company portal for providers.
- RLS: officials read everything of their university's operations; providers read only
  `pickup_requests` where `provider_id` is theirs and the stations those requests reference (name,
  floor, tour link), nothing else (no events, no users, no reports). Community roles read none of the
  operations tables.
- Supabase's built-in email sender is rate-limited (a few emails per hour). Enough for a handful of
  staff; for the meeting, the owner signs in on both demo phones the day before. A custom SMTP is a
  next-phase item.

### 5. Company loop (operations agent)

- `universities` gains `pickup_threshold_kg` (jsonb per material, default 15 kg each for paper,
  plastic, metal) and `routine_pickup` (jsonb per material: weekday or null).
- New table `pickup_requests`: `id`, `university_id`, `provider_id`, `station_ids` (uuid[]),
  `material`, `est_kg`, `reason` (`full_report` | `routine` | `threshold` | `manual`), `status` (`requested` |
  `acknowledged` | `collected` | `missed` | `cancelled`), `requested_at`, `ack_at`, `ack_due_at`,
  `collect_due_at`, `collected_at`, `weight_kg`, `reminded_at`, `escalated_at`, `note`.
- **Estimated accumulation:** for each station and material, the sum of `est_kg` of correct events
  logged there since that material's last `collected` pickup that included the station.
- **Operations agent** (a scheduled Edge Function `operations`, hourly via pg_cron, same secret pattern as
  `insights`; also callable on demand by an official and by a "run now" button in demo mode):
  1. creates one request per material when a station has an open `full` report (reason
     `full_report`), when the routine weekly pickup day for that material arrives (reason `routine`),
     or when the university-wide accumulation reaches the threshold (reason `threshold`), unless an
     open request for that material already exists (see "Calls made after the builder review", 5);
  2. if not acknowledged by `ack_due_at`, sets `reminded_at` and notifies the company again;
  3. if still not acknowledged 24 hours after the reminder, sets `escalated_at` and notifies officials;
  4. if not collected by `collect_due_at`, marks the request `missed` (kept for the report) and creates
     a fresh one on the next run.
  The agent writes a short MSA message for each request and notification with Gemini (falls back to a
  fixed template if the model is unavailable); the decisions themselves are deterministic rules.
- **Notifications (free):** in-app first. The company portal and the operations area show new,
  overdue and escalated items with a badge. Each request also has a **WhatsApp button** for officials
  that opens `wa.me/<provider whatsapp>` with the ready message. Automatic email to the company is
  next phase (needs a sending domain).
- **Company portal** (provider role, phone-first): list of its requests; buttons "تم استلام الطلب"
  (acknowledge) and "تم الجمع" with a weight field (kg); both call SECURITY DEFINER functions that check
  the provider owns the request.
- **Company performance report** for officials (any date range, default this month): requests sent,
  median time to acknowledge, share collected on time, missed pickups, kg collected per material, and a
  one-paragraph MSA summary by the agent. Printable.
- **GreenMetric waste evidence**: the same page has a section with collected kg per material and
  sorting accuracy for the period, labelled as evidence for the waste category.

### 6. Awareness agent

- Extends the weekly `insights` run for each university (or a new scheduled function, builder's choice):
  1. finds the top mistake for the Faculty of Business in the past 7 days: the item category with the
     most wrong-bin events plus wrong game answers (minimum sample, otherwise falls back to the game's
     most-missed item overall);
  2. creates a `campaigns` row: `focus_category`, `focus_items` (game item ids), `message_ar`,
     `message_en` (a short post for the faculty's social pages, MSA), `baseline_error_rate`, `week_start`;
  3. the following week, sets `result_error_rate` for the same focus and writes a one-line MSA verdict
     ("انخفض الخطأ في فرز الأكواب الورقية من ٤٢٪ إلى ٢٨٪").
- Officials see current and past campaigns, with "copy post" buttons. Students see the campaign as the
  "challenge of the week" in the game.

### 7. Sorting game

- **Item bank** in `src/pages/game/items.js` (data only; one entry per item with id, bin, MSA and
  English names, a one-line MSA rule, an image path). Target 30 items from student life in Jordan. Only
  items with a real photo are playable; the bank ships with the existing 8 and grows as the owner's photos
  arrive (white background, processed to 800 px WebP).
- **Modes:** "تحدّي اليوم" (5 items, the same for everyone that day, chosen deterministically from the
  date and weighted toward the current campaign's focus items; counts once per user per day) and "تدريب"
  (10 items; items the user missed before come back first).
- **Measurement:** a user's first-ever round is the baseline (10 items, no hints shown before answering);
  14 days later the game offers a re-test of the same 10 items. Each answer is saved in a new table
  `game_answers` (`user_id`, `university_id`, `faculty`, `item_id`, `chosen_bin`, `correct`, `mode`,
  `created_at`) via a SECURITY DEFINER function.
- **Ranking:** faculty ranking by daily-challenge accuracy over the last 7 days (minimum 5 players to
  appear). Game answers do not give recycling points.
- The game keeps its current look (cards over the plaza bins) and accessibility (buttons, focus,
  `role="status"`).

### 8. Home page

- The procedural campus is removed from the home page. The background is a muted, looping video walking
  through the faculty, recorded from the Matterport tour (screen recording by the owner, or by the
  builder from the public tour if the owner's recording is not usable), compressed to WebM and MP4 under
  ~4 MB, with a poster image. Reduced motion shows the poster only.
- The five screens keep their structure and MSA copy rewritten for the pilot (the faculty, the scan,
  the right bin and points, the company pickup, start), with UI cards over the video instead of 3D
  effects. The last screen has two actions: "ادخل الكلية" (Faculty page) and "تحدّث مع الوكيل".
- The agent and game pages keep the procedural campus background.

### 9. Meeting pack

- **Pitch deck** (about 10 slides, MSA): problem (unsorted waste, a contracted company no one can
  measure), the faculty, the four agents, live demo, pilot plan and metrics, ask, roadmap.
- **One-page pilot plan:** a 1-week baseline count of wrong items in the faculty's bins, 6 weeks of use,
  a closing count; metrics: wrong-sorting rate, active users, game baseline versus re-test, company
  response time and on-time rate, kg collected. The ask: approval, bins at the proposed stations,
  facilities contact, the company's contact, permission for the tour.
- **Demo script**, step by step for two phones on the demo tenant, ending with the company performance
  report.
- Made as claude.ai artifacts/documents so the owner can open and share them; not committed to the repo.

## Calls made after the builder review

These settle questions a reviewer raised; each is a design call, open to the owner's correction.

1. **One university per account stays.** The meeting runs entirely on the demo tenant: the owner's email
   is its admin, and a second email acts as the company. The real ZUJ tenant gets its first admin (the
   owner or a university official) only when the pilot is approved. No multi-tenant accounts.
2. **Deployment.** Migrations and Edge Functions are applied to the live Supabase project by the builder
   through the Supabase tools, as in earlier phases, and verified there before 2026-12-25. The steps only
   the dashboard allows (email one-time code template showing the code, Site URL and redirect for
   `/staff`) get a short MSA guide in `docs/AGENT_SETUP.md` for the owner. The site deploys when the
   owner merges, as with the last PRs.
3. **Faculty.** For ZUJ tenants, onboarding offers a fixed list of ZUJ faculties instead of free text.
   The app is open to students of every faculty (anyone can pass the stations, and the faculty ranking
   compares faculties). The awareness agent's "Faculty of Business" mistakes come from wrong-bin events
   at the stations (all in the Business building) plus game answers by users whose faculty is Business.
4. **Before approval, the real ZUJ tenant is set up but not live.** Scans of `proposed` stations
   record the scan but do not give `station` verification; the operations agent skips any university
   without an active provider. Half points for photo-only logs apply only to universities with at least
   one `active` station (a per-university flag), so the existing demo university behaves as today.
5. **What triggers a pickup.** Logged items are only a small share of real waste, so the logged-weight
   threshold alone would rarely fire. Requests are created by: (a) an open `full` report at a station,
   from students or cleaners; (b) a routine weekly pickup per material on a day set by officials; (c)
   the logged-weight threshold, as a secondary signal; (d) an official, manually. The pilot plan says
   plainly that the agent's value is following up and measuring the company, not predicting fill.
6. **Invite codes.** Kept only for the old demo university (its published demo codes keep working).
   For ZUJ and the ZUJ demo tenant, staff roles come only from email-bound invites, and
   `redeem_invite` refuses codes for those universities.

## What the owner provides

1. 4–6 Matterport links (one per proposed station) by 2026-12-22.
2. A one-minute screen recording walking slowly through the tour, by 2026-12-22.
3. Photos of game items on white paper, as many as she can; the game works with what arrives.
4. Her email address (demo admin) and a second email to act as the company in the demo.
5. One dashboard step in Supabase (email code template), following the MSA guide.

## Testing

- SQL (PGlite): role and RLS rules for the three spaces (community cannot read operations tables;
  provider sees only its requests; email-bound invites; self-service cannot reach staff roles), station
  scan verification and half/full points, pickup creation, reminder, escalation and missed transitions,
  game answers and daily-challenge counting, campaign error rates.
- Deno: operations agent decisions on fixed clocks; fallback messages without the model; awareness
  agent focus selection; dialect guard on generated text templates.
- Unit (node:test): game item selection (daily challenge determinism, mistakes first), baseline/re-test
  eligibility, station deep-link URL building.
- e2e (Playwright): QR link records a scan and a photo log earns full points; staff sign-in page; provider
  portal acknowledges and records weight; officials see the report; a community user cannot open
  operations pages; Faculty page shows stations; home page shows the video (poster with reduced motion);
  no sideways scroll on new pages at 360/390/1366 in both languages.
- Before handing over on 2026-12-25: the full demo script run end to end on the demo tenant.

## Left to the builder

- Exact table and function names beyond those given, file layout, component structure.
- The QR library and the video encoding settings.
- How the awareness agent run is scheduled (extend `insights` or a new function).
- Visual design of the new pages, within the current identity (tokens, fonts, MSA).
