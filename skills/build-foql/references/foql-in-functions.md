# FOQL in Studio Functions

Run FOQL from a `@facilio/studio-functions` handler, through the FOQL connection action, and call that handler once from the browser with `vibe.executeFunction`. FOQL is for **analytics only** — counts, totals, averages, breakdowns, rankings, period comparisons. Browser `vibe.executeAction` is deprecated, so the query is built and run in a function: the browser sends only validated filter args, and a whole analytics screen is one client→runtime request.

Read `facilio vibe function instructions` and the `build-functions` skill before authoring. This doc only adds the FOQL parts.

## 1. Discover and prove the query (build time)

```bash
facilio connections search "run a FOQL select query on Facilio records"
facilio connections schemas facilio-analytics-dashboards.run-foql-query --with-output
facilio connections execute facilio-analytics-dashboards.run-foql-query \
  --params '{"q":"select status.displayName as state, count(id) as total from workorder group by status.displayName"}' --json
```

Use the connection and action slugs the search returns. Keep the `execute` output — its figures are what the function must reproduce, and its shape is the fixture for your tests.

## 2. The `foql()` helper (inside the function)

This is the plugin's standard `callAction` (`build-functions` → `references/functions-basics.md`) specialised for FOQL: `fetch` on `process.system.CONNECTIONS_URL`. The host attaches the calling user's service token, so send **no** auth headers and never hardcode the host.

```js
// FOQL through the connection the function is allowed to call.
const FOQL_CONNECTION = "facilio-analytics-dashboards";   // from `facilio connections search`
const FOQL_ACTION = "run-foql-query";

async function foql(q) {
  const res = await fetch(
    `${process.system.CONNECTIONS_URL}/api/v1/connections/${FOQL_CONNECTION}/actions/${FOQL_ACTION}/execute`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: { q } }) },
  );
  if (!res.ok) throw new Error(`FOQL call failed: ${res.status}`);
  const json = await res.json();
  // Unwrap the connection envelope down to the FOQL result. Confirm the shape with
  // `facilio vibe function run` once and simplify this line to match.
  const body = json?.data?.response ?? json?.response ?? json;
  // FOQL reports query errors inside a successful call.
  if (body?.success === false) throw new Error(`FOQL ${body.error?.code}: ${body.error?.message}`);
  return body?.data?.rows ?? [];
}
```

## 3. A dashboard handler — one call per screen

```js
// functions/wodashboard.js
import StudioFunctions from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "wodashboard" });

const PRIORITIES = new Set(["High", "Medium", "Low"]);    // from the work order metadata action
const quote = (s) => `'${String(s).replace(/'/g, "''")}'`;

// "2026-10" -> [first moment of the month, first moment of the next month], UTC.
// For an org that isn't on UTC, build the bounds with its offset instead of "Z".
function monthBounds(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(month ?? "");
  if (!m) throw new Error("month must be YYYY-MM");
  const year = Number(m[1]), index = Number(m[2]) - 1;
  if (index < 0 || index > 11) throw new Error("month must be YYYY-MM");
  const iso = (d) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  return [iso(new Date(Date.UTC(year, index, 1))), iso(new Date(Date.UTC(year, index + 1, 1)))];
}

// ... foql() helper from section 2 ...

server.addHandler({
  name: "summary",
  description: "Work order KPIs, a status breakdown and top vendors for one month",
  parameters: {
    month:    { description: "Month as YYYY-MM", type: "string" },
    priority: { description: "Optional priority: High, Medium or Low", type: "string" },
  },
  execute: async (args) => {
    const [from, to] = monthBounds(args?.month);
    const filters = [`createdTime between '${from}' and '${to}'`];
    if (args?.priority) {
      if (!PRIORITIES.has(args.priority)) throw new Error("unknown priority");
      filters.push(`priority = ${quote(args.priority)}`);
    }
    const where = filters.join(" and ");

    // Calls inside a function run one after another; three queries = three round trips.
    const [totals] = await foql(`select count(id) as total, sum(totalCost) as spend from workorder where ${where}`);
    const byState  = await foql(`select status.displayName as state, count(id) as total from workorder where ${where} group by status.displayName`);
    const byVendor = await foql(`select vendor.name as vendor, sum(totalCost) as spend from workorder where ${where} group by vendor.name`);

    return {
      total: totals?.total ?? 0,
      spend: totals?.spend ?? 0,                       // a null aggregate is omitted from the row
      byState: byState.map((r) => ({ state: String(r.state ?? "None").trim(), total: r.total ?? 0 })),
      // FOQL can't order by an aggregate: sort the grouped rows here.
      topVendors: byVendor
        .map((r) => ({ vendor: String(r.vendor ?? "No vendor").trim(), spend: r.spend ?? 0 }))
        .sort((a, b) => b.spend - a.spend)
        .slice(0, 10),
    };
  },
});

server.execute();
```

```bash
facilio vibe function create wodashboard --code ./functions/wodashboard.js --description "Work order dashboard"
facilio vibe function build  wodashboard
facilio vibe function run    wodashboard summary --args '{"month":"2026-10","priority":"High"}'
```

Compare the `run` output with the figures from section 1 before wiring the UI.

**The browser** makes one call for the whole screen:

```ts
const summary = await vibe.executeFunction('wodashboard', 'summary', { month: '2026-10', priority: 'High' });
// { total, spend, byState: [...], topVendors: [...] }
```

Cache it with a TTL (dashboards reopen often) and offer a Refresh button rather than polling. See `build-connections` → `references/api-efficiency.md` for the cache wrapper; key it on the function name and args.

## 4. Replacing fetch-and-count loops

FOQL replaces code that fetches records **only to compute a number**. It does not replace reading records.

| Loop you'd otherwise write | FOQL inside the handler |
| --- | --- |
| One list call per status / site / category, then `.length` | `select status.displayName as state, count(id) as total from workorder where … group by status.displayName` |
| Fetch every record, then `reduce` a total or average | `select sum(totalCost) as spend, avg(totalCost) as avgCost from workorder where …` |
| Page every record to find the busiest site or biggest vendor | `select vendor.name as vendor, sum(totalCost) as spend from workorder group by vendor.name`, then sort in the handler |
| Page every record in a job to store a daily rollup | one `group by` query per job fire |
| Count records whose parent matches a condition | `select count(id) as n from workorderItem where (workorder in ( select id from workorder where priority = 'High' ))` |

**Keep the records on the CMMS actions.** A table, board or search result next to the charts is a separate handler (`page`) that calls the module's list action with paging params (`build-connections` → `references/api-efficiency.md`). A detail panel calls the get action. Related names on rows come from fields the list action returns, or one id-filtered lookup. Don't select rows with FOQL to show them.

When a breakdown must add up to the total, group on the bare lookup (`group by vendor`, which keeps the empty-vendor bucket and returns ids), then label the ids from the reference data the app already loads.

## 5. Periods and trends

There are no date-bucketing functions. For "this month vs last month", run one query per period inside the handler (two calls). For long daily or weekly trends, don't run dozens of queries per open: use a Facilio report, or a scheduled job (`build-jobs`) that runs the period's FOQL once and stores a snapshot row in the app DB (`build-db`) that the screen reads.

## 6. Building `q` safely

- Handler params are only `string` or `number`. Validate every one: picklist values against a fixed set taken from metadata, numbers with `Number.parseInt` and clamps, dates with a strict pattern.
- Escape `'` in string values as `''`. Field names, module names and operators come from your code, never from `args`.
- Never accept a whole `q` from the browser, even "for flexibility". That turns the function into a read-anything endpoint running as the user or the agent user.
- Put scoping conditions (site, tenant, requester) in `where`.

## 7. Testing

Unit-test the handler with the connection call stubbed (the `@facilio/studio-functions` stand-in is in `build-basics` → `references/testing.md`). Assert the queries you send and the shape you return. Base fake rows on the real `execute` output from section 1.

```js
// functions/wodashboard.test.js
// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { handlers } from '@facilio/studio-functions';

process.system = { CONNECTIONS_URL: 'https://connections.test' };
const sent = [];
let replies = [];
globalThis.fetch = vi.fn(async (url, init) => {
  sent.push({ url, q: JSON.parse(init.body).input.q });
  return { ok: true, status: 200, json: async () => replies.shift() };
});
const ok = (rows) => ({ data: { rows, info: { count: rows.length } }, success: true });

await import('./wodashboard.js');
const run = (args) => handlers.get('summary').execute(args);

describe('wodashboard.summary', () => {
  beforeEach(() => { sent.length = 0; replies = []; });

  it('returns KPIs, trimmed states and vendors sorted by spend', async () => {
    replies = [
      ok([{ total: 3, spend: 900 }]),
      ok([{ state: 'Assigned ', total: 2 }, { total: 1 }]),
      ok([{ vendor: 'A', spend: 100 }, { vendor: 'B', spend: 800 }, { vendor: 'C' }]),
    ];
    const out = await run({ month: '2026-10' });
    expect(out.total).toBe(3);
    expect(out.byState).toEqual([{ state: 'Assigned', total: 2 }, { state: 'None', total: 1 }]);
    expect(out.topVendors.map((v) => v.vendor)).toEqual(['B', 'A', 'C']);
    expect(sent[0].url).toBe('https://connections.test/api/v1/connections/facilio-analytics-dashboards/actions/run-foql-query/execute');
    expect(sent[0].q).toContain("createdTime between '2026-10-01T00:00:00Z' and '2026-11-01T00:00:00Z'");
  });

  it('rejects bad args before calling FOQL', async () => {
    await expect(run({ month: '10/2026' })).rejects.toThrow('month must be YYYY-MM');
    await expect(run({ month: '2026-10', priority: "x' or 1=1" })).rejects.toThrow('unknown priority');
    expect(sent).toHaveLength(0);
  });

  it('surfaces a FOQL error', async () => {
    replies = [{ success: false, error: { code: 'INVALID_QUERY', message: 'bad field' } }];
    await expect(run({ month: '2026-10' })).rejects.toThrow('FOQL INVALID_QUERY: bad field');
  });
});
```

Then the live check: `facilio vibe function run wodashboard summary --args '{"month":"2026-10"}'`, and compare with section 1.

## 8. Moving existing analytics into a function

For an app that already computes figures in the browser (a list call per bucket, or `vibe.executeAction` reads followed by counting in code):

1. List the screen's figures: each count, total, breakdown and ranking it shows.
2. Write one handler for the screen that runs one FOQL query per figure and returns them together.
3. Replace the browser calls with one `vibe.executeFunction` for the screen; keep the cache wrapper.
4. Leave the screen's record lists and detail views on their list/get actions, moved into handlers the same way (`build-connections` → `references/api-efficiency.md` → *Moving browser calls into functions*).
5. Update the client tests to mock `executeFunction`, and add the handler tests from section 7.

## Review checklist

- [ ] Every count, total, breakdown and ranking comes from FOQL, not from listing records and counting
- [ ] FOQL is used for analytics only; lists, tables, details and related names use the CMMS actions
- [ ] FOQL runs inside a function; the browser makes one `vibe.executeFunction` per screen
- [ ] `q` is built only from validated args; no field names, modules or queries from the browser
- [ ] `success === false` handled; missing aggregates default to 0; null buckets labelled; labels trimmed
- [ ] Ranking by a total is sorted in the handler; no `limit` on those grouped queries
- [ ] Dates are quoted ISO-8601 with zone from real date maths; end bound = next period start
- [ ] A handful of FOQL calls per handler; heavy or historical rollups moved to a job snapshot
- [ ] Handler tests stub `fetch`, assert the queries, and cover bad args; `function run` matches `execute`

## Common Errors

| Error | Cause | Fix |
| --- | --- | --- |
| `FOQL call failed: 401` | An `Authorization` header set by hand, or a hardcoded connections host | Use `process.system.CONNECTIONS_URL` and no auth headers |
| `FOQL call failed: 404` | Wrong connection or action slug | Use the slugs `facilio connections search` returns |
| Connection not active / not authorized | The FOQL connection isn't linked for this org | `facilio connections link <conn> --wait` |
| Handler returns empty rows but `execute` returns data | Envelope unwrapped at the wrong level | Log `json` once from `function run` and fix the unwrap line |
| `FOQL INVALID_QUERY: …` | Field/module name, operator or group-by problem | Check names in metadata and the validate list in `foql-basics.md` |
| `FOQL VALIDATION_ERROR: Invalid value …` | A picklist value that doesn't exist in this org | Validate against values from metadata |
| Function works on preview, empty on the live app | The live copy isn't published, or the agent user lacks CMMS read access | Publish the app; grant the agent user's role read access |
| Handler slow or times out | Too many sequential FOQL calls in one handler | Fewer, broader queries; split screens; job snapshot for heavy rollups |
| Dashboard totals don't add up | Grouping through a lookup drops records with an empty lookup | Group on the bare lookup and map ids, or add an `is null` count |
| "Top 10" isn't the top 10 | Aggregate ordering ignored, or `limit` on a grouped query | Fetch all groups and sort in the handler |
