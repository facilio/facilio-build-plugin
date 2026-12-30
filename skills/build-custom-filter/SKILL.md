---
name: build-custom-filter
description: "Make a Vibe app a Facilio connected app CUSTOM FILTER: a pill on a list view or dashboard tab that opens the app's picker and narrows lists, reports and cards. Enforces the two actions Facilio calls by exact slug, `resolve` and `defaults`, their contract, the picker (`filter.apply`) and `custom_filter` / `dashboard_custom_filter` widgets. Trigger on 'custom filter', 'filter a list view by my app', 'dashboard tab filter', `CUSTOM_FILTER`, `connectedAppCustomFilter`."
metadata:
  version: "0.3.0"
---

> A custom filter is three pieces that must agree: **two connection actions named exactly `resolve` and `defaults`**, a **picker page** shown in the filter popover, and a **`custom_filter` / `dashboard_custom_filter` widget** that places the filter on a list view or dashboard tab. Facilio calls the actions server-side by slug — any other name, and the filter fails with "its app didn't respond".

## How It Works

1. **Check the building blocks.** The connected-app addon is on, turned on before the build for a new app (`build-connected-app-setup`), the app is deployed (`build-basics`), its function is **built** (`build-functions`), and the app is exposed as a connection (`build-connection`). Confirm the target account first (`build-accounts`).
2. **Write one function with two handlers, `resolve` and `defaults`**, returning exactly the shapes in `references/custom-filter-basics.md`. `resolve` turns a stored value (a group id) into field conditions; `defaults` gives the value a view or tab opens with. Both are read-only. Cover both handlers with tests through the `@facilio/studio-functions` stand-in before deploying (`build-basics` → `references/testing.md`).
3. **Register the actions with explicit slugs** — `--slug resolve` and `--slug defaults`, `--type read`, real input/output schemas. Never let the server derive the slug. Then run `facilio vibe connection actions list` and check the SLUG column shows exactly `resolve` and `defaults`, and run both handlers with `facilio vibe function run` and real params.
4. **Check the connection slug equals the connected app's link name.** Facilio runs `<connected app link name>.resolve`. If the two differ, every filter fails.
5. **Build the picker page** (hash route such as `#/picker`): read `applied` from the host context, call `filter.apply` with `{ label, value }`, `filter.clear` for "all". Load `references/custom-filter-basics.md` → *Picker page*; run `build-frontend` for the iframe checks.
6. **Have the user publish the app** in Vibe Studio, then run both actions through `facilio connections execute <connection>.resolve` / `.defaults`. Facilio calls the published copy: before that they answer `{"value": null}` and picking a value breaks the list.
7. **Place the widget** — `facilio vibe app widget create … --type custom_filter --entity-id <viewId>` (list view) or `--type dashboard_custom_filter --entity-id <dashboardTabId>`, `--resource-path "/#/picker"`, a fixed `--link-name`; or Setup → Connected Apps → the app → Widgets → Add Widget → Custom Filter. The handlers must accept every link name they are placed with.
8. **Test end to end** — open the list view or dashboard tab, pick a value, check the list and count (or report and card) change; clear it; reload to check the default.

## Triggers

"custom filter", "connected app custom filter", "filter a list view by my app", "add a filter pill to a list view", "dashboard tab filter", "filter dashboards by building group", "filter by building group / region / portfolio", "resolve action", "defaults action", "default filter for a view", `CUSTOM_FILTER`, `DASHBOARD_CUSTOM_FILTER`, `custom_filter`, `dashboard_custom_filter`, `connectedAppCustomFilter`, `filter.apply`, `filter.clear`, `facilio vibe app widget create --type custom_filter`.

## Security Checklist

- **Action slugs are fixed:** exactly `resolve` and `defaults`, lowercase, no prefix. Register both with `--slug`; never rename them.
- **Read-only:** both actions are `--type read`, write nothing, and call nothing that writes. Facilio calls them on every list, count, report and card request.
- **Filters can only narrow:** Facilio ANDs the answer into the user's own query and validates every field, operator and value against the module. Still, never return conditions built from raw user input.
- **Validate inputs:** check `widget` against the link names you placed, parse `recordId` strictly, bind SQL parameters, and read only active records.
- **Empty means nothing, not everything:** a group with no members must filter to no rows (`["-1"]` on a lookup field with operator 36, `["0"]` on `id`), never drop the condition.

## References

| Reference | Load when… |
|-----------|-----------|
| `references/custom-filter-basics.md` | Writing the `resolve` / `defaults` handlers, registering the actions, building the picker page, placing the widget, testing, or debugging any custom filter error. |
