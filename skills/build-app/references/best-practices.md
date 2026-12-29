# Best practices, performance & security

Cross-cutting guidance for every Vibe app. The per-skill `## Security Checklist` sections hold the detail; this is the consolidated view plus the performance guidance that lives nowhere else.

**Use this to plan, not just to review.** The decisions that matter most — where data comes from, how many calls the UI makes, who can open the app — are **design choices**, cheap to get right up front and expensive to retrofit. Bring perf + security into the build-playbook's **design pass** (before writing code); the pre-ship checklist at the bottom is only the final confirmation.

## Best practices (the defaults of a good Vibe app)

- **Connections-first, through functions.** Live Facilio/CMMS data via connection actions called from a function handler (`callAction`), reached from the browser with `vibe.executeFunction`; browser `vibe.executeAction` is deprecated. The app DB only for the app's own data with no home in Facilio. (`build-connections`, `build-functions`, `build-db`)
- **Discover, never fabricate** slugs/payloads — `search → schemas → execute --dry-run`, then put it in a function handler. (`build-connections`)
- **Every page URL-addressable** — real routes (or hash routing), so views deep-link, bookmark, refresh, and embed. (`build-basics`)
- **Style with FDS** — native look + automatic dark mode unless the user asks otherwise.
- **Schema changes are N-1 compatible** — additive, nullable/defaulted; never drop/rename/retype live columns in one deploy. (`build-db`)
- **Preview → Publish discipline** — deploy lands on preview; the user publishes in the Facilio Vibe UI. Confirm the target account first. (`build-basics`, `build-accounts`)

## Rate limits — design within them

These are hard ceilings; build to stay well under them (verify current values in the docs, as limits can change):

- **Connection action calls: ~100 per minute per user** — counted wherever they run, including inside functions and jobs.
- **All app-client → app-runtime calls: ~100 per user** (`executeFunction` + `executeAgent` + `vibe.fetch`, plus any legacy browser `executeAction`) — a separate, overall budget.

**Worked anti-pattern:** an app that fired **~300 `executeAction` calls from the browser** (one per record) blows *both* limits and is slow. The fix is three moves, in order:

1. **Move the screen's calls into one function.** The browser makes **one** `vibe.executeFunction(...)` (1 client→runtime request); the handler makes the connection calls. That's where all Facilio access belongs anyway.
2. **Analytics with FOQL.** If the screen shows counts, totals or breakdowns from CMMS, one FOQL query in the handler replaces fetching and counting records (`build-foql`). FOQL is for analytics only.
3. **Otherwise fetch in bulk, not per-record.** A **list/bulk action** (`facilio connections search list …`) returns many rows in one call. The number of calls must not grow with the number of records: 1–3 fixed calls per handler, lists **server-side paged**. Only when no list/id-filter/bulk action exists, run the per-record calls as a job in small chunks with a cursor, after telling the user — they still count against the ~100/min limit.

Most remaining excess comes from **repeating the same call**: refetch on every render, two components loading the same list, search on every keystroke, a poll that never stops. Cache, coalesce, debounce, and bound polling. The full playbook (decision ladder, bulk discovery, pagination, TTL cache, debounce, bounded polling, no-N-calls budget, chunked jobs, rate-limit backoff, call budget) is in **`build-connections` → `references/api-efficiency.md`**. Load it for any list, board, search, dashboard, sync, export, or polling feature.

## Performance

- **Kill round-trips.** One `vibe.executeFunction` per screen or user action — never one per row in a render loop (N+1). Inside the handler, use **one FOQL query** for analytics — it counts, sums and groups in one call (`build-foql`); lists and lookups stay on list/get actions. Otherwise fetch the list once with a bulk/list action, and resolve lookups (assignee, site, asset names) with one id-filtered call, not one per row. For writes, search for a **bulk** create/update action before issuing N single writes. Calls inside a function run one after another, so keep each handler to a few connection calls. The CLI's `--params`/`--file` batching is a build-time testing feature, not a runtime one.
- **Page and limit.** Pass the action's paging params (names come from `schemas --with-output`) and filter on the server; render a page, don't pull the whole dataset to show 20 rows. Never assemble a full list page by page in a request; exports and syncs run as a job, a few pages per fire, with a cursor.
- **Don't re-hit within a window.** Load reference data (sites, categories, statuses) once per session; cache working lists with a short TTL and invalidate on the app's own writes; coalesce duplicate in-flight calls; debounce search inputs; patch the changed item locally after a write instead of reloading the list.
- **Bounded polling only.** Prefer realtime (`build-websocket`), webhooks (`build-webhooks`), or a job-computed rollup. A browser poll is one cheap call, ≥ 30–60 s, backs off when nothing changes, and pauses when the tab is hidden.
- **Back off on rate-limit errors.** Retry only transient failures, with exponential backoff and jitter (≤ ~3 tries); never blind-retry a create. Hitting the limit in normal use is a design bug: go back to bulk/list calls.
- **Push heavy/multi-step work to a function.** One `vibe.executeFunction` beats a chain of browser round-trips; do the joins/rollups server-side and return just what the UI needs. (`build-functions`)
- **Cache read-heavy or slow data** in memory (or as a computed rollup in the app DB with a refresh) instead of refetching every render — but never mirror the source of truth; re-read live for anything authoritative.
- **Bundle assets locally.** Faster loads, fewer requests, and nothing to add to CSP allowed-domains. Lazy-load routes/heavy components; keep the initial bundle small (it's static hosting).
- **Jobs: right-size the cadence.** Interval ≥ 15 min; keep each fire under the 15-min timeout; do *incremental* work with a cursor (rows since last run), not full scans. (`build-jobs`)
- **App DB is small-scale.** Select only needed columns, keep tables lean; for large/analytical datasets prefer connections over a local copy.

## Security

- **Secrets stay server-side.** Functions read them from `process.env` / `process.system` (injected per run; `secret()` was removed); the browser sends only `args`. Never hardcode API keys/credentials in app code, never log or expose tokens. (`build-functions`)
- **Identity from `getCurrentUser()`.** Derive user/org from the session — never trust client-supplied identity. In a public app it is `null` for every visitor. That is valid, so never redirect to `vibe.login()`. (`build-basics`)
- **Least privilege for the agent user.** A public app acts in CMMS as its agent user — grant only the roles/permissions it needs; that scope is the app's capability ceiling. (`build-connections`, `build-basics` → `vibe-studio.md`)
- **Treat writes as state-changing.** Confirm inferred create/update/delete with the user; `--dry-run` first. (`build-connections`)
- **Parameterize SQL.** In functions, never string-concatenate caller `args` into SQL — bind parameters (`$1, $2, …`); open the database with `StudioDatabase` and `process.env.SCHEMA / DB_USER / DB_PASSWORD`, and use unqualified table names. (`build-functions`)
- **Multi-tenant isolation.** Scope every query/action by the signed-in user's org/identity; never let one tenant read another's data.
- **Connection actions exposed to others** — honest `--type` (`read`/`write`/`destructive`), precise input/output schemas, and don't publish destructive handlers without intent. (`build-connection`)
- **CSP allowed-domains** — prefer bundling; allowlist only the external hosts you truly need. (`build-basics` → `vibe-studio.md`)
- **Webhook URLs are credentials.** The token in the URL is the only auth and ignores the app's Share setting — never commit or embed it; `rotate-token` if it leaks. Treat payloads as untrusted and dedupe on the sender's event id. (`build-webhooks`)

## Pre-ship checklist

- [ ] Data comes from connections where it lives; app DB only for app-own data
- [ ] No fabricated slugs — discovered, schema-checked, dry-run tested
- [ ] `index.html` at the publish root; external assets bundled (or allowlisted)
- [ ] Front-end reviewed with `build-frontend`, with its *Facilio Vibe apps* rules applied
- [ ] Pages URL-addressable; a public app renders for `getCurrentUser()` = `null` with no login redirect
- [ ] No browser `executeAction`; one function call per screen/action; CMMS analytics via FOQL; lists paged; heavy work in a function
- [ ] Bulk/list actions searched for and used; lookups resolved in one call
- [ ] Reference data loaded once; lists cached with a TTL and invalidated on writes; duplicate in-flight calls coalesced; search debounced
- [ ] No unbounded browser polling; fetch-all loops capped; rate-limit errors backed off, not hammered
- [ ] Call budget checked: a handful of calls on open, ~1 per user action, none that scale with N records
- [ ] Any schema change is N-1 backward-compatible
- [ ] Secrets server-side; SQL parameterized; agent user least-privilege (public apps)
- [ ] Client **and** function tests written for this change and **all passing** (`npm test`); changed functions smoke-run; write payloads `--dry-run`; deployed only through `npm test && npm run build && facilio vibe deploy`
- [ ] Correct account confirmed; deployed to preview; user told to Publish
- [ ] **The deploy printed `Attached source (…)`** — check for that line before handing over a preview URL; source attachment is best-effort and fails silently. Never run `facilio vibe git push` (retired, though the CLI still lists it).
