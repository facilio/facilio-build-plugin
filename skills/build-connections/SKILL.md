---
name: build-connections
description: "Read and write Facilio CMMS data and call 1000+ connected apps (Xero, Salesforce, QuickBooks, HubSpot, Sage, Workday, ServiceNow, …) from a Vibe app — the DATA LAYER. Discover the right action and payload with the `facilio connections` CLI (search / schemas / execute / link / list), then call it at runtime from a server function (`callAction` on `process.system.CONNECTIONS_URL`) that the browser reaches with `vibe.executeFunction` — browser `vibe.executeAction` is deprecated. This REPLACES any MCP server — there is no MCP, no catalog service, only this CLI on the same `facilio login` session. Trigger on 'list work orders', 'create a work order', 'fetch assets from Facilio', 'call Xero from my app', 'which action does X', `facilio connections search`, `facilio connections execute`, `vibe.executeAction` (deprecated — migrate it), 'connection not active', 'authorize a connection', 'action slug', 'rate limit', 'too many requests', 'bulk update', 'pagination', 'too many API calls', 'app is slow', or any request to DO something in Facilio or an external app. For analytics — counts, sums, breakdowns, dashboard and KPI numbers over CMMS records — use FOQL, run in a function (`build-foql`)."
metadata:
  version: "0.4.0"
---

## How It Works

1. **Always search first.** Whenever the user mentions or implies Facilio data or an external app, run `facilio connections search <normalized use case>`. Never say "I can't access X" before searching — the catalog has 5000+ actions. Split multi-step work into atomic searches (1 query = 1 action), including hidden prerequisites (search "get Salesforce lead" before "update Salesforce lead"). Keep names/emails/IDs OUT of the search text.
2. **Check connection status.** Search reports whether each connection is active. If not, run `facilio connections link <conn> --wait` — it prints an authorize URL (render it as a link) and blocks until ACTIVE. **Never execute against a connection that isn't ACTIVE.**
3. **Read the schema.** `facilio connections schemas <slug> --with-output` (or `execute --get-schema`). Build strictly schema-compliant arguments — never invent fields.
4. **Validate, then execute.** `--dry-run` first for writes, then execute for real. Load `references/connections-loop.md` for batching, accounts, and scoping.
5. **Put it in a function.** Split the slug on the dot (`xero.create_invoice` → `"xero"`, `"create_invoice"`) and call it from a handler with `callAction(connection, action, input)` (`build-functions` → `references/functions-basics.md`). The handler validates its args and returns only what the screen needs; the browser calls it with `vibe.executeFunction(name, handler, args)`. Same session, same slugs, same shapes. **Never add a browser `vibe.executeAction`** — it's deprecated; existing calls move into a handler when you touch that screen.
6. **Report a human summary** of what happened, by name — not raw JSON, unless asked.

## Triggers

Use this skill for: "list/create/update work orders", "fetch assets", "raise a service request", "call Xero/Salesforce/QuickBooks/etc.", `facilio connections search`, `facilio connections schemas`, `facilio connections execute`, `facilio connections link`, `facilio connections list`, `callAction`, `vibe.executeAction` (deprecated), "move executeAction to a function", "action slug", "connection not active", "authorize a connection", "connection slug", or any request to read or write Facilio / external-app data from a Vibe app.

## This is the backbone of a Vibe app

Most Vibe apps are, at heart, a **UI over live Facilio/CMMS data reached through connections** — this skill is the default data layer, and you'll return to it constantly. The reflex for any data-shaped request: **search for the action, then wire it into a function handler the UI calls.** Example — *"build me a work-order kanban board"*:

1. `facilio connections search list work orders` → find the `facilio-cmms.<action>` slug (and one for status updates).
2. `facilio connections schemas <slug> --with-output` → learn the fields (status, priority, assignee…).
3. Write a `board` function: a `list` handler that returns the work orders the board shows (one list action), and a `move` handler that runs the status-update action. The board calls `vibe.executeFunction('board', 'list', …)` on open and `vibe.executeFunction('board', 'move', { id, status })` on drag-drop — columns = statuses, cards = live work orders. **No local table of work orders** — they live in CMMS (see `build-db` for when a table *is* warranted).

**Default to connections for anything that already lives in Facilio or a connected system.** Only reach for the app database (`build-db`) for data that has no home there.

### Analytics over CMMS data → FOQL

When a screen, function or job needs **analytics** — counts, totals, averages, breakdowns by status/site/vendor, rankings, period comparisons — don't fetch records to count them (one call per status bucket, or fetch-all then count/sum in code). **One FOQL query** answers it: a read-only `select … from <module> where … group by …` run through the FOQL query action (search "run a FOQL select query"). Dashboards and KPI tiles are one call each. The handler runs the FOQL through the FOQL connection action like any other action. Load **`build-foql`**. **FOQL is for analytics only**: lists, boards, tables, record details, related names on rows and writes use the CMMS actions.

### Rate limits — prefer bulk, don't burst

Connection action calls are capped at **~100 per minute per user** — counted inside functions and jobs too — and all app-client → app-runtime calls (`executeFunction`, `executeAgent`, `vibe.fetch`) at **~100 per user** overall. So the browser makes **one `executeFunction` per screen or user action**, and the handler makes as few connection calls as it can: a **bulk/list action** (search for one) for records, **one FOQL query** for analytics numbers (`build-foql`), never one call per record. **The number of calls never grows with the number of records** — one or two calls is fine; one per record, or one per page until the list ends, is not. Lists are **server-side paged**: the handler returns one page, and "Next" is one more call. Only when no list, id-filter or bulk action exists do per-record calls happen, and then as a job in small fixed chunks with a cursor (`references/api-efficiency.md` → *When N calls really can't be avoided*). A classic mistake is ~300 browser `executeAction` calls that should have been one function running one list action.

Also: **search for bulk write actions** before N single writes, **paginate** lists server-side (render a page, never fetch-all-then-slice), and **don't re-hit the same call within a window**: cache with a TTL, coalesce duplicate in-flight requests, debounce search, and prefer realtime/webhooks over polling. Back off on rate-limit errors and never retry in a tight loop. **Load `references/api-efficiency.md` whenever the app lists, searches, syncs, exports, or polls data.**

## The MCP replacement

There is **no MCP server** for Facilio Vibe. The `facilio connections` CLI (same `facilio login` session that deploys) is the entire discovery-and-execution surface, and a function's `callAction(...)` is its runtime twin (called from the browser via `vibe.executeFunction`). Anything you'd expect an MCP to do — list tools, read schemas, call actions — is a `facilio connections` subcommand. Never point at an MCP endpoint or guess `/api/...` URLs.

## Public apps: the agent user needs CMMS access

When a **public** Vibe app reads or writes Facilio CMMS data on the app's behalf (not as an individual signed-in user) — for public flows, scheduled jobs, or a `facilio-cmms` action the app runs itself — that traffic runs as the app's **dedicated agent user** (its email is in the Facilio Vibe UI → Settings → Agent user). For it to work, an admin must **add that agent user as a user in the Facilio CMMS with the roles/permissions the app needs**. The agent user's permissions are the **app's capability ceiling** — grant **least privilege** (only what the app actually does). If a public app's CMMS calls come back empty or "permission denied," this grant is the usual missing step. See `build-basics` → `references/vibe-studio.md` (Agent user).

## Security Checklist

- **Treat `execute` as state-changing.** Create/update/delete actions mutate the external system. Confirm with the user before running a write whose arguments you inferred, and prefer `--dry-run` first.
- **Never execute against a non-ACTIVE connection** — authorize it with `link --wait` first.
- **Least privilege for the agent user** — grant a public app's agent user only the CMMS permissions it needs; that scope defines everything the app can do.
- **Don't hardcode action lists** from any doc — they evolve. Rediscover with `facilio connections search` each time.
- **Connection calls live in functions.** The browser never builds an action payload: it sends a handler a few validated args, and the handler allow-lists values, clamps numbers, and never forwards a caller-supplied slug, field name or query.

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/connections-loop.md` | The full search → schemas → link → execute loop, `--dry-run`, `--json`, `--app` scoping, accounts (`--account`), batch execution (`--file`), mapping slugs into a function's `callAction`, and the deprecation of browser `vibe.executeAction`. |
| `references/api-efficiency.md` | Calling actions efficiently at runtime (from functions): finding bulk/list actions, N+1 lookups, pagination (one page per call, fetch-all loops with a cap), TTL caching + in-flight de-duplication, debounce, bounded polling, the no-N-calls rule and per-handler call budget, chunked jobs for unavoidable per-record work, rate-limit backoff, and moving browser `executeAction` calls into functions. Load for any list, board, search, dashboard, sync, export, or polling feature, or "rate limit" / "too many requests" / "slow app". |
| `build-foql` (skill) | Analytics only — counts, sums, averages, breakdowns, dashboards, KPIs, "top N" rankings over Facilio CMMS records — one FOQL `select`, run in a function, instead of fetching and counting records. |
