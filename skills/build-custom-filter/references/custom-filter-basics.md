# Connected app custom filters — `resolve`, `defaults`, picker, widget

A custom filter adds a pill ("Building Group: B1 And B2 Combo") to a Facilio **module list view** or **dashboard tab**. Clicking it opens the app's picker page in a popover. The value the user picks (a string such as a group id) is stored in the page URL and sent with every request; Facilio asks the app what it means and ANDs the answer into the query.

| Placement | Widget type | `entityId` | Facilio applies the filter to |
|-----------|-------------|------------|-------------------------------|
| List view | `CUSTOM_FILTER` (`custom_filter`) | the view's id | the list and its count |
| Dashboard tab | `DASHBOARD_CUSTOM_FILTER` (`dashboard_custom_filter`) | the tab's id | module reports, report tables, module cards and gauges on that tab, and module card drill-down lists |

Not filtered today: list export, telemetry/reading/live cards, pivots, report drill-down and report export.

## The action contract (enforced)

Facilio calls two actions on the connection whose slug is the **connected app's link name**, server-side, as the signed-in user:

| Action slug | Called when | Input (`args`) |
|-------------|-------------|----------------|
| `resolve` | a list, count, report or card request carries a value | `{ widget, moduleName, recordId }` |
| `defaults` | a list view opens with no value chosen | `{ widget, moduleName }` |
| `defaults` | a dashboard tab is fetched | `{ widget, dashboardTabId }` |

- `widget` — the widget's **link name**. One app can serve several widgets; reject link names you didn't place.
- `moduleName` — the module being listed or reported on (e.g. `asset`, `workorder`).
- `recordId` — the stored value, always a **string**.
- `dashboardTabId` — a **number**.

The slugs are matched exactly. `resolve_filter`, `Resolve`, a server-derived slug, or a handler under another connection all fail as "its app didn't respond".

### `resolve` output

Return one of:

```jsonc
// The value doesn't apply to this module (no field to filter on).
{ "applicable": false }

// Conditions on the listed module itself.
{ "applicable": true, "label": "B1 And B2 Combo",
  "filters": { "space": { "operatorId": 36, "value": ["34", "35"] } } }

// Conditions on another module, linked through the listed module's lookup to it.
{ "applicable": true, "label": "B1 And B2 Combo",
  "moduleName": "building", "criteria": { "id": { "operatorId": 9, "value": ["34", "35"] } } }
```

- `filters` / `criteria` use the list API's filters JSON: field name → `{ operatorId, value }`. `value` is a non-empty array of strings.
- Every field must exist on the module, every `operatorId` must be valid for that field's type, and every value must parse for that type — Facilio checks all three and rejects the whole answer otherwise.
- With `criteria`, Facilio finds the listed module's **single** lookup field to `moduleName` and filters through it. No such lookup → not applicable; more than one → error.
- An explicit value that isn't applicable fails a list request with "doesn't apply to this list"; on a dashboard widget it leaves that widget unfiltered.

### `defaults` output

```jsonc
null                                                     // no default
{ "value": "1", "label": "B1 And B2 Combo" }             // dashboard tab, or list view (Facilio then calls resolve)
{ "value": "1", "label": "B1 And B2 Combo",
  "filters": { "space": { "operatorId": 36, "value": ["34", "35"] } } }   // list view, applied in one call
```

For a list view, include `filters` (or `moduleName` + `criteria`) to save Facilio a second `resolve` call. For a dashboard tab, return only `value` and `label` — each widget resolves the value for its own module. A failing or empty `defaults` simply means no default; it never breaks the page.

## The function

One function, two handlers. Studio function parameters accept only `string` and `number`.

```js
import StudioFunctions, { StudioDatabase } from '@facilio/studio-functions'

const server = new StudioFunctions({ name: 'custom-filter' })

const WIDGETS = new Set(['buildinggroup', 'buildinggroupdashboard'])
const BUILDING_FIELD = { asset: 'space', workorder: 'resource' }
const LOOKUP_IS = 36

function db() {
  return new StudioDatabase({ userName: process.env.DB_USER, password: process.env.DB_PASSWORD, schema: process.env.SCHEMA })
}

function checkWidget(widget) {
  if (widget && !WIDGETS.has(widget)) throw new Error(`Unknown custom filter: ${widget}`)
}

function groupFilters(field, buildingIds) {
  const ids = JSON.parse(buildingIds || '[]').map(Number).filter((id) => Number.isInteger(id) && id > 0)
  return { [field]: { operatorId: LOOKUP_IS, value: ids.length ? ids.map(String) : ['-1'] } }
}

server.addHandler({
  name: 'resolve',
  description: "Field conditions that narrow a module's list to one building group",
  parameters: {
    widget: { description: 'Link name of the custom filter widget', type: 'string' },
    recordId: { description: 'Building group id', type: 'string' },
    moduleName: { description: 'Module being listed', type: 'string' },
  },
  execute: async (args) => {
    checkWidget(args.widget)
    const id = Number(args.recordId)
    if (!Number.isInteger(id) || id <= 0) throw new Error('Invalid building group id')
    const field = BUILDING_FIELD[args.moduleName]
    if (!field) return { applicable: false }
    const { rows } = db().query("select name, building_ids from building_groups where id = $1 and status = 'active'", [id])
    if (!rows.length) throw new Error('Building group not found')
    return { applicable: true, label: rows[0].name, filters: groupFilters(field, rows[0].building_ids) }
  },
})

server.addHandler({
  name: 'defaults',
  description: 'The building group a list view or dashboard tab opens with, or null',
  parameters: {
    widget: { description: 'Link name of the custom filter widget', type: 'string' },
    moduleName: { description: 'Module being listed', type: 'string' },
    dashboardTabId: { description: 'Dashboard tab being opened, instead of moduleName', type: 'number' },
  },
  execute: async (args) => {
    checkWidget(args.widget)
    const database = db()
    const tabId = Number(args.dashboardTabId)
    if (Number.isInteger(tabId) && tabId > 0) {
      const { rows } = database.query(
        "select g.id, g.name from dashboard_filter_defaults d join building_groups g on g.id = d.group_id where d.dashboard_tab_id = $1 and g.status = 'active' limit 1",
        [tabId],
      )
      return rows.length ? { value: String(rows[0].id), label: rows[0].name } : null
    }
    const field = BUILDING_FIELD[args.moduleName]
    if (!field) return null
    const { rows } = database.query(
      "select g.id, g.name, g.building_ids from filter_defaults d join building_groups g on g.id = d.group_id where d.module_name = $1 and g.status = 'active' limit 1",
      [args.moduleName],
    )
    if (!rows.length) return null
    return { value: String(rows[0].id), label: rows[0].name, filters: groupFilters(field, rows[0].building_ids) }
  },
})

server.execute()
```

Build it: `facilio vibe function create custom-filter --code functions/custom-filter.js` (or `update`), then `facilio vibe function build custom-filter`.

## Register the actions — exact slugs

```bash
facilio vibe connection enable

facilio vibe connection actions create "Resolve custom filter" \
  --slug resolve --function custom-filter --handler resolve --type read \
  --description "Turn a custom filter value into field conditions for a module" \
  --input-schema '{"type":"object","properties":{"widget":{"type":"string","description":"Widget link name"},"recordId":{"type":"string","description":"Stored filter value"},"moduleName":{"type":"string","description":"Module being listed"}},"required":["recordId","moduleName"]}' \
  --output-schema '{"type":"object","properties":{"applicable":{"type":"boolean"},"label":{"type":"string"},"filters":{"type":"object"},"moduleName":{"type":"string"},"criteria":{"type":"object"}}}'

facilio vibe connection actions create "Custom filter defaults" \
  --slug defaults --function custom-filter --handler defaults --type read \
  --description "The value a list view or dashboard tab opens with, or null" \
  --input-schema '{"type":"object","properties":{"widget":{"type":"string","description":"Widget link name"},"moduleName":{"type":"string","description":"Module being listed"},"dashboardTabId":{"type":"number","description":"Dashboard tab id"}}}' \
  --output-schema '{"type":["object","null"],"properties":{"value":{"type":"string"},"label":{"type":"string"},"filters":{"type":"object"},"moduleName":{"type":"string"},"criteria":{"type":"object"}}}'

facilio vibe connection actions list      # SLUG must read exactly: resolve, defaults
```

Then make the connection visible in the Facilio Vibe UI (see `build-connection`) and have the user **publish the app** in Vibe Studio. The connection runs the published copy of the function: before that both actions answer `{"value": null}`, even though `facilio vibe function run` works. After publishing, test both through the connection, not the function:

```bash
facilio connections execute <connection-slug>.resolve  --params '{"widget":"buildinggroup","recordId":"1","moduleName":"asset"}'
facilio connections execute <connection-slug>.defaults --params '{"widget":"buildinggroup","moduleName":"asset"}'
facilio connections execute <connection-slug>.defaults --params '{"widget":"buildinggroupdashboard","dashboardTabId":128}'
```

`<connection-slug>` must equal the connected app's link name (shown by `facilio vibe app widget list` and in Setup → Connected Apps). If the two differ, Facilio can't find the actions.

## Picker page

The widget's `--resource-path` (e.g. `/#/picker`) opens in the popover. Read the host context once, then talk to the host through `app.interface.trigger`.

```ts
import { initConnectedApp } from '@facilio/vibe-sdk'

if (/[?&#]capp_id=/.test(location.search + location.hash)) {
  const app = await initConnectedApp()
  await app.ready
  const ctx = app.context as {
    scope?: 'view' | 'dashboard'
    moduleName?: string; viewName?: string; viewId?: number         // list view
    dashboardLink?: string; dashboardTabId?: number                 // dashboard tab
    applied?: { label: string; value: string } | null
  }

  // Pick a value: the host stores it, updates the pill and reloads.
  await app.interface.trigger('filter.apply', { label: 'B1 And B2 Combo', value: '1' })
  // Show everything again.
  await app.interface.trigger('filter.clear', {})
  // Close the popover / resize it (max 640 × 640, default 360 × 420).
  await app.interface.trigger('filter.close', {})
  await app.interface.trigger('filter.resize', { width: 400, height: 480 })
}
```

- `value` must be a non-empty string or number; it is what `resolve` later receives as `recordId`. Use a stable id, not a name.
- The host keeps the page loaded between openings and posts `{ key: 'fca.filter.opened', message: { applied } }` each time it opens and `{ key: 'fca.filter.cleared', message: { applied: null } }` when the pill's × is used. The SDK doesn't surface these, so listen on `window` `message` events from `window.parent`, accepting only the `origin` the host put in the page URL.
- Read the app's own data for the list (the group names); don't call Facilio from the picker.

## Place the widget

**Only after the app is published** and both actions answer through the connection. Placed earlier, the pill and picker open, but picking a value breaks the list for anyone who tries it.

```bash
facilio vibe app connect                                   # connected-app addon, once (irreversible)

facilio vibe app widget create "Building Group" --type custom_filter \
  --entity-id <viewId> --resource-path "/#/picker" --link-name buildinggroup

facilio vibe app widget create "Building Group" --type dashboard_custom_filter \
  --entity-id <dashboardTabId> --resource-path "/#/picker" --link-name buildinggroupdashboard

facilio vibe app widget list
```

Or in Setup: Connected Apps → the app → Widgets → Add Widget → **Custom Filter** → Place on **List view** (module, app, view) or **Dashboard tab** (app, dashboard, tab).

- One custom filter per view or tab. System views without an id can't take one.
- Every `--link-name` you place must be in the handlers' allowed set (`WIDGETS` above).
### CLI status (checked on `@facilio/cli` 0.13.0)

Placing a custom filter from the CLI needs **no CLI change**, only a vibe-server that knows the two types. Until the CLI catches up, expect these gaps:

| What you see | Why | What to do |
|--------------|-----|-----------|
| `--type` help lists 14 surfaces, without `custom_filter` / `dashboard_custom_filter` | The help text is hard-coded | Pass the type anyway. The CLI sends `--type` to vibe-server unchanged and doesn't check it locally |
| `widget create` fails with `unknown widget type 'custom_filter'` | vibe-server doesn't have the custom filter widget types yet | Place the widget from Setup (above) |
| `widget list` shows a number in the TYPE column for a custom filter widget | The CLI maps the stored type number to a name from a fixed list of the 14 older surfaces | Find the widget by its link name or id. The number is the type |
| `--entity-id` help says "module/record id" | The help predates custom filters | Use the **view id** for `custom_filter` and the **dashboard tab id** for `dashboard_custom_filter` |
| `connection actions create --slug` | Already supported | Nothing to do |

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| "The X filter couldn't be applied: its app didn't respond" | Action slug isn't exactly `resolve`/`defaults`; connection slug ≠ connected app link name; function not built; handler threw (bad id, unknown widget) | `actions list`. `--slug` is create-only, so create the action again with `--slug resolve` / `--slug defaults` and turn the misnamed one off with `actions update <old-slug> --active false`; build the function; run `facilio connections execute <app>.resolve` with the same params |
| "The X filter returned an invalid answer" | Output isn't an object; `filters` empty; `value` not a non-empty array of strings; `criteria` without `moduleName` | Return exactly the shapes above |
| "The X filter can't be used on this list" | Unknown field on the module; operator not valid for the field type; unknown `moduleName`; more than one lookup to the criteria module | Use real field names and operators for the field type; filter on the listed module directly |
| "The X filter doesn't apply to this list" | `resolve` returned `applicable: false` (or no lookup links the criteria module) for an explicit value | Return conditions for every module the widget's view lists, or place the widget on a view of a supported module |
| Pill missing | No widget on that view/tab; widget on a different view id; connected app inactive | `facilio vibe app widget list`; check `--entity-id`; activate the app |
| Default never applied | `defaults` returned `null`, threw, or returned no `value` | Run `facilio connections execute <app>.defaults` with `moduleName` / `dashboardTabId` |
| List shows "Unable to fetch data" on every pick, and the action answers `{"value": null}` | The app isn't published, or was changed since; the connection runs the published copy | The user publishes in Vibe Studio; run `<app>.resolve` through the connection until it answers with conditions. Until then clear the filter, or remove the widget |
| Group with no members shows every record | `filters` dropped for an empty group | Filter to nothing: `["-1"]` on a lookup field with operator 36, `["0"]` on `id` |
| List shows "Unable to fetch data" when nothing should match | `["-1"]` sent on `id` with operator 9; the server escapes the minus sign and the query fails | Send `["0"]` |
| `unknown widget type 'custom_filter'` | vibe-server older than the custom filter widget types (the CLI doesn't check types itself) | Use Setup → Connected Apps → Add Widget → Custom Filter until vibe-server is updated |
| `widget list` TYPE column shows a number | CLI 0.13.0 names only the 14 older widget types | Expected for custom filter widgets; identify them by link name or id |
| Dashboard card or pivot not filtered | Only module reports, report tables, module cards and gauges support it | Use a module report or module card on that tab |
