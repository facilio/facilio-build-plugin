# The connections loop — discover, authorize, execute

The `facilio connections` CLI runs on the same `facilio login` session that deploys apps. Add `--json` to any subcommand for machine-parseable output; `--app <slug>` scopes a call to one connection (faster than searching all 1000+).

## The core loop

```bash
# 1. Discover — always search first, with a specific use case
facilio connections search create an invoice in xero

# 2. Inspect the input (and output) schema for the chosen slug
facilio connections schemas xero.create_invoice --with-output

# 3. If the connection isn't ACTIVE, authorize it (prints/opens an OAuth URL)
facilio connections link xero --wait

# 4. Validate args against the schema, then execute for real
facilio connections execute xero.create_invoice --params '{"amount":100}' --dry-run
facilio connections execute xero.create_invoice --params '{"amount":100}'
```

## Command surface

```bash
facilio connections search <query...>                 # find actions by natural language
facilio connections schemas <slug> [--with-output]    # read input (and optionally output) schema
facilio connections list <connections...>             # your connected accounts for those apps
facilio connections link <connection> [--wait]        # OAuth-authorize an app (opens browser)
facilio connections unlink <connection>               # remove authorization
facilio connections wait <connections...>             # poll until connection(s) become ACTIVE
facilio connections execute <slug> --params '<json>' [--account <slug>] [--dry-run]
facilio connections execute --file batch.json         # batch: [{action_slug, arguments, account_slug?}, …]
facilio connections execute <slug> --get-schema       # schema via the execute command
```

Global flags for every subcommand: `--json` (machine output), `--app <slug>` (scope to one connection). `facilio connections --help` and `facilio connections <subcommand> --help` are authoritative and match the installed version.

## Rules for good discovery

- **Search with a use case, not identifiers.** `facilio connections search list open work orders` — put names/emails/IDs in the execute arguments, not the query.
- **One query = one action.** Split multi-app or multi-step work into atomic searches, and search hidden prerequisites too (e.g. get-lead before update-lead).
- **Never fabricate a slug or payload.** Read the schema and build strictly schema-compliant arguments. `--dry-run` before any write.

## Accounts

A connection can have several connected accounts. List them with `facilio connections list <conn>`, then pass the chosen one on execute with `--account <slug>`. Omit to use the default account.

## Scoping to one connection

`facilio connections --app <slug> …` scopes every call to a single connection (the server's `/<slug>/mcp` endpoint). Out-of-scope slugs return a per-row error instead of failing the batch.

## Batch execution

Pass one `--params '<json>'` per slug to run several in parallel — only batch actions with **no ordering or output-to-input dependency**. For a larger batch use `--file <path>` (a JSON array of `{action_slug, arguments, account_slug?}`). Errors come back structured per action — a partial batch does not fail the whole call.

## Slugs → a function's `callAction`

The CLI returns slugs of the form `<connection>.<action>` (e.g. `xero.create_invoice`, `facilio-cmms.list-assets`). At runtime the action runs **inside a function**: split the slug on the dot and pass both halves to the function's `callAction` helper (`build-functions` → `references/functions-basics.md`). The browser calls the function, never the action.

```js
// function: facilio-cmms.list-assets  →  connection="facilio-cmms", action="list-assets"
const res = await callAction("facilio-cmms", "list-assets", { limit: 5 });
```

```ts
// browser
const assets = await vibe.executeFunction('cmms', 'listAssets', { limit: 5 });
```

Whatever ran in `facilio connections execute` runs identically inside the function. A typical action returns `{ response: { data: [...] } }`, but nothing normalizes it — confirm the real shape with `schemas <slug> --with-output` and once more with `facilio vibe function run`.

**`vibe.executeAction` (browser) is deprecated.** It still works in apps that already use it, but write no new calls: put the action in a function handler. When you touch a screen that still calls it, move that screen's calls into one handler (see `references/api-efficiency.md` → *Moving browser calls into functions*).

### Build-time recipe

1. `facilio connections search <query>` → find `<connection>.<action>`.
2. `facilio connections schemas <slug> --with-output` → read input + output schema.
3. `facilio connections execute <slug> --params '<json>'` → verify with the real payload; inspect the real response (`--dry-run` for writes).
4. Put it in a function handler: `callAction(connection, action, input)`, with the handler validating its args. For analytics figures (counts, totals, breakdowns), use FOQL instead (`build-foql`).
5. `facilio vibe function build` + `function run <fn> <handler> --args '…'` → same result as step 3.
6. Call it from the browser: `vibe.executeFunction(fn, handler, args)`.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| "connection not active" / execute rejected | Connection not authorized | `facilio connections link <conn> --wait`, then retry |
| Action not found | Wrong or stale slug | Re-run `facilio connections search`; don't reuse hardcoded slugs |
| Schema validation failure on execute | Args don't match the input schema | Re-read `schemas <slug>`; build strictly compliant args; `--dry-run` |
| `facilio connections` unauthorized | Logged in with `--api-key` (Vibe-only) | Run interactive `facilio login` (OAuth device flow) |
| Response fields missing | Assumed a normalized shape | Inspect the real shape with `schemas <slug> --with-output` |
| Batch partially failed | One action errored | Check per-action errors in the structured result; others still ran |
| `401` from `callAction` in a function | Auth header set by hand, or a hardcoded host | Use `process.system.CONNECTIONS_URL` and send no auth headers |
| Works in `execute`, empty in the function | Response unwrapped at the wrong level | Log the result from `facilio vibe function run` and fix the unwrap |
| New code calls `vibe.executeAction` from the browser | Deprecated pattern | Move the call into a function handler; call it with `vibe.executeFunction` |
