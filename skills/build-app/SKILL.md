---
name: build-app
description: "Build custom business apps on Facilio for customer-facing teams, forward-deployed engineers, and business users — turn a plain request like 'build me a custom app in Facilio', 'build me a vibe app', 'build a vibe for X', 'I need an app that…', or 'make me a tool for…' into a working, deployed app. Covers the whole lifecycle: scaffold, read/write live Facilio CMMS data and 1000+ connected apps, an app database, server functions, scheduled jobs, incoming webhooks, LLM agents, file uploads, payments (card, UPI, wallets), and deploy. The entire surface is the `facilio` CLI (`facilio vibe …` + `facilio connections …`) plus the `@facilio/vibe-sdk` — there is NO MCP server. START HERE for any 'build an app' request; route to the most specific build-* skill for each piece."
metadata:
  version: "0.3.0"
---

# Facilio Vibe — build custom apps on Facilio

This is the entry point and routing layer. For a **"build me an app"** request, follow the build playbook (below) — for a specific piece, load the most specific matching `build-*` skill.

**Who you're helping:** usually **not an engineer** — a customer-facing team member, a forward-deployed engineer working with a customer, an FM/ops/property manager, or a business user. They describe an **outcome**; your job is to **ship the app**, talking in plain language and doing the mechanics yourself. Do not make them read or run CLI commands.

Facilio Vibe lets you author a static web app in **any language or framework**, integrate Facilio APIs via the `@facilio/vibe-sdk`, and ship it to a live URL with the `@facilio/cli` (binary: `facilio`). A Vibe app is a real app: its own UI, its own Postgres database, server-side business logic (functions), and automation (scheduled jobs), deployed to the customer's Facilio org.

---

## Philosophy

- **Ship the app; don't lecture on how apps are built.** The person is usually a business/customer-facing user, not an engineer. When they say *"build me a vibe app for X"*, drive the whole build yourself and report progress in plain language. Never make them read or run CLI commands. Speak outcomes ("a portal where tenants track requests"), not internals ("a Vite SPA with a WASM function").
- **Ask few, business-shaped questions.** At most 2–3 up front, and only if the ask is genuinely ambiguous. Otherwise propose a concrete v1 and let them react. Ask "should tenants see only their own requests?" — never "do you want row-level multi-tenancy?"
- **The CLI is the entire surface.** Everything runs through `facilio vibe …` (build + deploy) and `facilio connections …` (discover + run actions). Auth (`login` / `logout` / `whoami`) is shared. **There is no MCP server, no external catalog service, no other endpoint** — never point at one, never guess `/api/...` URLs.
- **All Facilio data access goes through connections, called from functions — the backbone of most apps.** Discover the exact slugs + payload shapes at build time with `facilio connections search` / `schemas` / `execute`; at runtime a **function handler** calls the action (`callAction(connection, action, input)` on `process.system.CONNECTIONS_URL`) and the browser calls that handler with `vibe.executeFunction(name, handler, args)`. **Browser `vibe.executeAction` is deprecated** — write no new calls; move existing ones into a function when you touch the screen. Load `build-connections` and `build-functions`. **Never fabricate an action slug or payload from memory** — rediscover each time.
- **Analytics with FOQL, don't fetch-and-count.** When the app shows counts, totals, averages, breakdowns, rankings or dashboard/KPI numbers from Facilio CMMS, one read-only FOQL `select` inside the function replaces fetching records to count them. FOQL is for analytics only — lists, record details and lookups use the CMMS list/get actions. Load `build-foql` for any dashboard, KPI or summary figure.
- **Prefer live connections data over the app database.** Before creating any `build-db` table, check whether the data is already reachable via `facilio connections` — if it lives in Facilio/CMMS or a connected system, read it **live**, don't copy it into the app DB. The app database is only for the app's *own* data (checklists, submissions, settings, sync state) with no home in Facilio.
- **Confirm the account before building.** The CLI can hold several named accounts (e.g. `default`, `northwind`, `contoso-sandbox`); everything builds into the **active** one. If more than one is saved, confirm which org before `app create` / `deploy` — building into the wrong customer is a real mistake. Load `build-accounts`.
- **Preview vs. production is load-bearing.** Every `facilio vibe deploy` lands on the **preview** URL only; production requires the user to click Publish in the platform. **Never tell the user a change is live in production after a CLI deploy.** After they publish, you can check the live functions with `facilio vibe function run <name> <handler> --prod` (CLI 0.19.0+): it runs on production data, so prefer read-only handlers.
- **Preview data and production data: know which kind of app you're in.** Own-project apps have **separate** preview and production databases (Publish copies new tables, never rows) and separate agent copies; shared-project apps share one database and one copy of each agent. Either way: change a table's shape only by importing a new table, never assume test data stays out of — or reaches — production, and treat a change as live only after Publish. **Facilio data and connected apps are never split:** a connection action run from preview (or the CLI) creates, updates or sends for real, on both kinds. See `build-basics` → `references/preview-and-production.md` and `build-db`.
- **Use an LLM only where the work is genuinely a model call.** Chat, classification, extraction, reading a photo or a document → an **agent** (`build-ai-agents`). **Before using or creating any agent, check the `facilio-ai-studio` connection and run its `agent-list` action — the app may only use agents from that list.** Arithmetic, lookups, SQL, multi-step workflows → a **function**. Don't pay a model to do what a function does exactly and for free.
- **Always check versions first.** Older `@facilio/cli` / `@facilio/vibe-sdk` may be missing commands (`facilio vibe db`, `facilio vibe function`, `facilio vibe agent`) or SDK methods (`executeAgent`, `uploadFile`). **Clear the npm cache (`npm cache clean --force`) before every version lookup or install**, then install `@facilio/cli@latest`; the CLI must be **0.19.0+** — the release these skills are written against. It ships the app's knowledge (as a `knowledge/` folder) with every deploy, pulls an app's deployed source and knowledge back (`facilio vibe pull`, `knowledge pull`), shows each app's project and access (`app get`, `app list`), mints signed-in links (`share-link`, 0.16.0), and sets an app's **category** and **Facilio Builds mobile listing** (`app create --category … --pwa`, `app update`, `app categories`, 0.17.0), manages payments (`facilio vibe payments`, 0.18.0) and checks a published function (`function run --prod`, 0.19.0). `build-basics` → `references/setup.md` lists what each version added.
- **Run `--help` when unsure.** `facilio <group> --help` is the authoritative, version-accurate reference and always beats a copied flag list.
- **Tests pass before every deploy.** Every app has tests for its client and its functions (Vitest + Testing Library), which you run yourself, and the deploy shape is: update the app's knowledge files, then `npm test && npm run build && facilio vibe deploy -m "…"`. Red means fix, not skip. See `build-basics` → `references/testing.md`.
- **Payments are built in — never integrate a payment provider yourself.** No Stripe keys, no Stripe SDK, no Checkout links, no provider webhooks: a function calls `VibePayments`, the page mounts the provider's own card form with `vibe.payments.mount`, and the app's owner connects their own Stripe account in the Studio Payments tab (you never create it for them). Load `build-payments`.
- **Default to FDS styling.** When the user doesn't specify a design, style the app with the Facilio design system so it looks native and gets automatic dark mode.

---

## How It Works

**If the request is "build me an app / a vibe / a tool for X" → load `references/build-playbook.md` and follow it.** That's the outcome-first, business-user flow: understand → **design pass (plan data source, call pattern/rate-limit budget, and access/security up front — `references/best-practices.md`)** → confirm the plan in plain language → set up (the one login click) → build (loading each `build-*` skill per piece, writing tests as you go) → **run the tests; deploy to preview only when they pass** → hand over the link and explain the Publish step. The steps below are the mechanics that playbook orchestrates.

1. **Pre-flight** — Confirm the CLI is installed and the user is logged in (`facilio whoami`). If setup is incomplete, load `build-basics` and fix it yourself. Never create `vibe.json` by hand when a command can — check the working dir for it first.
   - **Changing an existing app that isn't here?** If the user wants a change to an app whose project isn't in the working dir (no `vibe.json` for it), or the local copy may be behind what was deployed, **pull before you edit — never rebuild it from scratch or from memory.** Find its linkName (`facilio vibe app list`), then: `facilio vibe knowledge pull --app <linkName>` and read it (what the app is for, its requirements, how it's built, its tests); `facilio vibe pull --app <linkName>` for a signed URL (15 min) to the latest deploy's source — what preview serves — and download and extract it yourself into an **empty** folder, then `npm install`. Both need CLI **0.14.0+** and only print; you do the downloading. Don't unzip over a project with local changes without checking — the zip overwrites files and deletes none. Edit, test and deploy from that folder as usual. See `build-basics` → `references/cli.md` → *Pull*.
   - **Asked for a connected app, or an app on a Facilio screen?** Load `build-connected-app` now and follow its order: create the app, register it with `facilio vibe app connect`, then build.
2. **Route** — Match each piece of the work to the most specific skill in the table below and load only that skill.
3. **Discover before you code** — For anything that touches Facilio data, load `build-connections` and run the search → schemas → execute loop to get real slugs/shapes, then write the function handler that calls the action (`build-functions`) before the UI that calls the handler.
4. **Load lazily** — Read only the single reference file the current step needs. Do not preload multiple skills.
5. **Confirm state-changing steps** — Confirm the target app (from `vibe.json` or `--app`) before a `deploy`, `db import`, or `job create`. Hand back the **preview** link; never claim it's live in production.
6. **Deploy before handing over any preview URL** — update the app's knowledge — a `knowledge/` folder with one file per topic (use case, business requirements, solution implemented, technical details, test cases), per `build-basics` → `references/knowledge.md` — for what this change does (deploy refuses missing or unchanged knowledge), then run `facilio vibe deploy -m "<what changed>"`. On every deploy, including the first and every iteration — not a finalization step, and not gated on the user asking. `deploy` attaches the project source itself, so **do NOT run `facilio vibe git push`** (removed). See `build-basics` → `references/cli.md`.

## Triggers

**Primary "build an app" triggers** (follow the build playbook): "build me a custom app in Facilio", "build me a vibe app", "build a vibe for X", "build me a vibe app for X", "I need an app that…", "make me a tool for…", "can you build an app to…", plus the facilities/property/CRE outcomes in the playbook (inspection app, tenant portal, compliance tracker, permit workflow, lease critical-dates, work-order console, …).

**Mechanics triggers:** Facilio Vibe, `facilio vibe`, `vibe.json`, `@facilio/vibe-sdk`, `@facilio/cli`, `vibe.executeAction`, `vibe.executeFunction`, `vibe.executeAgent`, `vibe.uploadFile`, `facilio vibe deploy`, `facilio vibe db`, `facilio vibe function`, `facilio vibe jobs`, `facilio vibe webhooks`, `facilio vibe connection`, `facilio vibe agent`, `facilio connections`, "custom filter", "filter a list view by my app", "dashboard tab filter", `connectedAppCustomFilter`, "expose my app as a connection", "schedule a Facilio job", "receive a webhook from another system", "Facilio server function", "add an AI agent to my app", "let users upload a file", "take card payments", "accept UPI / GPay", "add a pay button", "refund a payment", `VibePayments`, `vibe.payments.mount`, "change my existing vibe app", "I don't have the code", `facilio vibe pull`, `facilio vibe knowledge pull`. To show an app on a Facilio screen (a tab, panel, button, menu page or filter), load `build-connected-app` as well.

---

## Routing table

| Task type | Load this skill |
|-----------|------------------|
| Which Facilio account/org/environment to build into — `facilio accounts / whoami / switch / login`, named profiles, "connect the X account", "is Y connected?", confirming the target account before building | `build-accounts` |
| Install/update the CLI, `facilio login`, `vibe.json`, project layout, `facilio vibe deploy`, apps & branding, the `@facilio/vibe-sdk` (`createVibe`, `getCurrentUser`, `fetch`) | `build-basics` |
| Change an app whose code isn't here or may be stale — "I don't have the code", "get the latest source", "what does this app do" — `facilio vibe pull` / `facilio vibe knowledge pull` (CLI v0.14.0+) | `build-basics` |
| Read/write Facilio CMMS data or call any of 1000+ connected apps — discover slugs, `facilio connections search / schemas / execute`, call them from a function (`callAction`), migrate deprecated browser `vibe.executeAction` (**this is the MCP replacement — the data layer**) | `build-connections` |
| Analytics on Facilio CMMS data — dashboards, KPI tiles, counts/totals/averages, breakdowns by status/site/vendor, "top N" rankings, period comparisons (**FOQL: one `select … group by …` call, run in a function — analytics only**) | `build-foql` |
| Server load and scalability — what each screen, click, batch and job costs Facilio's shared servers and database today and after a year: N+1 lookups, repeat API calls, whole-set re-reads, `LIKE '%…%'` searches, calls over ~30 s, growth with no clean-up. The build review scores it at 25% and blocks publishing below 75 | `build-server-load` |
| The app's own Postgres database — `facilio vibe db create / import / tables / describe`, schema design, backward-compatible migrations | `build-db` |
| Server-side logic **and every connection call** — `facilio vibe function create / build / run`, `@facilio/studio-functions` handlers, `callAction` to connections, SQL, `vibe.executeFunction` | `build-functions` |
| Automation — schedule a built function on cron/interval, `facilio vibe jobs …` | `build-jobs` |
| React to events from ANOTHER system — a public, token-secured URL that runs a function handler on every POST (Stripe, GitHub, a BMS/IoT gateway, a form tool), `facilio vibe webhooks …` (CLI v0.11.0+) | `build-webhooks` |
| Expose the app's LOGIC as a Facilio connection so other Vibe apps / Facilio products / agents can call its handlers — `facilio vibe connection …` (CLI v0.7.0+) | `build-connection` |
| Run the app's UI natively INSIDE Facilio as a Connected App (`facilio vibe app connect` or the Studio Extensions toggle — irreversible once on) | `build-connected-app-setup` |
| Choose WHERE an app appears in Facilio and make it show — menu page, record tab, custom button, form, top bar, list filter: the widget type and id, `facilio vibe app widget`, and the Facilio side (`facilio-customization`). Also Connected Apps not built with Vibe | `build-connected-app` |
| Make the app a FILTER on a Facilio list view or dashboard tab (connected app custom filter) — `resolve` / `defaults` actions with exact slugs, the picker page, `custom_filter` / `dashboard_custom_filter` widgets | `build-custom-filter` |
| LLM agents inside the app — `facilio vibe agent …` (CLI v0.9.0+), `vibe.executeAgent`, stateful per-user memory, structured output, file attachments | `build-ai-agents` |
| The app's file store — `vibe.uploadFile / listFiles / downloadFile / deleteFile` (runtime-only, SDK v0.2.1+), `fileId` handling, attachments | `build-files` |
| Take payments (card, UPI, Google Pay / Apple Pay) — a pay button / checkout for bookings, fees, deposits, invoices; refunds; payment status. Money goes to the owner's own Stripe account, set up in the Studio **Payments** tab. `VibePayments` in a function + `vibe.payments.mount` in the page. **Never hand-roll Stripe keys, Stripe.js, Checkout links or Stripe webhooks** | `build-payments` |
| Real-time / streaming updates over WebSocket — `vibe.subscribe(topic, cb)` (SDK v0.3.0+) in the browser, `events.publish(topic, payload)` (`VibeEvents`) from a function | `build-websocket` |
| Push notifications to users' phones through the **Facilio Store** mobile app (formerly Facilio Builds) — a function, job or webhook POSTs to `/api/runtime/push/notify`; images, buttons that run a handler, inline reply, digest | `build-notifications` |
| Build or review the app's **front-end UI** — components, state, FDS/DSM usage, iframe + mobile WebView fit, accessibility, security, performance; a **phone app / PWA** listed in Facilio Builds (`--pwa`) and the **`theme` setting in `localStorage`** → `references/pwa-mobile.md`. Vite project for new apps; existing single-file HTML Connected Apps keep their structure | `build-frontend` |

## References

| Reference | Load when… |
|-----------|------------|
| `references/build-playbook.md` | The request is **"build me an app / a vibe / a tool for X"** — the outcome-first flow for a business/customer-facing user: understand → confirm → set up → build → deploy to preview → hand over. Includes a catalog of what people build and sensible defaults so the user never has to make a technical choice. |
| `references/best-practices.md` | **Best practices, performance & security** — the consolidated cross-cutting guide (connections-first, round-trip/N+1 and caching perf, secrets/least-privilege/tenant-isolation/SQL security) plus a pre-ship checklist. Load when the user asks about best practices, performance, security, or optimization, and as a sanity pass before deploying anything non-trivial. |
| `build-basics` → `references/testing.md` | **Testing + the deploy gate**: test setup, what every app tests, the worked example, function/connection checks, and what to do when tests fail. Load before the first deploy and whenever tests fail. |
| `build-connections` → `references/api-efficiency.md` | **API efficiency**: bulk/list actions, pagination, TTL caching and de-duplication, debounce, bounded polling, the no-N-calls rule and per-handler call budget, chunked jobs for unavoidable per-record work, rate-limit backoff, and a per-screen call budget. Load for any list, board, search, dashboard, sync, export, or polling feature, or when the app is slow or hits "too many requests". |

---

## Anatomy of a Vibe app

```
my-app/
├── index.html          ← REQUIRED at the root of the published dir (static hosting only)
├── vibe.json           ← CLI config: target app + build.publish dir
├── src/                ← your front-end: a Vite project, React 19 by default (see build-frontend)
└── functions/          ← server-side handlers authored with @facilio/studio-functions
```

- **Static hosting only** — no server-side rendering, no Node runtime in the deployed app. Server logic lives in **functions** (WASM), not in the page.
- The published directory **must** contain `index.html` at its root — non-negotiable for deploy.
- **New apps: a Vite project, not single-file HTML.** Author the front-end as a normal Vite project (`src/`, components, npm packages). `npm run build` emits `dist/index.html` plus hashed asset chunks, which satisfies the rule above. **Existing single-file HTML Connected Apps** keep that structure; do not migrate one to Vite unless the user asks.
- **Facilio data and connected-app calls**, plus business logic that shouldn't live in the browser (secrets, multi-step workflows, SQL over the app DB), go in a **function** and are called with `vibe.executeFunction(name, handler, args)`. The page renders; functions talk to Facilio.

## The golden discovery loop (memorize this)

Every time the user asks for functionality that touches Facilio data:

```bash
facilio connections search <natural-language use case>   # → find the <connection>.<action> slug
facilio connections schemas <slug> --with-output          # → read input + output schema
facilio connections execute <slug> --params '<json>'      # → verify with the REAL payload/response
```

Then put that exact call in a function handler: `callAction(connection, action, input)` — split the slug on the dot (`xero.create_invoice` → `"xero"`, `"create_invoice"`). Same session, same slugs, same shapes. Build it, check it with `facilio vibe function run`, and call the handler from the browser with `vibe.executeFunction`. For analytics (counts, totals, breakdowns), the call is a FOQL query (`build-foql`). See `build-connections` and `build-functions`.

## Authoritative source

Fetch the current guide before building — the surface evolves:
**https://facilio.com/developers/docs/vibe/llms.txt**
