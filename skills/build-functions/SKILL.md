---
name: build-functions
description: "Server-side business logic for a Vibe app — app-scoped handlers authored with `@facilio/studio-functions`, compiled to WASM, that run SQL against the app database (`StudioDatabase`) and make every Facilio connection call (`callAction` — browser `vibe.executeAction` is deprecated). Each function has a preview copy (what the CLI edits and runs) and a production copy (updated when the app is published). Lifecycle: create → build → run (`facilio vibe function create / build / run / list / get / update / delete`), then invoke from the browser with `vibe.executeFunction(name, handler, args)` — or `vibe.executeFunctionAsync(...)` to start it in the background and get a `runId` back immediately, letting the handler report itself over realtime. Trigger on 'write a server function', 'run logic on the server', `facilio vibe function`, `@facilio/studio-functions`, `server.addHandler`, `StudioDatabase`, `process.env.SCHEMA`, `secret(...)` (removed — migrate it), `vibe.executeFunction`, `vibe.executeFunctionAsync`, `callAction`, 'call a connection from a function', 'move executeAction to a function', 'run it in the background', 'fire and forget', \"don't make the user wait\", 'long-running function', 'function not found', 'test my function', 'run SQL from my app', or logic that shouldn't live in the browser (secrets, multi-step workflows, DB queries). ALWAYS run `facilio vibe function instructions` before authoring."
metadata:
  version: "0.2.0"
---

## How It Works

1. **Fetch the authoritative guide first** — `facilio vibe function instructions` prints the current authoring contract straight from ai-studio (org-level, no `--app`). **Read it before writing any function.** One Vibe difference: its database example reads `process.env.DB_USERNAME`; Vibe injects `process.env.DB_USER`.
2. **Author with `@facilio/studio-functions`** — construct `new StudioFunctions({ name })`, register named handlers with `server.addHandler({...})`, then `server.execute()`. Parameter types are only `"number"` or `"string"` (send structured input as a JSON string). Load `references/functions-basics.md` for the exact handler shape.
3. **Infrastructure comes from the run, never from caller input** — `secret()` was removed. The database is `new StudioDatabase({ userName: process.env.DB_USER, password: process.env.DB_PASSWORD, schema: process.env.SCHEMA })`; connections are `fetch(process.system.CONNECTIONS_URL + …)` with no auth headers (the host attaches the caller's token). The caller passes only `args`.
4. **create → build → run** — `create --code ./fn.js`, then `build` (compiles to WASM — required), then `run <name> <handler> --args '{...}'`. Skipping build makes `run` fail. All of these act on the **preview** copy; publishing the app copies functions to production (`delete` is the exception — it removes production at once). **Test every handler before deploying the app:** unit tests run locally in `npm test` through a `@facilio/studio-functions` stand-in (valid args, bad args, infrastructure from `process.env` not args, batch caps), then a live `run` of each changed handler with the same args. See `build-basics` → `references/testing.md`.
5. **Invoke at runtime** — from the browser, `vibe.executeFunction(name, handler, args)`. The preview host runs the preview copy, the live host the production copy. `process.env`/`process.system` are injected server-side; only `args` cross the wire.
6. **Or don't wait** — `vibe.executeFunctionAsync(name, handler, args)` returns a `runId` in milliseconds and runs the handler in the background, as the same caller. Nothing about the run is stored and the platform publishes no event, so the **handler must report its own outcome** over realtime and the browser needs its own timeout. See `references/functions-basics.md`.

**Functions are where the app calls connections.** Every Facilio read and write — CMMS, FOQL, connected apps, AI Studio — runs in a handler with `callAction` (see `references/functions-basics.md`); browser `vibe.executeAction` is deprecated. Write **one handler per screen or user action** and call it once — that's **1** client→runtime request instead of N, keeping you under the rate limits (~100 client→runtime calls/user; ~100 connection calls/min/user, counted inside functions too). Inside the handler, keep a **fixed 1–3 connection calls whatever the number of records**: one server-side page of a list action, one id-filtered lookup, one bulk write, one FOQL query per analytics figure. Never `callAction` in a loop over records or pages; per-record work that truly has no list/bulk action runs as a job in small chunks with a cursor. See `build-connections` → `references/api-efficiency.md` (paged loop + `runPaced` helper).

**Analytics on CMMS data? Use FOQL in the function.** Counts, totals, averages, breakdowns, rankings and dashboard/KPI numbers are one FOQL `select` through the FOQL connection action, not a paged loop that fetches records to count them. The function runs the query and returns only the figures the screen shows; the browser calls the function once. FOQL is for analytics only — lists and record reads use the CMMS list/get actions. Load `build-foql` → `references/foql-in-functions.md`.

## Triggers

Use this skill for: "server function", "backend logic", `facilio vibe function`, `facilio vibe fn`, `@facilio/studio-functions`, `server.addHandler`, `server.execute()`, `StudioDatabase`, `process.env.SCHEMA`, `process.system.CONNECTIONS_URL`, `secret("SCHEMA")` (outdated code to migrate), `vibe.executeFunction`, `vibe.executeFunctionAsync`, "run a function in the background", "fire and forget", "don't make the user wait", "run SQL in my app", "function not found", "compile function to WASM", or "logic that shouldn't be in the browser".

## Security Checklist

- **Never accept schema/user/tokens from the caller.** Infrastructure comes from values injected per run: `process.env.SCHEMA / DB_USER / DB_PASSWORD` and `process.system.*`. The browser sends only `args`. Never set auth headers on Facilio calls or hardcode a Facilio host.
- **A function must be BUILT before it runs** (`facilio vibe function build <name>`), including before it can be scheduled as a job, back a webhook, or be exposed as a connection action.
- **A CLI change is not live until the app is published.** Jobs and the live host run the production copy; test with `function run` or the preview host, then publish. Removing a function the live app still calls breaks it immediately.
- **`function run --prod` checks what is live** (CLI 0.19.0+): it runs the production copy on production data, so anything it writes is real. It only runs: create, update, build and delete never touch production this way.
- **Functions can't change the schema** (no `create`/`alter`/`drop`); tables come from `facilio vibe db import`. See `build-db`.
- **Functions are app-scoped** — the logical name is unique within the app; the backend stores an app-unique physical name so functions in different apps never collide or see each other.

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/functions-basics.md` | `@facilio/studio-functions` handler template, what a run is given (`process.env` / `process.system`), `StudioDatabase` queries, calling connections, sandbox limits, preview vs production copies, the full create→build→run CLI + aliases, and `vibe.executeFunction` / `executeFunctionAsync` at runtime. |
