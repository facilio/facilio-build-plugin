# API efficiency — bulk, paginate, and don't re-hit

All Facilio and connected-app access runs in **functions**: the browser calls a handler with `vibe.executeFunction`, and the handler calls actions with `callAction` (`build-functions` → `references/functions-basics.md`). Browser `vibe.executeAction` is deprecated. Two ceilings apply:

- **Connection action calls: ~100 per minute per user** — every `callAction` inside a function or job counts.
- **All app-client → app-runtime calls: ~100 per user** (`executeFunction` + `executeAgent` + `vibe.fetch`, plus any legacy browser `executeAction`).

Design so a normal session sits **well under** both. A fast, cheap app and a well-behaved one are the same app: fewer calls means faster first paint for the user *and* less load on the platform. Apply the rules below during the build-playbook **design pass**, not after the app is slow.

## The rule: the number of calls never grows with the number of records

**One or two calls is fine. N calls — one per record, one per page until done — is not.** A screen over 100 records must not run 100 connection calls back to back, in the browser *or* in a handler: it's slow (calls inside a function run one after another, each up to ~10 s), it burns the ~100/min limit for every user of the org, and it gets worse as the data grows.

| Where | Budget | What that looks like |
|---|---|---|
| Browser → app | **1 `executeFunction` per screen or user action** | Open a screen = 1 call. Next page = 1 call. Save = 1 call. |
| Inside a request handler | **1–3 connection calls, fixed** | One filtered list page (+ one id-filtered lookup); a write + its read-back; one FOQL query per analytics figure |
| Job fire | **A small fixed chunk** (e.g. ≤ 20 calls), with a stored cursor | Process one chunk, save where it stopped, continue next fire |

If you're about to write `callAction` inside a `for`, `while`, `.map` or `forEach` over records, stop and go down the ladder.

## The decision ladder — pick the highest rung that works

The browser side is always the same: **one `vibe.executeFunction` per screen or user action.** The ladder is about what that handler does:

0. **One FOQL query — analytics only** — when the screen shows **numbers about** Facilio CMMS records (counts, sums, averages, breakdowns, rankings): one read-only `select … from <module> where … group by …` through the FOQL connection action returns them in one call. Dashboards and KPI tiles belong here; lists and record reads don't. Load the `build-foql` skill.
1. **One server-side page** — a `list`/`search` action filtered on the server (status, site, date range, a set of ids) and paged by the server (`page`/`limit`/`offset`/cursor from the schema). The UI shows that page; "Next" is one more call for the next page. **Never loop pages in a handler to assemble the whole list.**
2. **One id-filtered call for related data** — N lookups (assignees, sites, assets) become one list call with an id-list filter, mapped in the handler.
3. **One bulk action** — for writes, a bulk create/update/delete action that takes an array, instead of N single-record writes.
4. **Genuinely no list, filter or bulk action exists** — only now do N calls happen, and only as background work: see *When N calls really can't be avoided* below. Never inside a screen's request.

**Never** loop over records from the browser — not `executeFunction` in a `.map`, not one call per card or row, and no browser `executeAction` at all. A handler that loops a get action per record is the same bug moved to the server.

## 1. Find the bulk / list action at build time

Bulk actions exist for many entities but not all — **search for them, never assume either way**:

```bash
facilio connections search list work orders              # the list/search action
facilio connections search bulk update work orders       # a bulk write, if one exists
facilio connections search update multiple work orders
facilio connections schemas <slug> --with-output         # read the real input + output shape
```

What to look for in the schema:

| Signal in `schemas --with-output` | What it means |
|---|---|
| An input that is an **array of records** | A bulk write — send all N in one call |
| A filter field that accepts **a list of ids** or an "in"-style operator | Resolve N lookups (assignees, sites, assets) with one call, then build a map |
| Paging inputs (a page number, offset, cursor/token, page size) | The action paginates — see section 2 |
| A total/count or "next page" field in the output | Drive paging from it; don't make a separate count call |
| A `fields`/select-style input | Ask only for the columns the screen renders |

Then prove it with the real payload before writing code: `facilio connections execute <slug> --params '<json>'` (and `--dry-run` first for writes). Parameter names differ per action — **always copy them from the schema**, never from another action or this doc.

**Lookups, the N+1 trap.** A table of work orders that shows the assignee name must not call "get user" per row. Either the list action already returns the related name (check the output schema first), or collect the distinct ids and fetch them in **one** list call with an id filter:

```js
// Inside the handler: rows came from ONE list call. Resolve their assignees with ONE more call, not rows.length calls.
const ID_FILTER_PARAM = '<id-list filter field from schemas --with-output>';

const ids = [...new Set(rows.map((r) => r.assigneeId).filter(Boolean))];
const users = ids.length
  ? await callAction('facilio-cmms', '<list-users-action>', { [ID_FILTER_PARAM]: ids })
  : { response: { data: [] } };
const byId = new Map((users.response?.data ?? []).map((u) => [u.id, u]));
return rows.map((r) => ({ ...r, assignee: byId.get(r.assigneeId)?.name ?? '—' }));
```

## 2. Paginate — render a page, not the dataset

**Fetch one page at a time.** Show the first page fast, then load the next on "Next" / "Load more" / scroll. Never fetch everything and slice it client-side, and never fire all pages at once with `Promise.all`. The handler takes the page as an arg and passes the action's paging params:

```js
// Handler `page` in the screen's function. Fill the param names from `schemas --with-output` — they differ per action.
const PAGE_PARAM = '<page or offset field from the schema>';
const SIZE_PARAM = '<page-size field from the schema>';
const PAGE_SIZE = 50;

server.addHandler({
  name: 'page',
  description: 'One page of open work orders',
  parameters: {
    page:   { description: 'Page number, from 1', type: 'number' },
    siteId: { description: 'Optional site id', type: 'number' },
  },
  execute: async (args) => {
    const page = Math.max(Number.parseInt(args?.page, 10) || 1, 1);
    const siteId = Number.parseInt(args?.siteId, 10);
    const res = await callAction('facilio-cmms', '<list-action>', {
      status: 'open', ...(siteId ? { siteId } : {}),   // filters applied server-side
      [PAGE_PARAM]: page,                               // if the schema uses an offset, pass (page - 1) * PAGE_SIZE
      [SIZE_PARAM]: PAGE_SIZE,
    });
    const rows = res.response?.data ?? [];
    return { rows, hasMore: rows.length === PAGE_SIZE }; // or use the "next"/total field if the output has one
  },
});
```

```ts
// browser
const { rows, hasMore } = await vibe.executeFunction('workorders', 'page', { page, siteId });
```

Rules:

- **Page size:** big enough that a typical screen is one call (25–100 rows), never "everything". Respect any maximum the schema states.
- **Filter on the server, not in the browser.** Pass status/site/date filters to the handler, and from it to the action. Fetching 2,000 rows to show the 30 open ones wastes calls *and* memory.
- **Search boxes** query the server with the typed text (debounced, section 3), not a local filter over a full download.
- **Keep the page in the URL** (`?page=3`) so refresh and deep-links don't restart from page 1 and re-fetch pages already seen.
- **Render only what's visible.** For long scrolling lists, virtualize rows; for tabs, load a tab's data when it opens, not on app start.

**If you only need a number or a breakdown, don't page at all** — one FOQL `count` / `sum` / `group by` query returns it (`build-foql`).

**Never assemble "all records" in a request handler.** A handler that loops pages until the list ends is N calls in disguise: 5,000 work orders at 100 per page is 50 back-to-back calls in one request. The screen shows a server-side page; search and filters narrow it on the server.

**When you genuinely need every record** (an export, a sync, a one-off backfill), run it as **background work in a job**: each fire reads a small fixed number of pages, saves the cursor in the app DB, and stops. The next fire continues.

```js
// Job handler: read at most PAGES_PER_FIRE pages per fire, then save the cursor and stop.
// Param names come from `facilio connections schemas <slug> --with-output`.
const PAGE_SIZE = 100;
const PAGES_PER_FIRE = 3;   // a fixed, small number of calls per fire, whatever the total

// The app's own export table (created with `facilio vibe db import`). These are database writes, not API calls.
function saveRows(db, rows) {
  for (const r of rows) db.query("insert into export_rows (id, subject) values ($1, $2)", [r.id, r.subject]);
}

async function exportNextChunk(db) {
  const state = db.query("select cursor, done from export_state where id = $1", ["workorders"]).rows[0] ?? { cursor: 1, done: false };
  if (state.done) return { done: true };
  let page = Number(state.cursor) || 1;
  for (let i = 0; i < PAGES_PER_FIRE; i++) {           // bounded by PAGES_PER_FIRE, not by the data
    const res = await callAction("facilio-cmms", "<list-action>", { page, perPage: PAGE_SIZE, sortBy: "id" });
    const rows = res?.response?.data ?? [];
    saveRows(db, rows);                                 // the app's own export table
    if (rows.length < PAGE_SIZE) {
      db.query("update export_state set cursor = $1, done = true where id = $2", [page, "workorders"]);
      return { done: true };
    }
    page += 1;
  }
  db.query("update export_state set cursor = $1 where id = $2", [page, "workorders"]);
  return { done: false, nextPage: page };
}
```

Sort by a stable key (id) so pages don't shift between fires, and tell the user the export completes over several runs.

## 3. Don't re-hit the same API within a window

Most excess calls are the **same** call repeated: two components loading the same list, a re-render refetching, a search firing on every keystroke, a poll that never stops. Fix those before anything else.

**Cache with a TTL and coalesce in-flight requests.** One small wrapper covers both: identical calls made while one is pending share its promise, and a fresh result is reused until it expires. Writes invalidate.

```ts
// cachedFunction.ts — TTL cache + in-flight de-duplication for read handlers called with vibe.executeFunction.
type Entry = { at: number; value?: unknown; pending?: Promise<unknown> };
const cache = new Map<string, Entry>();

export async function cachedFunction<T>(
  vibe: { executeFunction: (fn: string, handler: string, args: object) => Promise<T> },
  fn: string,
  handler: string,
  args: object,
  ttlMs = 60_000,
): Promise<T> {
  const key = `${fn}.${handler}:${JSON.stringify(args)}`;
  const hit = cache.get(key);
  if (hit?.pending) return hit.pending as Promise<T>;                 // same call already in flight
  if (hit && 'value' in hit && Date.now() - hit.at < ttlMs) return hit.value as T;

  const pending = vibe.executeFunction(fn, handler, args)
    .then((value) => { cache.set(key, { at: Date.now(), value }); return value; })
    .catch((err) => { cache.delete(key); throw err; });             // never cache a failure
  cache.set(key, { at: Date.now(), pending });
  return pending;
}

// Call after a write so the next read is fresh, e.g. invalidate('workorders.page')
export function invalidate(prefix: string) {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key);
}
```

Cache only **read** handlers. Never cache a handler that writes.

Pick the TTL by how fast the data changes and how bad a stale read is:

| Data | Typical TTL | Notes |
|---|---|---|
| Reference data — sites, buildings, categories, statuses, priorities, users list | Session (load once) | Fetch once at startup or first use; share across every screen |
| Working lists — open work orders, requests, assets | 30–120 s | Invalidate on the app's own writes; offer a manual Refresh |
| A record being edited, approvals, money, anything authoritative | No cache | Re-read right before acting on it |

The cache is per tab, in memory. Don't persist CMMS records to `localStorage` — they go stale and may be tenant-sensitive. If you already use a data library (TanStack Query, SWR), use its `staleTime` / dedupe settings instead of this wrapper, and turn off refetch-on-window-focus for heavy lists.

**Debounce input-driven calls.** Search-as-you-type and filter sliders call the server only after the user pauses, and only for meaningful input; drop responses that arrive for an older query:

```ts
let timer: ReturnType<typeof setTimeout> | undefined;
let latest = 0;

function onSearchInput(text: string) {
  clearTimeout(timer);
  if (text.trim().length < 2) return showDefaultList();
  timer = setTimeout(async () => {
    const mine = ++latest;
    // The `search` handler passes the text to the action's search field (from `schemas --with-output`).
    const res = await cachedFunction(vibe, 'workorders', 'search', { text: text.trim() }, 30_000);
    if (mine === latest) render(res);   // ignore stale responses
  }, 400);
}
```

**Update locally after a write.** After a successful status change, patch that one item in state (optimistic, with rollback on error) and invalidate the cache. Don't reload the whole list after every write. And batch user edits: save on "Save", or debounce autosave, instead of one write per keystroke or drag step.

**Fix accidental double-fetches.** One owner loads shared data and passes it down, rather than each component fetching it. Make effects idempotent (React StrictMode runs them twice in development, which the cache above absorbs). Don't put fetches in render paths.

## 4. Polling — the last resort, and bounded

Prefer, in order: **realtime** (`vibe.subscribe`, when your own function causes the change — `build-websocket`), a **webhook** (the other system pushes — `build-webhooks`), a **job** that refreshes a rollup the UI reads cheaply (`build-jobs`). Poll from the browser only for changes nothing can push, and then:

- Poll **one** cheap call (a function or a filtered "changed since" list), never a fan-out.
- Use an interval of **≥ 30–60 s**, and back off (double it, capped) while nothing changes.
- **Pause while the tab is hidden**, and stop on unmount or navigation.

```ts
function startPolling(check: () => Promise<boolean /* changed? */>, base = 60_000, max = 5 * 60_000) {
  let delay = base;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const tick = async () => {
    if (stopped) return;
    if (document.visibilityState === 'visible') {
      try { delay = (await check()) ? base : Math.min(delay * 2, max); }
      catch { delay = Math.min(delay * 2, max); }
    }
    timer = setTimeout(tick, delay);
  };
  const onVisible = () => { if (document.visibilityState === 'visible') { clearTimeout(timer); delay = base; tick(); } };

  document.addEventListener('visibilitychange', onVisible);
  timer = setTimeout(tick, delay);
  return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
}
```

## 5. When N calls really can't be avoided

Sometimes the only action is per record — e.g. there's no bulk update for a field and the user asked to change 300 records. Handle it deliberately, never as a loop in a screen's handler:

1. **Prove there's no alternative.** Search for a bulk or multi-record variant (`facilio connections search bulk update …`, `… update multiple …`, `… by ids`), check the schemas for array or id-list inputs, and use FOQL if the goal is only a number. Write down what you searched.
2. **Say it to the user, with the cost.** "There's no bulk update for this, so it's 300 separate updates. They'll run in the background over about N minutes." For writes, confirm before starting.
3. **Run it as background work.** A job (`build-jobs`) processes a **small fixed chunk per fire** (e.g. ≤ 20 calls) and stores a cursor — the ids still to do — in the app DB. For a one-off the user is waiting on, start one run with `vibe.executeFunctionAsync` that does one chunk and reports progress over realtime (`build-websocket`); the next chunk is the next run, not a longer loop.
4. **Make each call safe to repeat.** Record each id as done in the same step, so a retry or a second fire never repeats a write. Stop the run on the first permission or validation error instead of failing 300 times.
5. **Never from the browser, never in a screen-load handler, never with `Promise.all` over the full list.** The function sandbox has no timers and runs calls one after another, so "pacing" inside one run doesn't exist — the chunk size is the pacing.

```js
// Job handler: apply one pending update per id, at most CHUNK per fire.
const CHUNK = 20;
const FIELD = '<field to update, from schemas --with-output>';

async function applyNextChunk(db) {
  const pending = db.query(
    "select id, new_value from pending_updates where done = false order by id limit $1", [CHUNK],
  ).rows;
  for (const row of pending) {                          // bounded by CHUNK, not by the total
    await callAction("facilio-cmms", "<update-action>", { id: row.id, [FIELD]: row.new_value });
    db.query("update pending_updates set done = true where id = $1", [row.id]);
  }
  const left = db.query("select count(*)::int as n from pending_updates where done = false").rows[0].n;
  return { processed: pending.length, left };
}
```

Jobs: do **incremental** work (records changed since the last stored cursor), not a full rescan every fire. A rollup over CMMS records (counts by status, spend by vendor) is usually **one FOQL `group by` query** — analytics is what FOQL is for — cheap enough for the dashboard's function to run on open, with a TTL cache in the browser (`build-foql`). When a rollup is expensive or must be kept as history, make it a job: compute them on a schedule, store the summary in the app DB, and the UI reads one small result instead of re-aggregating live data on every open.

## 6. When you do hit the limit — back off, don't hammer

A rate-limited call fails. Retrying immediately in a loop makes it worse for this user and everyone sharing the backend.

- **Retry only transient failures** — a rate-limit or 5xx/network error. Never retry validation or permission errors; fix the payload.
- **Exponential backoff with jitter**, at most ~3 attempts. If the error carries a retry hint, wait at least that long.
- **Writes:** retry only when a duplicate is harmless or you can check first (read back before re-creating). Never blind-retry a create.
- **Tell the user** after the last attempt ("Facilio is busy — try again in a minute") rather than spinning forever.

```ts
// SDK calls throw `VibeError`, which carries the HTTP `status` when there is one; the message match covers network failures.
const isTransient = (err: any) =>
  err?.status === 429 || err?.status >= 500 || /rate.?limit|too many requests|timeout|network/i.test(String(err?.message));

async function withBackoff<T>(fn: () => Promise<T>, attempts = 3, baseMs = 1000): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (err) {
      if (i >= attempts - 1 || !isTransient(err)) throw err;
      const delay = baseMs * 2 ** i + Math.random() * baseMs;   // 1s, 2s, 4s… plus jitter
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}
```

Backoff is a safety net, not a design. If an app hits the limit in normal use, the fix is back up the ladder: fewer, bigger calls.

## Call budget — count before you build

During the design pass, write down the calls per screen and per action, and check them against the limits:

| Moment | Target | Example of a good shape |
|---|---|---|
| App open / first screen | 1–2 `executeFunction` calls | One handler returning reference data + the first page, or the dashboard's tiles |
| Each user action (filter, page, save) | 1 `executeFunction` | One filtered page; one write handler + local patch |
| Idle tab, per minute | ~0–1 | Realtime subscription, or one backed-off poll of a cheap handler |
| Inside one handler | 1–3 connection calls, fixed | One server-side page (+ one id-filtered lookup), or one FOQL query per analytics figure; a write + its read-back |
| Job fire | A small fixed chunk (e.g. ≤ 20 calls) | A few pages of an export, or one chunk of unavoidable per-record writes, with a stored cursor |

If any row scales with **N records**, the design is wrong. Go back to the decision ladder.

## Moving browser calls into functions

Browser `vibe.executeAction` is deprecated. When you change a screen that still uses it, move that screen's calls in the same change:

1. **List the screen's calls.** Every `vibe.executeAction` the screen makes, reads and writes.
2. **One handler per screen read, one per write.** e.g. `workorders.page`, `workorders.close`. The handler takes a few `string`/`number` args, validates them, calls the same actions with `callAction` (same slugs, same payloads), and returns only what the screen renders.
3. **Collapse while you're there.** Several reads on open become one handler; a per-row lookup becomes one id-filtered call; counting in code becomes one FOQL query (`build-foql`).
4. **Swap the browser calls** for `vibe.executeFunction(fn, handler, args)`, keep the `cachedFunction` wrapper for reads, and keep optimistic updates for writes.
5. **Build and prove it.** `facilio vibe function build`, then `function run` with the same args; the result must match what the screen showed before.
6. **Update tests.** Client tests mock `executeFunction` and assert one call per screen/action; function tests stub the connection call and assert the payloads (`build-basics` → `references/testing.md`).

Publish moves the new functions to production with the new frontend, so the live app never calls a handler that isn't there.

## Review checklist

- [ ] No browser `vibe.executeAction`; the browser makes one `executeFunction` per screen or user action, never one per row/card
- [ ] Every handler makes a fixed 1–3 connection calls, whatever the number of records; no `callAction` inside a loop over records or pages
- [ ] Lists are server-side paged: one call per page the user opens, never a loop that assembles the full list
- [ ] CMMS analytics (counts, sums, breakdowns, dashboard tiles) come from one FOQL query each, run in a function, not from paging and counting; FOQL used for nothing else
- [ ] Lookups resolved with one list call (id filter) or from fields the list already returns
- [ ] Bulk write action used where one exists (searched for, schema checked)
- [ ] Lists are server-filtered and paged; page size explicit; no fetch-all-then-slice
- [ ] Exports and syncs run in a job, a few pages per fire, with a stable sort, a cursor and a stop condition
- [ ] Reference data loaded once; working lists cached with a TTL; cache invalidated on writes
- [ ] In-flight duplicates coalesced; search debounced; stale responses ignored
- [ ] No browser polling where realtime/webhook/job fits; any poll is ≥ 30–60 s, backs off, and pauses when hidden
- [ ] Unavoidable per-record work (no list/bulk/id-filter action, searched and written down) runs as a job in small fixed chunks with a cursor, after telling the user
- [ ] Retries only for transient errors, with backoff and jitter; no blind create retries

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| Rate-limit / "too many requests" error after the app has been open a while | Polling too often, or refetching on every render/focus | Cache with TTL, coalesce duplicates, poll ≥ 30–60 s with backoff and pause when hidden; prefer realtime |
| Rate-limit error the moment a list or board opens | One call per record/row/card (N+1), from the browser or inside a handler | One handler per screen running one list action with filters and one id-filtered lookup call |
| New code reviewed with browser `vibe.executeAction` | Deprecated pattern | Move the call into a handler; see *Moving browser calls into functions* |
| Dashboard is slow and its counts stop at a page size | Paging a list action and counting rows client-side | One function per screen running a FOQL `count(id)` / `group by` query per tile (`build-foql`) |
| Function hits the rate limit or times out | `callAction` in a loop over records or pages inside one handler | Server-side page, id-filtered list, bulk action or FOQL; if truly per-record, a job in small fixed chunks with a cursor (section 5) |
| Screen gets slower as data grows | Handler assembles the full list page by page | Return one server-side page; the UI asks for the next page |
| App feels slow and memory grows | Fetching the whole dataset to show one screen | Server-side filters + paging; virtualize long lists; load tab data on open |
| Page/limit/cursor param rejected or ignored | Param name copied from another action or a guess | Read the paging fields from `schemas <slug> --with-output`; verify with `execute` |
| Export or sync never finishes, or repeats rows | Cursor that doesn't advance, or no stable sort between fires | Sort by id; save the cursor every fire; stop on a short page |
| A retried job repeats writes | Done-ids not recorded per call | Mark each id done right after its call; resume from the pending list |
| Same request fires twice on load | Two components fetch the same data, or StrictMode double-run | One owner fetches and passes data down; use the in-flight-coalescing cache |
| UI shows old data after the user saves | Cached list not invalidated after a write | `invalidate(...)` after the write and patch the item locally |
| Duplicate records after a "retry" | Blind retry of a non-idempotent create | Read back before re-creating; retry only transient errors |
| `429` from `executeFunctionAsync` | App is at its concurrent-run cap | Don't start runs in a loop; one run handles the whole batch |
