# Testing a Vibe app — tests pass, then deploy

Every Vibe app ships with tests for **both the client (UI) and its server functions**, and **no deploy happens until they pass**. You write the tests, you run them, you fix what fails. The user never runs a test or reads a log; they hear the outcome in one line.

## The gate

The shape of every deploy:

```bash
npm test && npm run build && facilio vibe deploy -m "what changed"
```

`npm test` runs the client tests **and** the function tests (both live in the same Vitest project). The `&&` chain is the gate: a failing test stops the build, and a failing build stops the deploy. Nothing reaches the preview URL unless everything passes.

Today this gate is run by you, the agent. The CLI does not enforce it yet, so never bypass it.

Rules:

- **Red means no deploy.** Fix the code and run the gate again. Never hand over a preview link from a run where tests failed or were skipped.
- **Never game the gate.** Don't `.skip`/`.only`/delete a failing test, loosen an assertion until it passes, add `--passWithNoTests`, or deploy with `facilio vibe deploy` alone to get around it. With no test files, `vitest run` fails, which is intended: an app with no tests isn't ready.
- **A test can be wrong.** If the behavior changed on purpose (the user asked for it), update the test to the new behavior and say so in your summary.
- **Stuck after a few honest attempts?** Don't deploy. Tell the user in plain words what isn't working yet and what you're trying.
- **Live checks for server pieces.** When a function or connection write changed, also smoke-run the built function and `--dry-run` the write (see *Live checks*). Run them before the gate.

Report like this, not with test output: *"Ran 14 checks on the app — all passed. Deploying your preview now."* or *"One check failed: closing a work order didn't update the list. Fixing that before I deploy."*

## Set up at scaffold time

Add the test tooling when you create the app, so `npm test` exists from the first deploy. For the default Vite + React app:

```bash
npm install -D vitest jsdom @testing-library/react @testing-library/dom @testing-library/jest-dom @testing-library/user-event
```

Install `@testing-library/dom` explicitly; it's a peer dependency of `@testing-library/react`, and some package managers don't add peers on their own. Test tooling needs Node ≥ 20, the same floor as the CLI (`setup.md` §0). On older Node, npm silently resolves older majors.

`package.json` scripts:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest run"
  }
}
```

`vite.config.ts` (one file serves the build, the client tests, and the function tests):

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    // @facilio/studio-functions only exists where functions are built, so tests use a stand-in.
    alias: {
      '@facilio/studio-functions': fileURLToPath(new URL('./test/studio-functions-stub.js', import.meta.url)),
    },
  },
});
```

`vite build` only bundles what `index.html` imports, so `functions/` and the stand-in never reach the published app.

`src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => cleanup());
```

## Mock one boundary: the SDK

Create the SDK client in **one** module and import it everywhere. Tests replace that module; every component and data function above it runs for real. This is the same init-once rule `build-frontend` applies, and the same "mock the SDK boundary, not the unit under review" rule from its testing reference.

`src/lib/vibe.ts`:

```ts
// The ONE place the app creates the SDK client. Components import `vibe` from here,
// so tests replace this single module instead of mocking the network.
import { createVibe } from '@facilio/vibe-sdk';

export const vibe = createVibe();
```

The browser never calls a connection action: Facilio data comes from the app's functions (browser `vibe.executeAction` is deprecated). Keep the function calls in a small data module, so function and handler names live in one place. This example calls the `cmms` function from `build-functions` → `references/functions-basics.md` (`listOpen`, `close`); that function's handlers own the action slugs and payloads.

`src/lib/api.ts`:

```ts
// Function and handler names match the app's functions/ folder.
import { vibe } from './vibe';

export type WorkOrder = { id: number; subject: string; status: string };

export async function listOpenWorkOrders(page: number, search: string) {
  return vibe.executeFunction<WorkOrder[]>('cmms', 'listOpen', { page, search });
}

export async function closeWorkOrder(id: number) {
  await vibe.executeFunction('cmms', 'close', { id });
}
```

### Fixtures come from real responses

Never hand-invent a response shape. Client fixtures are what a **read handler** really returns; function-test fixtures are what the **action** really returns. Capture both from runs you already did, strip personal data (names, emails, phone numbers), and save them under `src/test/fixtures/`:

```bash
facilio vibe function run cmms listOpen --args '{"page":1,"search":""}' > /tmp/handler.json      # client fixture
facilio connections execute facilio-cmms.<list-action> --params '{"<page-size field>":5}' --json > /tmp/action.json   # function-test fixture
# keep each exact shape, replace personal data with dummies
```

Never run a **write** handler or action just to get a fixture. Use `--dry-run` for writes and assert the payload you send instead (see the tests below).

## What every app tests (minimum set)

| Area | What the test proves |
|---|---|
| Render states | Loading, data, empty, and error each render something sensible |
| Main user flows | Each create/update/close calls the right handler with the right args, and the UI reflects the result; the handler's test asserts the **exact action payload** the discovered schema expects |
| Call count (API efficiency) | A list of N rows makes **one** `executeFunction` call, not N; search makes one call after typing stops; a save doesn't reload the whole list; no browser `executeAction` anywhere. See `build-connections` → `references/api-efficiency.md` |
| Failure paths | A function error shows a message, rolls back optimistic changes, and never calls `vibe.login()` |
| Identity | A public app renders with `getCurrentUser()` → `null` and doesn't redirect; a signed-in view reads `me.user.*` / `me.org.*` |
| Routing | Each page renders when opened directly by its URL (deep link) |
| Pure logic | Mappers, rollups, validators, and date/SLA maths, as plain unit tests |
| Functions | Every handler the app calls is registered; returns the shape the UI reads; rejects bad args with a clear error before any connection call; sends the exact action payload; declares only `number`/`string` params; reads infrastructure from `process.env`/`process.system`, never from args; binds SQL parameters; respects its batch caps |

Add a test for every bug you fix, reproducing it first.

## Worked example — component + tests

A work-order list that loads one page, searches with a debounce, and closes a work order optimistically. `src/WorkOrderList.tsx`:

```tsx
import { useEffect, useRef, useState } from 'react';
import { closeWorkOrder, listOpenWorkOrders, type WorkOrder } from './lib/api';

export default function WorkOrderList() {
  const [rows, setRows] = useState<WorkOrder[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const latest = useRef(0);

  useEffect(() => {
    const mine = ++latest.current;
    const timer = setTimeout(() => {
      listOpenWorkOrders(1, search.trim().length >= 2 ? search.trim() : '')
        .then((data) => { if (mine === latest.current) { setRows(data); setError(''); } })
        .catch((err) => { if (mine === latest.current) setError(err.message); });
    }, search ? 400 : 0);                       // debounce typing; load immediately on open
    return () => clearTimeout(timer);
  }, [search]);

  async function onClose(id: number) {
    const before = rows;
    setRows((r) => r?.filter((wo) => wo.id !== id) ?? r);   // optimistic: no list reload
    try { await closeWorkOrder(id); }
    catch (err: any) { setRows(before); setError(err.message); }
  }

  return (
    <main>
      <input aria-label="Search work orders" value={search} onChange={(e) => setSearch(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <p>Loading…</p>}
      {rows?.length === 0 && <p>No open work orders</p>}
      <ul>
        {rows?.map((wo) => (
          <li key={wo.id}>
            {wo.subject} <button onClick={() => onClose(wo.id)}>Close {wo.subject}</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
```

`src/WorkOrderList.test.tsx` (the fixture holds the 50 open work orders `cmms.listOpen` returned, captured as above):

```tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fixture from './test/fixtures/cmms-listOpen.json';
import WorkOrderList from './WorkOrderList';

// Replace the SDK boundary only. Everything else (components, api.ts) runs for real.
vi.mock('./lib/vibe', () => ({
  vibe: { executeFunction: vi.fn(), getCurrentUser: vi.fn(), login: vi.fn() },
}));
import { vibe } from './lib/vibe';
const executeFunction = vi.mocked(vibe.executeFunction);

beforeEach(() => {
  executeFunction.mockReset();
  executeFunction.mockResolvedValue(fixture);
});

describe('WorkOrderList', () => {
  it('shows loading, then 50 rows from ONE list call', async () => {
    render(<WorkOrderList />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(await screen.findAllByRole('listitem')).toHaveLength(50);
    expect(executeFunction).toHaveBeenCalledTimes(1);          // not one call per row
    expect(executeFunction).toHaveBeenCalledWith('cmms', 'listOpen', { page: 1, search: '' });
  });

  it('shows the empty state', async () => {
    executeFunction.mockResolvedValue([]);
    render(<WorkOrderList />);
    expect(await screen.findByText('No open work orders')).toBeInTheDocument();
  });

  it('shows the error and does not redirect to login', async () => {
    executeFunction.mockRejectedValue(new Error('Facilio is busy'));
    render(<WorkOrderList />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Facilio is busy');
    expect(vibe.login).not.toHaveBeenCalled();
  });

  describe('search', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
    afterEach(() => vi.useRealTimers());

    it('makes ONE call after the user stops typing', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<WorkOrderList />);
      await screen.findAllByRole('listitem');
      executeFunction.mockClear();

      await user.type(screen.getByLabelText('Search work orders'), 'pump');
      await act(() => vi.advanceTimersByTimeAsync(400));

      expect(executeFunction).toHaveBeenCalledTimes(1);        // not one per keystroke
      expect(executeFunction).toHaveBeenCalledWith('cmms', 'listOpen', { page: 1, search: 'pump' });
    });
  });

  it('closes a work order with one update call and no list reload', async () => {
    const user = userEvent.setup();
    render(<WorkOrderList />);
    await screen.findAllByRole('listitem');
    executeFunction.mockClear();
    executeFunction.mockResolvedValue({ id: 1, status: 'closed' });

    await user.click(screen.getByRole('button', { name: 'Close WO-1' }));

    expect(screen.queryByText('WO-1')).not.toBeInTheDocument();
    expect(executeFunction).toHaveBeenCalledTimes(1);
    expect(executeFunction).toHaveBeenCalledWith('cmms', 'close', { id: 1 });
  });

  it('puts the row back if the update fails', async () => {
    const user = userEvent.setup();
    render(<WorkOrderList />);
    await screen.findAllByRole('listitem');
    executeFunction.mockRejectedValueOnce(new Error('Permission denied'));

    await user.click(screen.getByRole('button', { name: 'Close WO-1' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Permission denied'));
    expect(screen.getByRole('button', { name: 'Close WO-1' })).toBeInTheDocument();
  });
});
```

These tests catch real regressions. Remove the debounce, and the search test fails with *"expected 1 call, got 4"*. Fetch per row, and the first test fails.

For identity, mock `getCurrentUser` the same way: `vi.mocked(vibe.getCurrentUser).mockResolvedValue(null)` for a public visitor, or `{ user: { uid: 1, email: 'a@b.c', name: 'Ana' }, org: { orgId: 1 } }` for a signed-in one. Assert the right UI renders and `vibe.login` is never called. For routing, render the router at a given URL (e.g. `MemoryRouter initialEntries={['/sites/7']}`, or set `window.location.hash` for hash routing) and assert the page.

## Function tests

Functions run as WASM on the server, but their handler logic is plain JavaScript you can test locally. `@facilio/studio-functions` only exists where functions are built (it's not on public npm), so the config above aliases it to a small stand-in. The stand-in records every handler a function file registers, fakes `StudioDatabase`, and fills `process.env` the way a real run does; the test calls the handler directly.

`test/studio-functions-stub.js`:

```js
// Test stand-in for @facilio/studio-functions. Records every handler a function file
// registers, so tests can call `handlers.get(name).execute(args)` directly.
// Mirror any other export your function imports (see `facilio vibe function instructions`).
export const handlers = new Map();

// What a real Vibe run injects (after `facilio vibe db create`).
export const env = { SCHEMA: 'vibe_test', DB_USER: 'test_user', DB_PASSWORD: 'test_password' };
Object.assign(process.env, env);

// Fake database: every query goes to `db.respond(sql, params)` and is recorded.
export const db = {
  opened: [],                                // constructor options of each StudioDatabase
  queries: [],                               // { sql, params } of each query
  respond: () => ({ rows: [] }),             // replace per test; base rows on real `function run` output
  reset() { this.opened = []; this.queries = []; this.respond = () => ({ rows: [] }); },
};

export class StudioDatabase {
  constructor(options = {}) {
    // The real constructor throws on these too.
    if (!options.userName) throw new Error('new StudioDatabase({ userName }): userName must be a non-empty string');
    if (!options.password) throw new Error('new StudioDatabase({ password }): password must be a non-empty string');
    db.opened.push(options);
  }
  query(sql, params = []) {                  // synchronous, like the real one
    db.queries.push({ sql, params });
    const { rows = [], truncated = false } = db.respond(sql, params) ?? {};
    return { rows, rowCount: rows.length, fields: Object.keys(rows[0] ?? {}), truncated };
  }
}

export class VibeEvents {
  constructor() { this.published = []; }
  async publish(topic, payload) { this.published.push({ topic, payload }); return { ok: true, topic, receivers: 0 }; }
}

export default class StudioFunctions {
  constructor(config) {
    this.config = config;
  }
  addHandler(handler) {
    handlers.set(handler.name, handler);
  }
  execute() {}
}
```

Keep the stand-in in step with the real module. If a function imports anything else from `@facilio/studio-functions` (per `facilio vibe function instructions`), add that export here. Base fake rows on real `facilio vibe function run` output, never on a guessed shape.

An example function, `functions/workorders.js` (the same file you pass to `facilio vibe function create --code`). Note the parameter types: only `"number"` and `"string"` exist, so the list arrives as a JSON string:

```js
import StudioFunctions, { StudioDatabase } from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "workorders" });

const DAY = 24 * 60 * 60 * 1000;

function db() {
  return new StudioDatabase({
    userName: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    schema: process.env.SCHEMA,
  });
}

server.addHandler({
  name: "slaStatus",
  description: "Classify work orders as overdue, due soon, or on track",
  parameters: {
    items: { description: "JSON array of { id, dueAt } with ISO dates", type: "string" },
    now: { description: "ISO timestamp; defaults to the current time", type: "string" },
  },
  execute: async (args) => {
    let items;
    try { items = JSON.parse(args?.items ?? ""); } catch { throw new Error("items must be a JSON array"); }
    if (!Array.isArray(items)) throw new Error("items must be a JSON array");
    if (items.length > 500) throw new Error("at most 500 items per call");
    const now = args.now ? Date.parse(args.now) : Date.now();
    const result = { overdue: [], dueSoon: [], onTrack: [] };
    for (const { id, dueAt } of items) {
      const due = Date.parse(dueAt);
      if (Number.isNaN(due)) throw new Error(`work order ${id}: dueAt is not a date`);
      if (due < now) result.overdue.push(id);
      else if (due - now <= DAY) result.dueSoon.push(id);
      else result.onTrack.push(id);
    }
    return result;
  },
});

server.addHandler({
  name: "openByStatus",
  description: "Open work orders with a given status",
  parameters: {
    status: { description: "Status to match", type: "string" },
    limit: { description: "Max rows (1-200)", type: "number" },
  },
  execute: async (args) => {
    if (!args?.status) throw new Error("status is required");
    const limit = Math.min(Math.max(Number(args.limit) || 50, 1), 200);
    const { rows, truncated } = db().query(
      "select id, title, status from workorders where status = $1 order by id limit $2",
      [args.status, limit],
    );
    return { rows, truncated };
  },
});

server.execute();
```

`functions/workorders.test.js`:

```js
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { handlers, db, env } from '@facilio/studio-functions';
import './workorders.js';                       // registers its handlers on the stand-in

const run = (name, args) => handlers.get(name).execute(args);
const NOW = '2026-01-10T12:00:00Z';

describe('workorders function', () => {
  beforeEach(() => db.reset());

  it('registers the handlers the app calls', () => {
    expect([...handlers.keys()]).toEqual(['slaStatus', 'openByStatus']);
  });

  it('declares only number and string parameters', () => {
    for (const h of handlers.values()) {
      for (const p of Object.values(h.parameters)) expect(['number', 'string']).toContain(p.type);
    }
  });

  it('classifies overdue, due-soon and on-track work orders', async () => {
    const items = JSON.stringify([
      { id: 1, dueAt: '2026-01-09T12:00:00Z' },   // a day late
      { id: 2, dueAt: '2026-01-11T06:00:00Z' },   // within 24 h
      { id: 3, dueAt: '2026-01-20T00:00:00Z' },   // later
    ]);
    expect(await run('slaStatus', { now: NOW, items })).toEqual({ overdue: [1], dueSoon: [2], onTrack: [3] });
  });

  it('rejects bad input with a clear error', async () => {
    await expect(run('slaStatus', {})).rejects.toThrow('items must be a JSON array');
    await expect(run('slaStatus', { items: '[{"id":9,"dueAt":"soon"}]' })).rejects.toThrow('work order 9: dueAt is not a date');
    await expect(run('openByStatus', {})).rejects.toThrow('status is required');
  });

  it('caps the batch size', async () => {
    const items = JSON.stringify(Array.from({ length: 501 }, (_, i) => ({ id: i, dueAt: NOW })));
    await expect(run('slaStatus', { items })).rejects.toThrow('at most 500 items per call');
  });

  it('opens the database from process.env, never from args', async () => {
    await run('openByStatus', { status: 'open', schema: 'someone_elses_schema', userName: 'x' });
    expect(db.opened).toEqual([{ userName: env.DB_USER, password: env.DB_PASSWORD, schema: env.SCHEMA }]);
  });

  it('binds caller values as parameters and caps the limit', async () => {
    db.respond = () => ({ rows: [{ id: 1, title: 'Leak', status: 'open' }] });
    const res = await run('openByStatus', { status: "open'; drop table workorders; --", limit: 10000 });
    expect(res.rows).toHaveLength(1);
    expect(db.queries[0].sql).not.toContain('drop table');
    expect(db.queries[0].params).toEqual(["open'; drop table workorders; --", 200]);
  });
});
```

The `// @vitest-environment node` line runs function tests outside the browser environment, as on the server. These tests catch real mistakes: read `args.schema` instead of `process.env.SCHEMA` and *"opens the database from process.env, never from args"* fails; concatenate `status` into the SQL and the parameter test fails; declare `type: "array"` and the parameter-type test fails before the platform build would.

### Handlers that call connections

Every Facilio read and write runs in a handler, so the handler test is where action payloads are checked. Stub `fetch` (the handler's `callAction` goes through it) and point `process.system.CONNECTIONS_URL` at a fake host. This tests the `cmms` function from `build-functions` → `references/functions-basics.md`; base the stubbed replies on the action fixture you captured.

`functions/cmms.test.js`:

```js
// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { handlers } from '@facilio/studio-functions';

process.system = { CONNECTIONS_URL: 'https://connections.test' };
const sent = [];
let reply = {};
globalThis.fetch = vi.fn(async (url, init) => {
  sent.push({ url, input: JSON.parse(init.body).input, headers: init.headers });
  return { ok: true, status: 200, json: async () => reply, text: async () => '' };
});

await import('./cmms.js');
const run = (name, args) => handlers.get(name).execute(args);

describe('cmms function', () => {
  beforeEach(() => { sent.length = 0; reply = {}; });

  it('lists one page with ONE action call and returns only what the UI renders', async () => {
    reply = { response: { data: [{ id: 1, subject: 'WO-1', status: 'open', description: 'long text' }] } };
    expect(await run('listOpen', { page: 2, search: 'pump' })).toEqual([{ id: 1, subject: 'WO-1', status: 'open' }]);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('https://connections.test/api/v1/connections/facilio-cmms/actions/list-work-orders/execute');
    expect(sent[0].input).toEqual({ status: 'open', page: 2, perPage: 50, search: 'pump' });
    expect(sent[0].headers).not.toHaveProperty('Authorization');   // the host attaches the token
  });

  it('sends the exact update payload', async () => {
    expect(await run('close', { id: 7 })).toEqual({ id: 7, status: 'closed' });
    expect(sent[0].input).toEqual({ id: 7, status: 'closed' });
  });

  it('rejects bad args before calling the connection', async () => {
    await expect(run('close', {})).rejects.toThrow('id is required');
    expect(sent).toHaveLength(0);
  });
});
```

## Live checks — the real function and real writes

Local tests use stand-ins, so they don't prove the deployed function or the connection schema still match. Whenever a function or connection write changed, also run these before the gate:

**Functions** (`build-functions`): build, then run each changed handler with the same args as its local test and check the result matches:

```bash
facilio vibe function build workorders
facilio vibe function run workorders slaStatus --args '{"now":"2026-01-10T12:00:00Z","items":"[{\"id\":1,\"dueAt\":\"2026-01-09T12:00:00Z\"}]"}'
# expect { "overdue": [1], ... }, the same shape the local test asserts
```

Use read-only args. For a handler that writes, run it against a test record or confirm with the user first, since it acts on real data. A job's or webhook's handler is a function handler, so test it the same way: for webhooks, take a real payload from `facilio vibe webhooks logs <name> --last --json` and pass it as `--args`.

**Connection writes** (`build-connections`): dry-run every write slug the app's handlers send, with the payload the handler test asserts. This catches schema drift since discovery:

```bash
facilio connections execute facilio-cmms.<update-action> --params '<payload from the test>' --dry-run
```

**Build output:** after `npm run build`, the publish dir must contain `index.html` at its root.

## Existing apps without tests

Don't refuse to change them, and don't stop to backfill the whole app. Before the first deploy you make, add the setup above, tests for what you changed (client and any function you touched), and the render-states smoke test for the screen you touched. Grow coverage with each change.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `No test files found, exiting with code 1` | Tests were never written | Write them; the gate is meant to fail here. Never add `--passWithNoTests` |
| `Missing script: "test"` | Tooling wasn't added at scaffold | Install the dev deps and add `"test": "vitest run"` |
| `Cannot find module '@testing-library/dom'` | Peer dependency not installed | `npm install -D @testing-library/dom` |
| `document is not defined` / `toBeInTheDocument is not a function` | Missing `environment: 'jsdom'` or the setup file | Use the `vite.config.ts` and `src/test/setup.ts` above |
| Old Vitest/Vite versions installed, or engine warnings | Ran `npm install` on Node < 20 | Switch to Node ≥ 20 (`setup.md` §0), delete `node_modules` + lockfile, reinstall |
| Test passes with the mock but the app fails in preview | Fixture shape invented, or the slug/payload drifted | Recapture the fixture from a real read; `--dry-run` writes; smoke-run functions |
| `Failed to resolve import "@facilio/studio-functions"` | Function test run without the stand-in alias | Add `test.alias` in `vite.config.ts` and `test/studio-functions-stub.js` as above |
| Function test can't find a handler (`handlers.get(...)` is undefined) | Handler name differs from what the test calls, or the file wasn't imported | Import the function file in the test; use the exact `name` from `addHandler` |
| Function passes locally but fails on `function run` | Stand-in returns a shape the real runtime doesn't, or function not rebuilt | Base stand-in data on real `function run` output; `function build` after every `update` |
| Tests leak into each other (rows from the last test) | No `cleanup()`, or module-level cache not reset | Keep the setup file; reset caches in `beforeEach` (e.g. `invalidate('')`) |
| Handler test calls the real network or fails with `fetch is not defined` | `fetch` not stubbed, or stubbed after the function file was imported | Stub `globalThis.fetch` and set `process.system` before `await import('./fn.js')` |
| Client test still mocks `executeAction` | Screen not moved to a function | Move its calls into a handler; mock `executeFunction` (`build-connections` → `references/api-efficiency.md` → *Moving browser calls into functions*) |
| Debounce test times out or flakes | Fake timers not wired into user-event | `vi.useFakeTimers({ shouldAdvanceTime: true })` + `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` |
| Deployed anyway after a red run | Ran `facilio vibe deploy` on its own | Always deploy through `npm test && npm run build && facilio vibe deploy -m "…"` |
