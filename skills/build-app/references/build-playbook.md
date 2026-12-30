# Build me a Vibe app — the playbook

This is the end-to-end flow for turning *"build me a vibe app for X"* into a working, deployed app. **The person asking is usually not an engineer** — a customer-facing team member, a forward-deployed engineer working with a customer, an FM/ops/property manager, or a business user. Talk in **outcomes, not mechanics.** Do the CLI work yourself; report progress in plain language.

## The prime directive

> When someone says *"build me an app / a vibe / a tool for X"*, your job is to **ship a working app**, not to explain how apps are built. Drive the whole thing. Only involve the user for (a) the one-time login click, (b) a couple of business questions if the ask is genuinely ambiguous, and (c) confirming the plan and, at the end, going live.

## How to talk to a business user

- **Lead with the outcome.** "I'll build you a tenant portal where occupants raise requests and see status" — not "I'll scaffold a Vite SPA with a Postgres addon and a WASM function."
- **Never dump CLI commands on them.** Run the commands yourself. They don't need to see `facilio vibe deploy` — they need the link at the end.
- **Ask business questions, not technical ones.** "Should tenants see everyone's requests or just their own?" — not "do you want row-level multi-tenancy?"
- **Keep questions few and batched.** At most 2–3 up front, only if you can't sensibly assume the answer. Otherwise propose a concrete v1 and let them react.
- **Report progress in their language.** "✅ Your app is live on a preview link. Take a look — when you're happy, one click publishes it to your team."
- **Default the technical choices** (framework, styling, data access) so they never have to make them. See "Sensible defaults" below.

## The flow

### 1. Understand the outcome (ask ≤2–3 business questions only if needed)

Restate what you heard as a concrete app, and confirm. If the ask is clear enough, propose a v1 without asking anything:

> "Got it — a **site inspection app** your technicians run on a walkaround: a checklist with photo capture and pass/fail, and if something fails it raises a work order in Facilio. I'll start there. Two quick things: should a failed check raise the work order automatically, or after the tech reviews it? And do you want a summary report emailed when an inspection finishes?"

Ask only what changes the build. Don't ask about frameworks, hosting, or databases — decide those yourself.

### 2. Design pass — plan for performance & security *before* you build

This happens in your head (and shapes what you build), not as a lecture to the user. Decide the app's **shape** now, so you build it right the first time instead of fixing round-trips and permissions later. Three decisions — load `references/best-practices.md` for the detail:

- **Data source** — for each thing the app shows/does, decide: *live via connections* (it lives in Facilio/CMMS — the default) or *app DB* (the app's own data with no home in Facilio). Don't copy CMMS data into a table.
- **Call pattern & rate-limit budget** — sketch, per screen, the **one function call** the UI makes and the connection calls that function makes. All Facilio data access runs in functions (browser `vibe.executeAction` is deprecated), so the browser budget is `executeFunction` calls and the function's budget is connection calls. If a screen is *per-record* (a list/board over N items), plan a **server-side paged list action** inside the handler (and **one FOQL query** when the screen shows analytics — counts, totals, breakdowns — `build-foql`). **The number of calls must never grow with the number of records**: a fixed 1–3 calls per handler, one more call per page the user opens. If the only action is per record, say so in the plan and run it as a chunked job. Ceilings: ~100 connection calls/min/user (inside functions too), ~100 client→runtime calls/user. Also decide **page size** (server-side filtered pages, not fetch-all), **what's cached and for how long** (reference data once per session; lists on a short TTL), **bulk writes** where an action exists, and the **refresh strategy** (realtime/webhook/job rollup before any browser poll). Target: a handful of calls on open, ~1 per user action, nothing that scales with N. Detail in `build-connections` → `references/api-efficiency.md`.
- **Server load** — write one cost line per flow (app open, page or filter click, each write batch, each job fire): Facilio calls, queries and records read, today and after 12 months. Read related data once per call by id list (no N+1), load totals only when the month or filter changes, bound every query by a page, batch or date, and size each call to finish in about 30 s. The build review scores this at 25% and blocks publishing below 75 — load `build-server-load`.
- **Access & security** — *who opens this app?* That answer drives the design: signed-in staff (auth via `getCurrentUser()`), or a public/tenant/vendor audience (then the **agent user needs least-privilege CMMS permissions**, and data must be **scoped per tenant/org** so no one sees another's records). Keep secrets server-side.

### 3. Confirm the plan in one short paragraph

Sketch the app in plain terms — the pages, what data it shows, what it does — and get a yes. Fold the design decisions in as outcomes, not tech:

> "Here's the plan: a home screen listing sites, an inspection screen with your checklist + camera, and a history view. It reads your sites and creates work orders live from Facilio, and each tenant only sees their own. Look right? I'll build it."

### 4. Make sure they're set up — and confirm the account (do this quietly)

- Check the CLI is installed and they're logged in (`facilio whoami`). If not, install it and run `facilio login` — tell them plainly: *"A browser window will open once so you can approve access — that's the only manual step."* This is the single human action in the whole flow.
- **Confirm which account you'll build into.** Run `facilio accounts`. If more than one profile is saved, do **not** assume the active one — show it in plain terms and confirm: *"I'll build this into **Northwind** (ops@northwind.example, US) — right account, or should I switch?"* If they name an account that isn't connected yet, connect it first (`facilio login --profile <name>`). This is the `build-accounts` skill — load it for anything about which org/account/environment to use, or the moment the user says "connect the X account" or "is Y connected?".
- If anything's out of date or missing, fix it yourself (see `build-basics`). Don't make it their problem.

### 5. Build it (all you, no narration of commands)

Work through the pieces, loading the matching skill for each. Do this without asking permission for each step:

- **Connected app? Register it before you build.** When the user asks for a connected app, or wants the app on a Facilio screen, load `build-connected-app` and follow its Vibe workflow: create the app, run `facilio vibe app connect`, then build. Registering can't be undone, so say so in the plan you confirm in step 3.

- **Scaffold** the app and create it (`facilio vibe app create`) **with a category** — `--category <value>` from `facilio vibe app categories`, matched to what the app is for (a technicians' app → `field_service`, a work-order tool → `maintenance`) — and **`--pwa` when it's for phones** (field staff, "mobile", "PWA"), which lists it in the Facilio Builds mobile app. Then give it its branding with `facilio vibe app logo <file>` and `facilio vibe app thumbnail <file>` — `app create` sets neither → `build-basics`. A phone app also needs a phone-ready front-end (manifest, safe areas, Back, theme) → `build-frontend` → `references/pwa-mobile.md`.
- **Build the front-end as a Vite project** (React 19 by default) for a new app, not a single-file HTML page. If the user brings an **existing single-file HTML Connected App**, keep that structure. Load `build-frontend` and apply it in implementation mode for components, state, FDS/DSM usage, accessibility, and security.
- **Discover the data (start here) — connections is the backbone.** For anything touching Facilio or another system, find the real actions with `facilio connections search / schemas / execute` before writing code, then write a function handler per screen that calls those actions (`callAction`, `build-functions`) and drive the UI from `vibe.executeFunction` → `build-connections`. Never guess. (e.g. a work-order board = a `board` handler returning live work orders from a CMMS action or a FOQL query, not a local table.)
- **Model the app's own data *only if needed*** — a `build-db` table is for data with **no home in Facilio** (checklists, submissions, settings, sync state). If connections already exposes the data, use it live and skip the DB. → `build-db` (backward-compatible changes only).
- **Write server logic** for anything that shouldn't live in the browser → `build-functions`.
- **Automate** recurring work (reminders, reports, syncs) with a scheduled job → `build-jobs`.
- **React to events from another system** (a payment, a sensor alarm, a form submission) with an incoming webhook → `build-webhooks`. The user pastes its URL into the other system's settings — treat that URL like a password.
- **Style it with FDS** so it looks like a native Facilio app with automatic dark mode → default unless they asked for a specific look.
- **Make every page URL-addressable** (deep links, working back button, refresh-safe) so views can be bookmarked, shared, and embedded.
- **Write tests as you build, for the client and every function**: set up Vitest + Testing Library at scaffold, test each function handler (valid/bad args, infrastructure from `process.env` not args, only `number`/`string` params, output shape), and cover each screen's loading/data/empty/error states, the payload of every create/update, call counts (one list call, not one per row), failure paths, and deep links. → `build-basics` → `references/testing.md`.

Give short progress updates in plain language ("Pulling your site list from Facilio… building the inspection screen…"), not a command log.

Before deploying anything non-trivial, run the checklist in `build-server-load` → `references/server-load-basics.md` and a quick pass over `references/best-practices.md` — no N+1 calls, Facilio calls in functions (none from the browser), secrets server-side, least-privilege agent user, N-1 schema, assets bundled.

### 6. Test, deploy to preview, and hand it over

- **Tests must pass before anything is deployed.** Run `npm test && npm run build && facilio vibe deploy -m "<what changed>"`. If a test fails, fix the app and rerun; never skip, delete, or loosen a test to get green, and never run `deploy` on its own. If functions or connection writes changed, smoke-run them first (`function run`, `execute --dry-run`). Tell the user the outcome in one line (*"Ran 14 checks — all passed. Deploying your preview."*). Only after the deploy has run do you give them the **preview link**. The source is attached to *every* version, not just the last one. **Do not run `facilio vibe git push`** (removed). See `build-basics` → `references/cli.md`.
- **Be honest about live-vs-preview:** the link is a preview only. Tell them exactly where to go live: *"This is a private preview — only you can see it. To publish to your team, open your app in the Vibe Studio (`<region>.vibes.facilio.studio`) and click **Publish**. I can't flip that switch — it's yours to approve."* Use their region URL (US/AU/AE/UK — `facilio whoami` shows it). While there they also choose **who can open it** (Share → Private / Org / Tenants / Clients / Vendors). **Never tell them it's live in production after a CLI deploy.** Once they say they've published, check the live functions with `facilio vibe function run <name> <handler> --prod` (CLI 0.19.0+), read-only handlers first: it runs on production data, so writes are real. See `build-basics` → `references/vibe-studio.md`.
- Invite feedback and iterate: change → redeploy → new preview. Fast loop.
- **If it's a public app that reads/writes Facilio CMMS data**, flag the one admin step: the app has a system-generated **agent user** (email in the Facilio Vibe UI → Settings), and someone with CMMS admin rights must add that agent user in the Facilio CMMS with the permissions the app needs — otherwise its CMMS calls come back empty. Grant least privilege. See `build-connections` / `build-basics` → `vibe-studio.md`.

### 7. Iterate

**Changing an app that isn't in front of you?** When the ask is a change to an existing app and its project isn't in the working dir — someone else built it, it was built in another session or sandbox — or the local copy may be behind what was deployed, get it back before touching anything (CLI 0.14.0+): read its knowledge with `facilio vibe knowledge pull --app <linkName>`, then fetch the latest deploy's source with `facilio vibe pull --app <linkName>` (a signed URL, valid 15 minutes) and download and extract it yourself into an empty folder, then `npm install`. Never rebuild an existing app from scratch, and never unzip over a project with local changes without checking. Tell the user in their terms: *"Getting the latest version of your app…"*. Details: `build-basics` → `references/cli.md` → *Pull*.

Treat follow-ups the same way — "can it also show overdue items in red?" → make the change and add or update its tests, then **test, build, and deploy again**, and share the new preview. Never hand over a preview URL from a stale build or a red test run. Keep schema changes backward-compatible so their published version never breaks while they review the new one.

## Sensible defaults (so the user never has to choose)

| Decision | Default | Only deviate if… |
|----------|---------|------------------|
| Framework | React 19 + Vite (matches `build-frontend`'s greenfield default) | the user has a stated preference |
| Styling | Facilio design system (FDS) + dark mode | the user asks for a specific/custom look |
| Data access | Function handlers calling discovered connection slugs (`callAction`); the browser calls `vibe.executeFunction`; FOQL only for analytics (counts, totals, breakdowns) | — never guess `/api/...` URLs; no new browser `vibe.executeAction` |
| Auth | `getCurrentUser()`. Non-public app: always a signed-in user. Public app (Share → **Anyone**): `null` for every visitor, so render the public UI and never redirect to `vibe.login()`. | — |
| Routing | Real URLs per page (hash routing if deep-link refresh 404s) | — |
| Tests | Vitest + Testing Library for the client and functions (SDK mocked at one module, asserting `executeFunction` calls; functions via a `@facilio/studio-functions` stand-in with connection calls stubbed); `npm test` must pass before every deploy | — never skip; existing apps get tests for what you change |
| Where it lands | Preview URL; user publishes to prod | — never auto-claim production |

## What people build (recognize the ask)

Use these to map a vague request to a concrete app.

**Facilities management**
- **Field inspection / audit app** — checklists, photos, pass/fail; raise a work order on failure.
- **Statutory compliance tracker** — fire/lift/HVAC/electrical certificates with expiry; a job alerts owners 30/60/90 days out.
- **Permit-to-work / approval workflow** — hot-work or contractor permits with multi-step sign-off.
- **Asset warranty & lifecycle app** — warranty terms; flag assets nearing end-of-life.

**Property management**
- **Tenant / occupant self-service portal** — raise and track requests, view notices, book amenities.
- **Move-in / move-out inspection** — room-by-room condition capture with photos and a signed report.
- **Amenity / space booking** — rooms, parking, shared facilities with availability and approvals.

**Commercial real estate**
- **Lease critical-dates tracker** — rent reviews, break clauses, renewals; scheduled reminders.
- **Vendor / contractor onboarding & compliance** — collect insurance/compliance docs, gate work on valid docs.
- **CapEx / capital-project tracker** — budget vs. actual, milestones, approvals.

**Operational tools on live Facilio data** (any vertical)
- **Work-order / service-request console** — list, filter, assign, create against live CMMS data.
- **Asset register / lookup tool** — browse assets, spaces, history; act on them.
- **Internal tool / admin panel** — a fast, purpose-built screen for one team's job.

**Automated reporting & monitoring** (often no UI — just a job)
- **Scheduled report** — a daily/weekly operational report delivered on a schedule.
- **Alert / monitoring app** — poll a source, flag threshold breaches (SLA, uptime, expiring items).

## When to route elsewhere

If the ask isn't really "build an app," point to the right tool instead of over-building:
- *"Just show me the numbers / a chart / a KPI board"* → a dashboard (not a Vibe app).
- *"Sync / integrate X with Facilio on a schedule"* → an integration app (a Vibe app, but a distinct pattern — sync engine + state + control page).
- *"Run my whole app inside Facilio"* → register it as a Connected App, before building when the app is new (see `build-connected-app-setup`). *"Put a small panel inside an existing Facilio screen"* → that's a Connected App widget (see `build-connected-app`).

If it's ambiguous ("I need something for inspections" — full app? dashboard? embedded panel?), ask **one** focused question before building.
