# Vibe server functions

App-scoped server-side handlers, compiled to WASM (esbuild → Javy/QuickJS), that run SQL against the app's database and call Facilio connections. The logical name is unique **within the app**; the backend stores an app-unique physical name so functions in different apps never collide or see each other.

## Always fetch the authoring guide first

```bash
facilio vibe function instructions   # prints the current guide from ai-studio; org-level, no --app
```

This is the source of truth for the sandbox (what `fetch` can do, what is missing, package rules). It is written for every Studio Function, not only Vibe, so **one detail differs for Vibe apps**: its `StudioDatabase` example reads `process.env.DB_USERNAME`. A Vibe run has no such key — use `process.env.DB_USER` (see the table below). Everything else in the guide applies as written.

## Handler template

```js
import StudioFunctions, { StudioDatabase } from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "workorderlist" });   // `version` is ignored — the platform assigns versions

// The app's own database. Construct it INSIDE execute(), never at module top level.
function db() {
  return new StudioDatabase({
    userName: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    schema: process.env.SCHEMA,
  });
}

server.addHandler({
  name: "list",
  description: "List open work orders",
  parameters: {
    status: { description: "Status to filter on", type: "string" },
    limit:  { description: "Max rows",            type: "number" },
  },
  execute: async (args) => {
    const limit = Math.min(Number(args.limit) || 20, 200);
    const { rows, truncated } = db().query(
      "select id, title, status from workorders where status = $1 order by id limit $2",
      [args.status, limit],
    );
    return { rows, truncated };          // any JSON-serializable value
  },
});

server.execute();                        // REQUIRED, and the last statement
```

Rules the build enforces:

- **Parameter `type` is only `"number"` or `"string"`.** No `array`, `object` or `boolean` — the build rejects them. Args are coerced to the declared type before `execute` runs. For structured input, declare a `string` and `JSON.parse` it in the handler (the browser sends `JSON.stringify(...)`).
- `execute` is always `async` and takes one `args` object. Throwing `new Error("…")` returns that message to the caller.
- `server.execute()` must be the last statement, or the build finds no handlers.
- Function names match `^[a-zA-Z0-9_-]{1,31}$`. `_system` is reserved.

## What a Vibe run is given

There is **no `secret()`** any more — it was removed from `@facilio/studio-functions`, and a file that imports it fails to build. Values are real strings on two objects, injected server-side on every run (vibe-server `FunctionRunUtil.buildEnv` / `buildSystem`). The caller sends only `args`.

| Read as | Key | What it is |
|---------|-----|-----------|
| `process.env` | `SCHEMA` | The app's database schema (`vibe_<uuid>`). Pass it to `StudioDatabase` as-is. |
| `process.env` | `DB_USER` / `DB_PASSWORD` | The app's database login. **Not** `DB_USERNAME`. |
| `process.system` | `CONNECTIONS_URL` | Base URL for Facilio connections |
| `process.system` | `AGENTS_URL` | Base URL for AI agents |
| `process.system` | `VIBE_EVENTS_URL` / `VIBE_EVENTS_TOKEN` | Realtime publishing — used by `new VibeEvents()`, never read directly (see `build-websocket`) |
| `process.system` | `VIBE_APP_URL` | This app's own host — used by `new VibeFiles()` (see `build-files`) |

- The three `process.env` database keys exist **only after `facilio vibe db create`**. Before that they are `undefined` and `new StudioDatabase(...)` throws "userName must be a non-empty string".
- **Service tokens are attached by the host.** Call `fetch(\`${process.system.CONNECTIONS_URL}/…\`)` with no `Authorization`, cookie or org header — the host adds an `X-Service-Token` carrying the calling user, and strips any auth headers you set. Never hardcode a connections host.
- `facilio vibe function` has no way to add your own `process.env` values (the generic guide's `env.json` is not supported through the Vibe CLI). Don't hardcode third-party keys in function code; ask the user how they want the credential handled, e.g. a connection (`build-connections`).

## Querying the app database

```js
const { rows, rowCount, fields, truncated } = db().query(sql, params);
```

- `db.query()` is **synchronous** (no `await` needed). It returns `{ rows, rowCount, fields, truncated }`.
- **Unqualified table names** — `select * from workorders`. The schema comes from the constructor; never write it into SQL, and never use a `schema_<orgid>_…` prefix (rejected).
- A table's name is exactly what `facilio vibe db import --table <name>` created (lowercase).
- **Parameterize every caller value** with `$1, $2, …`. Never string-concatenate an `arg` into SQL.
- Writes work (`insert / update / delete`); use `returning` to get rows back. There is no read-only guard — protect destructive statements yourself.
- **No DDL.** The app's login can read and write rows but cannot `create`, `alter` or `drop` tables (`permission denied for schema …`). Tables are created only by `facilio vibe db import`. Imported tables have no defaults or sequences, so **generate ids and timestamps in the handler**. See `build-db`.
- Statement timeout is about 10 s, and large results are capped (`truncated: true`) — page with `limit`/`offset` or a key cursor.

## Calling connections from a function

**Functions are where an app reaches Facilio data and connected apps.** Browser `vibe.executeAction` is deprecated: every read and write — Facilio CMMS, FOQL, Xero, Salesforce, AI Studio — runs inside a handler, and the browser calls the handler with `vibe.executeFunction`. Discovery is unchanged: find the slug and payload with `facilio connections search / schemas / execute` (`build-connections`), then call it from the function with one helper:

```js
// callAction("facilio-cmms", "list-work-orders", { … }) — the slug `facilio-cmms.list-work-orders` split on the dot.
async function callAction(connection, action, input = {}) {
  const res = await fetch(
    `${process.system.CONNECTIONS_URL}/api/v1/connections/${connection}/actions/${action}/execute`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input }) },
  );
  if (!res.ok) throw new Error(`${connection}.${action} failed: ${res.status} ${await res.text()}`);
  return res.json();
}
```

- **The host attaches the caller's service token.** Send no `Authorization`, cookie or org header and never hardcode a host — both cause `401`.
- **The call runs as the user who invoked the function** (or, for jobs, webhooks and public apps, the app's agent user), with that user's permissions.
- **Read the real response shape once** with `facilio vibe function run` (log the result) and unwrap it in one place; don't guess. Many actions return `{ response: { data: … } }`.
- **Calls are serialized** inside a function, and each counts against the ~100 connection calls/min/user limit. Keep each handler to a **fixed 1–3 calls whatever the number of records**: FOQL (`build-foql`) for analytics, one server-side page of a list action for records, an id-filtered call for related data, a bulk action for many writes. Never `callAction` in a loop over records or pages; for per-record work with no list/bulk action, see `build-connections` → `references/api-efficiency.md` → *When N calls really can't be avoided* (a job, small chunks, a cursor). There are no timers in the sandbox, so a run can't pause between calls.
- **Validate every arg before it reaches a payload** — the browser can send anything. Allow-list picklist values, clamp numbers, and never pass a caller-supplied slug, field name or query through.

A handler per screen, returning only what the screen renders:

```js
import StudioFunctions from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "cmms" });
// ... callAction() from above ...

server.addHandler({
  name: "listOpen",
  description: "One page of open work orders",
  parameters: {
    page:   { description: "Page number, from 1", type: "number" },
    search: { description: "Optional search text", type: "string" },
  },
  execute: async (args) => {
    const page = Math.max(Number.parseInt(args?.page, 10) || 1, 1);
    const search = String(args?.search ?? "").trim().slice(0, 100);
    // Param names come from `facilio connections schemas facilio-cmms.<list-action> --with-output`.
    const res = await callAction("facilio-cmms", "list-work-orders", {
      status: "open", page, perPage: 50, ...(search.length >= 2 ? { search } : {}),
    });
    const rows = res?.response?.data ?? [];
    return rows.map((wo) => ({ id: wo.id, subject: wo.subject, status: wo.status }));
  },
});

server.addHandler({
  name: "close",
  description: "Close one work order",
  parameters: { id: { description: "Work order id", type: "number" } },
  execute: async (args) => {
    const id = Number.parseInt(args?.id, 10);
    if (!id) throw new Error("id is required");
    await callAction("facilio-cmms", "update-work-order", { id, status: "closed" });
    return { id, status: "closed" };
  },
});

server.execute();
```

```ts
// browser
const rows = await vibe.executeFunction('cmms', 'listOpen', { page: 1, search: '' });
await vibe.executeFunction('cmms', 'close', { id: 42 });
```

The action slugs and param names here are examples; use the ones discovery returns.

## Sandbox limits worth designing around

- **Everything is serialized.** `fetch` and `db.query` calls run one after another, even inside `Promise.all`. Budget handler time as the sum of every call.
- `fetch` is HTTPS on port 443 only; private/loopback IPs are blocked; each call times out at about 10 s; bodies are text (UTF-8).
- No `Buffer`, Node built-ins (`fs`, `http`, `crypto`, `stream` …), timers or `file:` dependencies. Use `Uint8Array` + `TextEncoder`/`TextDecoder`. npm packages must be pure JS.
- **Keep runs short.** Long jobs hold a function worker and can delay other runs; split big work into pages and continue from a job cursor (`build-jobs`).

## Preview and production copies

On every app with a preview channel (all apps created today), each function has **two copies**:

| Action | Copy it uses |
|--------|--------------|
| `facilio vibe function create / update / build / run / get` | **preview** |
| `facilio vibe function delete` | **both** — production too, immediately |
| `vibe.executeFunction`, webhooks — on the preview host (`preview-<app>…`) | preview |
| `vibe.executeFunction`, webhooks — on the live host | **production** |
| Scheduled jobs | production |
| Publishing (promote) in the Vibe platform | copies every preview function to production and builds it |

So:

- **A CLI change never reaches production by itself.** It goes live with the next publish, together with the frontend it was tested with. `facilio vibe deploy` doesn't touch production functions either.
- **Test on preview before publishing**: `function run` and the preview host both exercise the copy that will be promoted.
- **Check production after publishing** with `facilio vibe function run <name> <handler> --prod` (CLI 0.19.0+). It runs the published production copy against production data, events and connections, so a handler that writes makes real changes: on production, prefer read-only handlers or a `--dry-run`-style arg. A function created since the last publish answers "not in production yet". `--prod` only runs; nothing else in the CLI changes the production copy.
- A publish **fails** if a function's build fails, and production keeps the previous frontend.
- **`delete` is the exception: it removes the production copy at once**, so the live app breaks if it still calls that function. Ship and publish a version that stops calling it first, then delete.
- Older apps without a preview channel have one copy: CLI changes hit production immediately.
- **Which data a copy sees depends on the app.** On an own-project app the preview copy reads and writes the **preview** database and the production copy the **production** database — separate rows, and production tables have no keys or indexes. On a shared-project app both copies share one database. See `build-db` and `build-basics` → `references/preview-and-production.md`.

## CLI lifecycle — create → build → run

```bash
facilio vibe function create workorderlist --code ./functions/workorderlist.js --description "List open work orders"
facilio vibe function build  workorderlist                                         # compile to WASM (REQUIRED before run)
facilio vibe function run    workorderlist list --args '{"status":"open","limit":20}'
facilio vibe function run    workorderlist list --prod                         # the live production copy (after publish; real data)
facilio vibe function list                                                         # NAME / BUILT / DESCRIPTION
facilio vibe function get    workorderlist                                         # build state + source (--code-only for raw code)
facilio vibe function update workorderlist --code ./functions/workorderlist.js     # re-upload; rebuild afterwards
facilio vibe function delete workorderlist                                         # removes preview AND production copies — at once
```

- `create`/`update --package package.json` bundles npm dependencies.
- `run` runs the preview copy (the one `create`/`update`/`build` change); `run --prod` runs the published production copy.
- All commands accept `--app <linkName>` (default: `vibe.json`'s `app`). Aliases: `fn`, `ls` (list), `show` (get), `rm` (delete), `exec` (run).
- **Always `build` after `update`** — the old WASM keeps running until you do.

## Testing a function

Every handler gets tests before the app is deployed. They run in two layers:

1. **Local, in `npm test`**: Vitest aliases `@facilio/studio-functions` to a stand-in that records each `addHandler` and fakes `StudioDatabase`; tests call `handlers.get(name).execute(args)` directly. Cover valid args, bad args, that infrastructure comes from `process.env` (never args), and any batch caps.
2. **Live, after `build`**: `facilio vibe function run <name> <handler> --args '<same args as the local test>'` and check the result matches.

The stand-in, a worked example, and the gate are in `build-basics` → `references/testing.md`.

## Running a function from the deployed app (SDK)

```ts
const orders = await vibe.executeFunction('workorderlist', 'list', { status: 'open', limit: 20 });
// structured input → one string param:
await vibe.executeFunction('workorders', 'bulkClose', { ids: JSON.stringify([1, 2, 3]) });
```

The backend resolves the app from the host, injects `process.env`/`process.system`, and runs only that app's function (preview or production copy, per the host). Returns the handler's output; throws `VibeError` on failure.

## Fire-and-forget — `executeFunctionAsync`

Starts a run and returns as soon as the server accepts it, instead of holding the connection for the whole handler:

```ts
const { runId } = await vibe.executeFunctionAsync('reports', 'monthly', { month: '2026-01' });
// resolves in milliseconds — the report has not been built, and may not have started
```

The run executes as the same caller and on the same channel a sync call would use. Its wall-clock ceiling is 900 s by default (1–900 s configurable per call); each app has a cap on concurrent runs, past which the call returns `429`.

**Three rules that follow from there being no run record.** Nothing about the run is stored, there is no status endpoint, and the platform publishes no event of its own:

1. **The handler must report itself.** Wrap the body in `try/catch` and publish both outcomes with `VibeEvents` (see `build-websocket`). Skip this and a failure exists only in server logs, where an app author cannot see it.
2. **Correlate with your own id.** The `runId` in the response is **not visible inside the function**. Pass your own id in `args` and echo it in the events you publish.
3. **The browser needs a watchdog.** A run killed by its timeout or by a deploy publishes nothing and is indistinguishable from one still working. Give long-running UI its own timeout.

```ts
// browser — subscribe BEFORE calling; a fast run can finish before a late subscribe lands
const myId = crypto.randomUUID();
vibe.subscribe('reports', (evt) => {
  if (evt.payload.runId !== myId) return;
  evt.payload.ok ? showLink(evt.payload.url) : showError(evt.payload.error);
});
await vibe.executeFunctionAsync('reports', 'monthly', { runId: myId, month: '2026-01' });
```

```js
// handler — publish BOTH branches, or the browser waits forever
import StudioFunctions, { VibeEvents } from "@facilio/studio-functions";
const events = new VibeEvents();   // no arguments

// inside execute:
try {
  const url = await buildReport(args.month);
  await events.publish('reports', { runId: args.runId, ok: true, url });
} catch (e) {
  await events.publish('reports', { runId: args.runId, ok: false, error: e.message });
  throw e;
}
```

Accepted runs live in memory on one server and do not survive a restart. **Work that must not be lost belongs in a scheduled job** (`build-jobs`), which is durable by design — that is the real dividing line between the two.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| Build fails: `secret` is not exported / not a function | Code written for the removed `secret()` API | Read `process.env.SCHEMA / DB_USER / DB_PASSWORD` and `process.system.*` instead |
| Build rejects a parameter type | `type` other than `"number"` / `"string"` | Declare a `string` and `JSON.parse` it in the handler |
| `run` fails: "not built" | Function created or updated but not compiled | `facilio vibe function build <name>` |
| `userName must be a non-empty string` | `process.env.DB_USER` is undefined: DB not provisioned, or the code reads `DB_USERNAME` | `facilio vibe db create`; read `DB_USER` |
| `permission denied for schema …` | The handler ran `create` / `alter` / `drop` | Functions can't run DDL — create tables with `facilio vibe db import` (`build-db`) |
| `relation "…" does not exist` | Wrong table name, or schema written into the SQL | Unqualified name exactly as imported; schema only via the constructor |
| Change works with `function run` but not on the live app | The live host runs the production copy | Publish (promote) the app to carry preview functions to production |
| `function run --prod`: "not in production yet" | The function was created after the last publish | Publish the app, then run it again |
| `function run --prod`: "does not support production runs yet" | The server is older than CLI 0.19.0 expects | Use the preview host or the live app until the server is updated |
| Changes not taking effect | `update` re-uploaded but not rebuilt | Rebuild after every `update` |
| `VibeError` from `executeFunction` | Handler threw, or function/handler name wrong | Check the handler name; reproduce with `function run --args` |
| `400 FUNCTION_NOT_BUILT` from `executeFunctionAsync` | Async validates up front, because after the 202 there is no way to report a failure | `facilio vibe function build <name>` |
| `429` from `executeFunctionAsync` | App is at its concurrent-run cap — backpressure, not a bug | Wait for runs to finish; don't call it in a loop |
| Async run never reports anything | Handler has no `try/catch` publish, or it was killed by the timeout / a restart | Publish both branches; add a client-side watchdog |
| Slow handler, or timeouts inside it | Calls are serialized — N fetches cost N round trips; a loop over records or pages | A fixed 1–3 calls: one server-side page, an id-filtered list, a bulk action or FOQL; per-record work as a chunked job. See `build-connections` → `references/api-efficiency.md` |
| `401` calling a connection | Hand-set `Authorization` header or a hardcoded host | Use `process.system.CONNECTIONS_URL` and no auth headers |
| Function test fails to import `@facilio/studio-functions` | The package isn't on public npm | Alias it to the test stand-in (`build-basics` → `references/testing.md`) |
