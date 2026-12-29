# Expose your app as a Facilio Connection — `facilio vibe connection`

> **Available in `@facilio/cli` v0.7.0+** (alias `conn`). If it's missing, update the CLI. Confirm exact flags with `facilio vibe connection --help`.

An app doesn't just **consume** Facilio Connections (see `build-connections`) — it can also **be** one. `facilio vibe connection` (alias `conn`) turns the current Vibe app into a first-class connection in the Facilio Connections catalog, with each function handler registered as an **action** callable via `facilio connections execute`, from other apps, and from AI agents.

## When to reach for this (vs. `vibe.executeFunction` from the browser)

- Another Facilio app / agent / integration needs to invoke this app's logic — not just this app's own frontend.
- You want the handler to show up in `facilio connections search` and inherit the standard input/output schema surface.
- **Not** for browser-only workflows — those stay on `vibe.executeFunction`.

## Lifecycle: enable → register actions → update/toggle → make visible (UI)

```bash
# One-time: turn the current app into a connection on connections-server (idempotent).
facilio vibe connection enable

# Metadata — pass only the fields you want to change.
facilio vibe connection update --display-name "My Dashboard" --description "Ops dashboard connection"
facilio vibe connection update --active false

# Actions — map function-handler pairs into the connection.
facilio vibe connection actions list                                        # SLUG / NAME / TYPE / ACTIVE / DRAFT
facilio vibe connection actions list --draft --q workorder                  # filter by draft + substring
facilio vibe connection actions get list_workorders                         # full detail (schemas, template)
facilio vibe connection actions get list_workorders --draft                 # read the draft copy

facilio vibe connection actions create "List work orders" \
  --function workorderlist --handler list --type read \
  --description "Return open work orders (optionally capped by limit)" \
  --input-schema  '{"type":"object","properties":{"limit":{"type":"number","description":"Max rows"}}}' \
  --output-schema '{"type":"object","properties":{"rows":{"type":"array"}}}'

facilio vibe connection actions update list_workorders --description "Return open work orders for this tenant"
facilio vibe connection actions update list_workorders --function workorderlist --handler listOpen   # re-target: --function + --handler MUST pass together
facilio vibe connection actions update list_workorders --input-schema '{"type":"object","properties":{"limit":{"type":"number"},"status":{"type":"string"}}}'
facilio vibe connection actions update list_workorders --active false
```

Every command accepts `--app <linkName>` (default: `vibe.json`'s `app`). Aliases: `conn` (connection), `action` (actions), `ls` (actions list), `show` (actions get).

## `actions create` / `update` options

| Flag | create | update | Notes |
|------|:------:|:------:|-------|
| `<displayName>` (positional) | **required** | — | Human-readable action name (create only). |
| `<slug>` (positional) | — | **required** | Identifies which action to update. |
| `--function <name>` | **required** | with `--handler` | The Vibe function this action invokes. |
| `--handler <name>` | **required** | with `--function` | Handler entry point inside the function. |
| `--type <read\|write\|destructive>` | **required** | optional² | Action **semantics** — pick honestly: `read` (no side effects), `write` (creates/updates), `destructive` (deletes/irreversible). Callers and agents gate behavior on this. |
| `--input-schema <json>` | optional* | optional | **JSON Schema (as a JSON string)** for the handler's input `args`. |
| `--output-schema <json>` | optional* | optional | **JSON Schema (as a JSON string)** for the handler's return payload. |
| `--description <text>` | optional* | optional | Outcome-oriented description. |
| `--slug <slug>` | optional | — | Custom slug (defaults to a server-derived slug). |
| `--active <true\|false>` | optional | optional | Toggle whether the action is active. |
| `--app <linkName>` | optional | optional | Target app (default `vibe.json`'s `app`). |

² Omitted on `update`, the stored level is inherited — **unless the action has none stored**. Actions created before the level became mandatory are untyped, and their *first* edit must declare one, even an edit that only touches a description or `--active`. The CLI says so and names the flag; re-run the same update with `--type`.

\* Optional to the CLI, but **always supply a real `--input-schema`, `--output-schema`, and `--description`.** Other apps, integrations, and AI agents discover and call these actions purely from that metadata — a missing or sloppy schema means callers can't build valid arguments or trust the response shape.

## Input & output schemas — get them right

Both `--input-schema` and `--output-schema` take a **valid JSON Schema encoded as a JSON string** (single-quote the whole thing in the shell so the inner double-quotes survive).

- **Input schema** describes the handler's `args` — the same object the function reads in `execute: async (args) => …`. Mirror the handler's `parameters`: property names, `type`, and a short `description` per field. Mark required fields with a top-level `"required": [...]`.
- **Output schema** describes exactly what the handler returns — if it returns `{ rows: [...] }`, the schema is `{"type":"object","properties":{"rows":{"type":"array"}}}`. Keep it in sync with the real return value; drift here silently misleads callers.
- On `update`, passing `--input-schema` / `--output-schema` **replaces** that schema wholesale (not a deep merge). Send the full schema you want.
- Validate the JSON before sending: `echo '<schema>' | python3 -m json.tool`.

## Key rules

- **`--function` and `--handler` MUST be passed together** on `actions update` — they rewrite the derived `request_template`. Passing one without the other is rejected.
- **The CLI does the work; the UI just controls visibility.** Register and refine the connection's actions via the CLI (`enable` + `actions create/update`). Making the connection **visible** to other apps/products is a simple **visibility toggle in the Facilio Vibe UI** — not a separate publish pipeline. (Ignore any "coming soon" wording still shown on that panel — it's stale.)
- **`update` (connection- or action-level) with no updatable flags is rejected.**
- **The function referenced by an action must already be built** (`facilio vibe function build <name>`); otherwise the action exists but fails at call time.
- **`--type` must be one of `read` / `write` / `destructive`** and must reflect reality — callers and agents gate behavior (and confirmation prompts) on it.
- Write action **descriptions AND input/output schemas** to be outcome-oriented and precise — other apps and AI agents pick and call these actions purely from that metadata.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `actions update` rejected | Passed `--function` without `--handler` (or vice versa) | Pass both together |
| Action exists but fails at call time | Referenced function not built | `facilio vibe function build <name>` |
| `create` rejected: missing required option | `--function`, `--handler`, or `--type` not passed | All three are required on create |
| Invalid `--type` | Value isn't `read`/`write`/`destructive` | Use one of those three |
| `update` rejected: action has no access level stored | Action predates `--type` becoming mandatory, so nothing is there to inherit | Re-run the same update with `--type read\|write\|destructive` |
| Schema flag rejected / bad args at call time | `--input-schema`/`--output-schema` isn't valid JSON Schema (or shell mangled the quotes) | Single-quote the JSON string; validate with `python3 -m json.tool` |
| Caller/agent can't build valid arguments | Action created without an input schema | Add `--input-schema` describing the handler's `args` |
| `update` rejected: nothing to change | No updatable flags supplied | Pass at least one field to change |
| Connection/actions not visible to others | Visibility toggle is off | Turn the connection visible in the Facilio Vibe UI (a UI-only toggle) |
| `connection` command not recognized | CLI older than v0.7.0 | `npm cache clean --force && npm install -g @facilio/cli@latest`, then `facilio vibe connection --help` |
