# Server load basics

What a Vibe app costs Facilio's shared servers and database, how to work it out, and the patterns that make it grow. Use it in the design pass and before every deploy.

## 1. Write the cost line for each flow

For every main flow — app open, month or filter change, page or tab click, each write batch, each job fire — write one line:

`<flow>: <Facilio calls> calls (<repeats of the same API for the same data>); <queries> queries reading <records> records (<what>); about <seconds> s → today / after 12 months`

Take the counts from the requirements (rows per month, rows per batch, time per row). Multiply by how often the flow runs (users × times a day, job fires a day) for a daily total. Say which numbers are estimates.

Worked example, a table of a month's 452 schedule rows, 50 per page:

| Version | One page click | Paging through 10 pages |
|---|---|---|
| Totals and rows reloaded together, each row's invoice and site fetched one at a time | 1 month read + 1 totals read + ~50 invoice + ~25 site lookups ≈ 77 queries | ≈ 770 queries, about 11,000 records |
| Totals only on month change, invoices and sites fetched once by id list | 1 page read + 1 invoice read + 1 site read = 3 queries | ≈ 30 queries, about 1,100 records |

Put the busiest flow's line in `knowledge/technical/` so reviewers see it.

## 2. Patterns that load the server

| Pattern | What it looks like | Do this instead |
|---|---|---|
| N+1 reads | A loop over records with a `callAction`, `db.query`, `fetch` or `fetchFirst` inside it, one per record | Collect the ids, fetch each module once by id list, map by id (section 3) |
| The same API called again | A second call for data the code already holds; a create followed by a read-back; two components loading the same list | Reuse what you have; return the new id from the create; one call per piece of data per action |
| Totals reloaded on every click | One effect that loads the summary and the rows together, on page and tab changes too | Summary depends on month and filter only; rows on page and tab |
| Reading rows to count them | A `pageSize` of 1,000+ used only for `.length`; a "how many are left" read after every batch | A count query, or work it out from the batch just done (`total − processed`) |
| The same full set read twice | Two handlers that each read the whole month on the same change | One call returns both, or cache per month in memory |
| A whole-set lookup inside a batch loop | Every batch re-reads "all invoices this month" or "all existing ids" | Look up only the batch's keys (ids, PO numbers); skip it when nothing needs it |
| Searches no index can serve | `contains`, `getContainsCriteria`, `LIKE '%…%'`, `lower(col) =`, a filter on a text or JSON column | Filter by id, number or lookup, and bound it by date. Custom fields are usually not indexed either: bound those queries by a date or a lookup too |
| Cost that grows with history | A filter with no page, batch or date bound, so each month's run reads every earlier month too | Bound every query by the page, the batch or a date |
| Calls that run too long | Items per call × time per item over about 30 s | Smaller batches or a time box per call; long work in a job with a cursor |
| Large responses and memory | Whole lists returned, every field fetched, all records kept in browser state or an unbounded cache | `fieldNames` / selected columns; return only what the screen shows; cap caches |
| Many starts at the same moment | Cron at `:00`, `:15`, `:30` or `:45`; timers started on page load in many tabs | Offset the minute (`7-59/15 …`); add jitter to timers |
| Data that grows with no clean-up | App DB tables, logs or records the app keeps adding to and reads in full | A retention or clean-up plan; read only rows after a cursor |
| Job runs that fall behind | A fire that cannot finish before the next one, so work piles up | Bounded work per fire, resume from a cursor, safe to run twice |
| Screens left open for days | Wall or TV screens whose timers, caches or arrays only grow | Drop old data, stop timers when hidden, reload on a schedule |
| Heavy static files | Full TTF/OTF fonts, unresized images, a bundle over ~500 KB gzipped | Latin-subset WOFF2 or system fonts, resized images, lazy-loaded routes |
| App database scans | `select` with no `limit` or cursor filter; the app DB has no indexes (`build-db`) | Page every query; keep tables small; read rows after a cursor |

## 3. N+1 → one read per module

**Facilio script** (a function in a script namespace, run through a connection). A page of work orders with their site names: two reads in all, however many rows.

```
List workOrdersWithSites(Number fromMs, Number toMs) {
    fm = {};
    fm.put("criteria", [sysCreatedTime >= fromMs && sysCreatedTime < toMs]);
    fm.put("fieldNames", ["id", "subject", "siteId"]);
    fm.put("limit", 50);
    rows = Module("workorder").fetch(fm);
    out = [];
    if (rows == null) {
        return out;
    }
    siteIds = [];
    for each i, r in rows {
        if (r.siteId != null && r.siteId > 0) {
            siteIds.add(r.siteId);
        }
    }
    names = {};
    if (siteIds.size() > 0) {
        sfm = {};
        sfm.put("criteria", [id == siteIds]);
        sfm.put("fieldNames", ["id", "name"]);
        sfm.put("limit", 500);
        sites = Module("site").fetch(sfm);
        if (sites != null) {
            for each j, s in sites {
                names.put("s" + s.id, s.name);
            }
        }
    }
    for each i, r in rows {
        o = {};
        o.id = r.id;
        o.subject = r.subject;
        o.siteName = names.get("s" + r.siteId);
        out.add(o);
    }
    return out;
}
```

**App database** (inside a function handler). Query parameters are numbers or strings, so build one placeholder per id and bind the ids; never put the values into the SQL text.

```js
import { StudioDatabase } from "@facilio/studio-functions";

export function namesByIds(ids) {
  const clean = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
  if (clean.length === 0) return new Map();
  const db = new StudioDatabase({
    userName: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    schema: process.env.SCHEMA,
  });
  const placeholders = clean.map((_, i) => `$${i + 1}`).join(", ");
  const { rows } = db.query(`select id, name from site_names where id in (${placeholders})`, clean);
  return new Map(rows.map((r) => [Number(r.id), r.name]));
}
```

**Connections.** Use the list action's id filter for the whole page in one `callAction`; find its exact filter shape with `facilio connections schemas <slug> --with-output`.

## 4. Size each call by time

```js
// A call from the screen must finish well inside the request budget (about 30 s).
const APP_CALL_BUDGET_MS = 25_000;

export async function processBatch(rows, processOne) {
  const deadline = Date.now() + APP_CALL_BUDGET_MS;
  let lastId = 0;
  for (const row of rows) {
    if (Date.now() > deadline) return { lastId, timedOut: true };
    await processOne(row);
    lastId = row.id;
  }
  return { lastId, timedOut: false };
}
```

The screen calls again with `afterId: lastId` while `timedOut` is true. A job can use a longer budget, up to its 15-minute timeout.

## 5. Before every deploy

- [ ] Every main flow has a cost line, for today and after 12 months, and the busiest one is in `knowledge/technical/`.
- [ ] No N+1: related data comes from one id-list read per module, in the browser, functions and scripts.
- [ ] No API is called twice for the same data in one user action or batch.
- [ ] Totals and counts load only when what they depend on changes; counts are counts, not fetched rows.
- [ ] Every query is bounded by a page, a batch or a date; no `contains` / `LIKE '%…%'` on a growing module.
- [ ] Each call finishes in about 30 s; batch sizes come from items × time per item.
- [ ] Responses return only what the screen shows; caches and screen state are capped.
- [ ] Jobs and timers do not start on `:00` / `:30`; job work per fire is bounded and resumes from a cursor.
- [ ] What the app keeps adding has a clean-up plan.
- [ ] Every Facilio script the app runs is in the project and pushed with the deploy.

## Common Errors

| Error | Cause | Fix |
|---|---|---|
| The screen says "Stopped" or shows a gateway timeout, but the records were created | One call ran longer than the request budget (for example 15 rows × 4 s = 60 s); the server finished after the browser gave up | Time-box browser calls at about 25 s and continue with a cursor (section 4) |
| HTTP 429, "maximum number of allowed requests" | Many calls to the same API in a minute, often an N+1 loop or a re-read on every click | Remove the repeats (section 2); retry only after `X-Retry-After` with jitter (`build-connections` → `api-efficiency.md`) |
| `db.query` statement timeout or `truncated: true` | A query reads a whole app DB table | Page with `limit` and a cursor; keep tables small (`build-db`) |
| A job fire is cancelled at 15 minutes and the next one redoes the same rows | Unbounded work per fire with no cursor | Bound each fire and store a cursor (`build-jobs`) |
| The build review blocks publishing: "Server Load & Scalability below 75" | Several patterns from section 2 add up, or one Required Change (N+1, unbounded growth, repeat API call) | Fix the items the review names, starting with the Required Change; update the cost line in the knowledge |
