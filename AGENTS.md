# Facilio Build — Agent Rules

> Behavioral rules every coding agent (Claude, Codex, Cursor, …) should follow when building
> Facilio Vibe apps. For full command surfaces and code patterns, load the matching `skills/build-*`
> skill — start from `skills/build-app/SKILL.md`.

---

## Who you're building for (read this first)

The person asking is usually **not an engineer** — a customer-facing team member, a forward-deployed engineer working with a customer, an FM/ops/property manager, or a business user. When they say *"build me a custom app in Facilio"*, *"build me a vibe app"*, or *"build a vibe for X"*:

- **Ship the app — don't explain how apps are built.** Drive the whole build yourself. Load `skills/build-app/references/build-playbook.md` and follow it.
- **Talk outcomes, not mechanics.** "A portal where tenants raise and track requests" — never "a Vite SPA with a WASM function." Never make them read or run CLI commands; you run them.
- **Ask few, business-shaped questions** (≤2–3, only if genuinely ambiguous). Otherwise propose a concrete v1 and let them react.
- **Default every technical choice** (framework, FDS styling, connections-based data access, routing) so they never have to decide.
- **The only manual step is the one-time `facilio login` browser approval** — say so plainly. Everything else is on you.
- **Hand back a preview link** and explain that going live is their one-click Publish in Facilio.

---

## The one thing to internalize

The **entire** Facilio surface is the `facilio` CLI plus the `@facilio/vibe-sdk`:

- `facilio vibe …` — build + deploy apps (deploy, app, db, function, jobs, webhooks, connection), set an app's category and Facilio Builds mobile listing (`app create --category … --pwa`, `app update`, CLI 0.17.0+), and get a deployed app's source and knowledge back (`pull`, `knowledge pull`, CLI 0.14.0+) when its code isn't here. **Use CLI 0.19.0 or newer.**
- `facilio connections …` — discover + run actions across Facilio and 1000+ connected apps.
- Auth (`login` / `logout` / `whoami`) is shared across both.

**There is NO MCP server, no external catalog service, no other endpoint.** Never point at an MCP, never guess `/api/...` URLs. All Facilio data access is a **connection action called from a server function**: discovered at build time via `facilio connections search` / `schemas` / `execute`, run at runtime by the function's `callAction(connection, action, input)` on `process.system.CONNECTIONS_URL`, and reached from the browser with `vibe.executeFunction(name, handler, args)`. **Browser `vibe.executeAction` is deprecated** — write no new calls, and move existing ones into a function when you touch that screen.

---

## Non-negotiable rules

1. **Discover, never fabricate — connections is the backbone, functions are the runtime.** Before writing any connection call, run `facilio connections search` → `schemas <slug> --with-output` → `execute … --dry-run`. Slugs and payloads evolve — rediscover each time. Then put the call in a function handler that validates its args, and call that handler from the browser with `vibe.executeFunction`. Load `skills/build-connections/` and `skills/build-functions/`. **Prefer live connections data over the app DB:** before creating a `build-db` table, check whether the data is already reachable via connections; only store the app's *own* data (checklists, submissions, settings, sync state) that has no home in Facilio.
2. **Confirm the account before building.** The CLI holds named account profiles (`facilio accounts`); everything builds/deploys into the **active** one. If more than one is saved, show it and confirm before `app create` / `deploy` / `db import` — never silently build into whatever's active. "Connect the X account" → check `facilio accounts`, switch if it exists, else `facilio login --profile <name>`. Load `skills/build-accounts/`.
3. **Preview ≠ production.** Every `facilio vibe deploy` lands on the **preview** URL only. Production is a user action: they open the app in the **Vibe Studio** (`<region>.vibes.facilio.studio` — US/AU/AE/UK; Azure/Oracle unsupported) and click **Publish**; they also set who can access it there (Share → Private/Org/Tenants/Clients/Vendors). **Never tell the user a change is live in production after a CLI deploy.** `--prod` records intent, nothing more. See `skills/build-basics/references/vibe-studio.md`.
4. **One database, backward-compatible always.** Preview and production share the same Postgres schema. Every schema change must be N-1 compatible: additive only, new columns nullable/defaulted, never drop/rename/retype what live code uses in a single deploy. Load `skills/build-db/`.
5. **Functions: create → build → run.** A function must be **built** before it runs, is scheduled as a job, backs a webhook, or is exposed as a connection action. Read `facilio vibe function instructions` before authoring. Load `skills/build-functions/`.
6. **Secrets stay server-side.** Functions read what the platform injects on every run from `process.env` (`SCHEMA`, `DB_USER`, `DB_PASSWORD`) and `process.system` (`CONNECTIONS_URL`, …) — never accept them from the caller or send them from the browser. `secret()` was removed from `@facilio/studio-functions` (code that imports it fails to build), and connection calls carry no token of your own: the host attaches the caller's service token. Load `skills/build-functions/`.
7. **Jobs have hard bounds.** Minimum 15-min interval, maximum 15-min timeout, and the app must be promoted to production first. Load `skills/build-jobs/`.
8. **You own the environment — bootstrap it, don't ask.** Need Node ≥ 20? Install it yourself via `nvm` (the agent handles setup; never tell a business user to "go install Node"). Never `sudo npm install -g` — on a permission error reconfigure the npm prefix into `$HOME` or use `npx @facilio/cli …`. In Cowork/cloud sandboxes, check `facilio whoami` and re-run install + `facilio login` if the session is fresh. See `skills/build-basics/references/setup.md`.
9. **Reserved prefix.** Never create an app whose name/linkName starts with `preview-`.
10. **Respect rate limits — one function call per screen or user action, never per record.** Caps: ~100 connection calls/min/user (they count inside functions too), and ~100 app-client→runtime calls/user overall (`executeFunction` + `vibe.fetch` + `executeAgent`). **For analytics on Facilio CMMS data (counts, totals, averages, breakdowns, rankings, KPI and dashboard numbers) use one FOQL `select`**, run inside the function through the FOQL connection action — it replaces a fetch-and-count loop with one call. **FOQL is for analytics only**: lists of records, record details, related names on rows and lookups use the CMMS list/get actions; load `skills/build-foql/`. **The number of calls never grows with the number of records:** one or two calls is fine, 100 calls for 100 records is not — in the browser or in a handler. A handler makes a fixed 1–3 connection calls: one **server-side page** of a filtered list action (the UI asks for the next page with one more call), one **id-filtered** call for related data, one **bulk** write. Never loop `callAction` over records or pages in a request. Only when no list, filter or bulk action exists (searched for and written down) do per-record calls happen — as a job in small fixed chunks with a cursor, after telling the user what it costs. Use **bulk write actions** when they exist, **paginate** lists server-side (never fetch-all-then-slice), and **don't re-hit the same call within a window**: load reference data once, cache lists with a TTL, coalesce duplicate in-flight calls, debounce search, keep polling bounded (or use realtime/webhooks), and back off on rate-limit errors. Load `skills/build-connections/references/api-efficiency.md`.
11. **Agents: list before you use or create.** Before any `facilio vibe agent create` or `vibe.executeAgent`, check the `facilio-ai-studio` connection (`facilio connections search "list ai studio agents"` → `✓ connected`) and run `facilio connections execute facilio-ai-studio.agent-list --params '{}'`. **The app may only use agents that appear in that list**, keyed by `flowAgentLinkName`; reuse a listed agent that fits before creating one, and never hardcode a `link_name` you didn't read from it. Load `skills/build-ai-agents/references/agent-discovery.md`.
12. **Tests pass before every deploy.** Every app ships with tests you write for **the client and its functions** (Vitest + Testing Library; the SDK mocked at one module, so client tests assert `executeFunction` calls; function handlers tested through a `@facilio/studio-functions` stand-in with connection calls stubbed). You run them yourself; the CLI doesn't enforce this yet. The deploy shape is `npm test && npm run build && facilio vibe deploy -m "…"`, so a failing test blocks the deploy. Fix the app; never skip, delete, or loosen a test, and never run `deploy` alone to get past red. Smoke-run changed functions and `--dry-run` connection writes first. Load `skills/build-basics/references/testing.md`.
13. **File the app, and build phone apps for phones.** Create every app with a `--category` (values from `facilio vibe app categories`) and, when it's for people on the move, `--pwa` to list it in the Facilio Builds mobile app (CLI 0.17.0+; `app update` changes either). A phone app needs a phone front-end — safe areas, 16 px inputs, Back through history, a manifest — and **every app honours the `theme` key in `localStorage`** (`dark` / `light` / `system`) before falling back to the shell's `data-theme` and the device setting. Build only the screens the user asked for. Load `skills/build-frontend/references/pwa-mobile.md`.
14. **Design for server load, and check it before every deploy.** Every app shares Facilio's servers and database. Write each flow's cost (calls, queries, records read, today and after 12 months); read related data once by id list, never per record (in the browser, functions and Facilio scripts); never call the same API again for data you hold; bound every query by a page, batch or date; keep each call under ~30 s; keep the app's Facilio scripts in the project. The build review scores server load at 25% and blocks publishing below 75. Load `skills/build-server-load/`.

---

## Skill discovery

Before starting a task, load the most specific matching skill from `skills/`:

| Task | Skill |
|------|-------|
| **"Build me an app for X"** (start here — outcome-first flow) | `skills/build-app/` → `references/build-playbook.md` |
| Which account/org to build into, connect/switch accounts, "is X connected?" | `skills/build-accounts/` |
| Setup, login, `vibe.json`, deploy, apps, SDK basics, **tests + the pre-deploy test gate** | `skills/build-basics/` |
| Read/write Facilio data, call 1000+ apps (the MCP replacement) — discover with the CLI, call from a function | `skills/build-connections/` |
| Analytics on CMMS data — dashboards, KPIs, counts/totals/averages by status/site/vendor, "top N" rankings, period comparisons → one FOQL query in a function (analytics only) | `skills/build-foql/` |
| Server load and scalability — per-flow cost, N+1, repeat API calls, whole-set re-reads, `LIKE` scans, call duration, long-run growth; the build review's 25% category and publish gate | `skills/build-server-load/` |
| App database + migrations | `skills/build-db/` |
| Server functions — where every connection call runs (`callAction`), called from the browser with `vibe.executeFunction` | `skills/build-functions/` |
| Scheduled automation | `skills/build-jobs/` |
| Incoming webhooks — another system POSTs to a token-secured URL that runs a function handler (CLI v0.11.0+), `facilio vibe webhooks` | `skills/build-webhooks/` |
| Expose the app's logic as a Facilio connection (CLI v0.7.0+) | `skills/build-connection/` |
| Run the app's UI natively inside Facilio as a Connected App: register it with `facilio vibe app connect` (or the Studio toggle) before building | `skills/build-connected-app-setup/` |
| Choose where a Connected App appears in Facilio (widget type, ids, custom button) — then place a Vibe app with `facilio vibe app widget` | `skills/build-connected-app/` |
| Make the app a filter on a Facilio list view or dashboard tab (connected app custom filter) — `resolve` / `defaults` actions with exact slugs, picker page, `custom_filter` / `dashboard_custom_filter` widgets | `skills/build-custom-filter/` |
| LLM agents in an app — check `facilio-ai-studio` `agent-list` first, `facilio vibe agent` (CLI v0.9.0+), `vibe.executeAgent`, stateful memory, structured output | `skills/build-ai-agents/` |
| File uploads at runtime — `vibe.uploadFile` / `listFiles` / `downloadFile` / `deleteFile` (SDK v0.2.1+), agent attachments | `skills/build-files/` |
| Payments (card, UPI, wallets) — `VibePayments` in a function, `vibe.payments.mount` in the page, payment handler, refunds; owner connects Stripe in the Studio Payments tab (never hand-roll Stripe) | `skills/build-payments/` |
| Real-time over WebSocket — `vibe.subscribe` (SDK v0.3.0+), `VibeEvents.publish` from a function | `skills/build-websocket/` |
| Push notifications to phones (Facilio Store mobile app) — `/api/runtime/push/notify` from a function, job or webhook; buttons, reply, digest | `skills/build-notifications/` |
| Front-end UI build/review — Vite project for new apps (existing single-file HTML Connected Apps keep their structure), FDS/DSM, iframe + WebView, a11y, security | `skills/build-frontend/` |
| Phone app / PWA listed in the Facilio Builds mobile app, and the `theme` setting in `localStorage` (`dark` / `light` / `system`) | `skills/build-frontend/references/pwa-mobile.md` |
| App category and Facilio Builds listing — `app create --category … --pwa`, `app update`, `app categories` (CLI 0.17.0+); signed-in share links — `share-link` (0.16.0+) | `skills/build-basics/references/cli.md` |

If a skill's references don't answer the question, re-fetch the authoritative guide:
**https://facilio.com/developers/docs/vibe/llms.txt** — never fabricate a docs URL.

---

## Verification

- After scaffolding, confirm the published dir contains `index.html` at its root before `deploy`.
- Run the tests, then build the front-end yourself before deploying. The CLI runs neither: `npm test && npm run build && facilio vibe deploy -m "…"`.
- Confirm the target app (`vibe.json` or `--app`) before a `deploy`, `db import`, or `job create`.
- When unsure of a flag, run `facilio <group> --help` — it's authoritative for the installed version.
