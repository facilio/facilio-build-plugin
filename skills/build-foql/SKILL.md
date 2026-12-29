---
name: build-foql
description: "FOQL — Facilio's read-only, SQL-like SELECT over CMMS modules — for ANALYTICS ONLY: counts, totals, averages, min/max, breakdowns, rankings and period comparisons behind dashboards, KPI tiles and summary figures. One `select … where … group by …` replaces fetching records just to count or sum them. Run it from a Studio Function (`@facilio/studio-functions`) through the FOQL connection action and call that function from the browser with `vibe.executeFunction` (browser `vibe.executeAction` is deprecated). Not for lists, tables, boards, record details, related names on rows or writes — those use the CMMS actions. Trigger on 'dashboard', 'KPI', 'analytics', 'how many work orders', 'count by status', 'spend by vendor', 'breakdown by site', 'top N', 'aggregate', 'group by', 'rollup', 'summary numbers', `FOQL`, `run-foql-query`."
metadata:
  version: "0.2.0"
---

## How It Works

1. **Is this analytics?** Use FOQL only when the screen, function or job needs **numbers about** CMMS records — a count, total, average, min/max, a breakdown by status/site/vendor/category, a ranking, or a period comparison. If it needs **the records themselves** (a list, table, board, detail view, a page of rows with names), stop: use the CMMS list/get actions (`build-connections`). See **When to use** and **When not to use** below.
2. **Discover the action at build time.** `facilio connections search "run a FOQL select query on Facilio records"` → expect `facilio-analytics-dashboards.run-foql-query` (one string input, `q`) → `facilio connections schemas <slug> --with-output`. Confirm the connection is ACTIVE (`facilio connections link <conn> --wait` if not). Use the slug the search returns.
3. **Get exact names, then prove the figure.** Module/field names are case-sensitive and never auto-corrected; read them from the module's metadata action (search "get work order metadata" / "get custom module metadata"). Load `references/foql-basics.md` for the dialect and limits. Run the query once with `facilio connections execute <slug> --params '{"q":"…"}' --json` and sanity-check the number with the user's expectation.
4. **Put the query in a function, not the browser.** Write a `@facilio/studio-functions` handler that runs the FOQL through `process.system.CONNECTIONS_URL` (the host attaches the caller's token) and returns only the figures the screen shows. The browser makes **one** `vibe.executeFunction(...)` per analytics screen. Load `references/foql-in-functions.md`. Read `facilio vibe function instructions` and `build-functions` before authoring.
5. **Build, test, run.** `facilio vibe function create / build`, unit-test the handler with the connection call stubbed, then `facilio vibe function run <fn> <handler> --args '{…}'` and compare with step 3's figure.

## Why in a function

- **Browser `vibe.executeAction` is deprecated.** All Facilio data access runs in functions; the browser talks only to the app's own handlers.
- **One request per screen.** A dashboard's 5 tiles are 5 FOQL calls inside one handler, so the browser makes 1 client→runtime call, not 5.
- **The query never leaves the server.** The browser sends validated filter args (a month, a priority, a site id); the handler builds `q`. Users can't send their own `select`.
- **Figures can be shaped and stored.** Trim labels, default missing totals, sort rankings, and, when it's expensive or historical, write a snapshot to the app DB from a job.

## When to use FOQL (analytics)

| The screen needs… | FOQL |
| --- | --- |
| A KPI number — open work orders, overdue count, total spend | `select count(id) as total from workorder where …` |
| A sum / average / min / max of a cost, duration or reading | `select sum(totalCost) as spend, avg(totalCost) as avgCost from workorder where …` |
| A breakdown chart — by status, site, category, priority, vendor | `select status.displayName as state, count(id) as total from workorder group by status.displayName` |
| A ranking — top vendors by spend, busiest sites | group on the server, sort the grouped rows in the handler |
| A period comparison — this month vs last month | one count/sum query per period |
| A rollup a job stores as a daily snapshot | one `group by` query per job fire |
| A cross-tab — spend by category and status | `… group by category.name, status.displayName` (≤ 4 group fields) |

## When not to use FOQL

FOQL is **only** for analytics. Everything else uses the CMMS actions (`build-connections`), called from a function:

- **Lists, tables, boards, search results** — the records themselves, paged → the module's list/search action.
- **A record's detail** — fields, related lists, attachments → the get action.
- **Related names on rows** (vendor, site, assignee) → fields the list action already returns, or one id-filtered lookup call.
- **Existence checks before an action** ("does this asset have an open work order?") → a filtered list action.
- **Writes** — create, update, delete, state transitions (FOQL only accepts `select`).
- **Exports and syncs** of records → a paged list loop in a job.
- **Data outside Facilio CMMS** — Xero, Salesforce and other apps have their own actions.
- **Long time-series trends** (per day/week for months) — no date bucketing; use a Facilio report, or a job that stores one snapshot per period.
- **The user only wants to view numbers** a Facilio dashboard already shows — suggest the dashboard instead of building an app (see the build playbook).

## Better practices

- **Select the number, never the rows.** If the UI shows "42 open", query `count(id)`, don't list and count.
- **Group on the label you show**, but following a lookup drops records whose lookup is empty — group on the bare lookup when the buckets must add up to the total (`references/foql-basics.md`).
- **One handler per analytics screen**, returning every figure that screen shows. Calls inside a function run one after another (about 10 s timeout each), so keep a handler to a handful of queries; split heavy screens.
- **Cache in the browser** with a TTL (`build-connections` → `references/api-efficiency.md`); prefer an explicit Refresh to polling.
- **Dates from real date maths**, as quoted ISO-8601 with the org's zone; end bound is the first moment of the next period. Never hand-compute epoch ms.
- **Check `success`.** FOQL errors come back inside a successful call as `{ success: false, error: { code, message } }`.
- **Permissions decide the figures.** The function runs as the calling user; jobs, webhooks and public apps run as the app's agent user, whose CMMS role caps what FOQL counts.
- **Preview reads real data.** A preview function counts the live org's records — say so before presenting figures as test data.

## Triggers

"dashboard", "KPI tiles", "analytics", "summary numbers", "how many …", "count by status", "total/average … by …", "spend by vendor", "breakdown by site/category/priority", "top N", "aggregate", "group by", "rollup", "this month vs last month", "dashboard counts stop at a page size", `FOQL`, `run-foql-query`, `select count(id) from workorder`.

## Security Checklist

- **Build `q` in the function from validated args only.** Handler params are `string`/`number`; check values against a fixed list or parse numbers, escape `'` as `''`, and never accept a field name, module name or whole query from the browser.
- **Read-only by design** — never try to use FOQL for writes.
- **Least privilege** for the agent user on public apps and jobs; FOQL counts everything that role can read.
- **Scope in `where`** (site, tenant, requester), never by filtering results in the browser.
- **Return figures, not records** — the browser gets the numbers the screen shows.

## References

| Reference | Load when… |
| --- | --- |
| `references/foql-basics.md` | Writing any FOQL query: statement shape, SELECT items and lookups, operator-by-field-type matrix, dates, `in` and subqueries, aggregates, limits, the validate checklist, analytics examples, error codes. |
| `references/foql-in-functions.md` | Running FOQL from a Studio Function and calling it from the browser: the `foql()` helper, a dashboard handler, safe query building, replacing fetch-and-count loops, rankings, periods, job snapshots, tests, and the review checklist. |
