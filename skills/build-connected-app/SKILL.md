---
name: build-connected-app
description: "Put an app inside Facilio as a Connected App, including one built with Vibe: choose where it appears, register it, place it and wire the Facilio side (custom buttons, layouts, fields). Use for any request to show an app on a Facilio screen. Trigger on 'build a connected app', 'show my vibe app on a work order or asset', 'open my app from a button', 'add a tab / panel / dashboard tile / PDF template / top bar icon / home page for my app', 'filter a list with my app', 'add a widget to a connected app', 'publish connected app', `facilio vibe app connect`, `facilio vibe app widget`, `facilio-connected-apps`, `facilio-customization`. Vibe apps use the `facilio vibe app` commands; other apps use the `facilio connections` CLI to create, write files, deploy to sandbox and publish."
metadata:
  version: "0.6.0"
---

> Apart from the Vibe commands in the Vibe workflow, everything here runs through **`facilio connections`** against two connections: **`facilio-connected-apps`** (the app, its files, widgets, variables, connectors, deploy/publish) and **`facilio-customization`** (the module, fields, forms, rules, buttons, page layouts the app plugs into). No MCP server, no guessed URLs. Slugs and payloads evolve — **rediscover every time**.

> **Works with the Vibe skills.** The other `build-*` skills in this plugin, starting from `build-app`, build and deploy a Vibe app; this skill registers it before the build, decides where it appears in Facilio and wires the Facilio side (custom buttons, layouts, fields). **First decide which kind of app it is** — the two follow different steps.

## Rules

1. **Discover, never fabricate.** `facilio connections search "facilio-connected-apps <what>"` → `schemas <slug>` → `execute <slug> --dry-run` (when supported) → real run. Prefix the query with the connection name to scope it. Pass ids from `list-*` results, never invented ones.
2. **Confirm the account first.** `facilio whoami` shows the active profile/org; every write lands there. If more than one profile is saved (`facilio accounts`), confirm which before creating anything.
3. **Check both connections are active:** `facilio connections list facilio-connected-apps facilio-customization`. If not, `facilio connections link <slug>` then `wait`. Dashboard tiles and dashboard filters also need `facilio-analytics-dashboards`, and PDF templates `facilio-platform`. All of them must be signed in to the same org.
4. **Irreversible choices — ask once, up front:** an app's **type** (`appType` 1 client-side / 2 server-side) and **hosting** (`hostingType` 1 INTERNAL / 2 EXTERNAL) can't change after creation. Deletes (`delete-connected-app`, `delete-connected-app-widget`, `delete-custom-button`, `delete-field`, …) are permanent — read first, confirm with the user, then run.
5. **Sandbox before live.** `deploy-connected-app-to-sandbox` only publishes to testing. **`publish-connected-app` makes it live for everyone — run it only when the user says to.** Always `can-deploy-connected-app` first.
6. **Secrets never in files.** Credentials go through connectors (`set-connected-app-connector`) or variables (`set-connected-app-variable`), not source code.
7. **Respect rate limits** (~100 connection calls/min/user): one `list-*` call, then reuse ids; don't loop per record.

## Which workflow?

- **Built with Vibe** (there is a `vibe.json`, the user says "vibe app", or the request points to the Vibe docs, `docs/vibe/llms.txt`, as the Facilio Build page does) → **Vibe workflow** below.
- **Anything else** (files hosted by Facilio, or a site the user already serves) → **Workflow** further down.

If a Vibe request also says to register the app in Setup → Connected Apps, use the Vibe workflow's commands instead. Only the parts `references/widget-surfaces.md` marks **Setup step** are done in Setup.

If it isn't clear, ask. Picking wrong creates a second connected app for the same Vibe app.

## Vibe workflow

**Connected app first, code second.** Create the app, register it as a connected app, and only then build it. Registering needs no deploy, and a blocked registration (no Preview Environment, no access) then shows up before any work is done.

1. **Pick the widget type.** Map the request to a type with `references/widget-surfaces.md`, and read its *To make it show* column now: some types need a Setup step or can't be used yet, and the user should know before anything is created. Ask which module, view, form, dashboard or application it belongs to if the request doesn't say.
2. **Create the app and register it, before writing any code.** Registering is **one-way: it can't be turned off**, and it leaves a connected app in the org even if the build is dropped. So get one yes to the app name, the account and the registration (put it in the plan you confirm), then run both:
   ```bash
   echo | facilio vibe app create --name "<name>" --description "<text>" --logo "" &&
     facilio vibe app connect
   ```
   `app create` asks for an output folder and waits; the `echo |` accepts `dist`. Add `--category` and `--pwa` as `build-basics` says. Keep the `&&`: `app connect` registers whatever app `vibe.json` names, so it must not run after a failed create. For an app that already exists, skip `app create`; if it is already registered, `app connect` changes nothing and prints its details. It points the connected app at the Vibe preview and production URLs, which start working at the first deploy and the first publish.
   **If `app connect` fails, stop and tell the user; don't start building.** Go on without it only if they say so.
   - "Preview Environment is disabled" → an admin picks one in Facilio Setup > Preview Environment, then run it again.
   - "No access to app '…' for this user" → usually the Preview Environment is a sandbox where this user lacks that application. An admin gives them access there, or picks the live org instead. Picking the live org affects every preview in the org, and previews then use live data, so it is the admin's choice.
3. **Do the same-org check** (below), then look up the `entityId`. Never use an id from another org.
4. **Build and deploy** the app with the Vibe skills, starting from `build-app` (`facilio vibe deploy`); the app exists already, so don't create it again. Give the page that will be embedded its own route, and read *Calls the page must make* and *Where the page finds its record* in `references/widget-surfaces.md` before writing it.
5. **Create the widget:** `facilio vibe app widget create "<name>" --type <type> --entity-id <id> --resource-path "<route>" --link-name <name>`. Leave out `--entity-id` for `web_tab`, `dashboard_widget`, `custom_button` and `app_hook`. Skip this step for `summary_header_info` (the user adds it in Setup) and `view_background` (nothing shows it). For `custom_filter` and `dashboard_custom_filter`, have the user **publish first**: placed earlier, picking a value breaks the list for anyone who tries it. Update with `--id`, always repeating `--link-name`. Check with `facilio vibe app widget list`. Remove one with `facilio vibe app widget delete <id>`: permanent, so ask first, and take away its menu tab, button or tile as well.
6. **Make it show.** Do the type's step from `references/widget-surfaces.md` (menu tab, page tab, dashboard tile, button, PDF template, hook). If it is a Setup step, give the user the exact screen. **A created widget is not a finished one.**
7. **Test, then go live when the user says so.** In the live org Facilio opens the app's **production** URL, so nothing shows there until the user clicks **Publish** in Vibe Studio or the Facilio Build page. `facilio vibe deploy --prod` doesn't publish. To check the widget in the live org **before** publishing, the user opens a real page of the application with `?sandbox=true` added to its address (a list such as `…/maintenance/asset/assets?sandbox=true`): that browser then opens the preview copy of every connected app, for that user only, until they open a page with `?sandbox=false`. The preview copy still reads and writes live records. Filters can't be checked this way: Facilio calls their published copy. If it was registered in a sandbox org, the widget reaches production with the sandbox-to-production package push; check there that the step 6 change arrived too.

**Never do these for a Vibe app:**

- `create-connected-app`: `app connect` already made one, and this would add a duplicate.
- `create-connected-app-file`, `deploy-connected-app-to-sandbox`, `publish-connected-app`: Vibe hosts and releases the app.
- `set-connected-app-widget` or `delete-connected-app-widget`: `facilio vibe app widget create` / `delete` works in the org the app was registered in and checks that the widget belongs to this app. The connection may reach a different org, where the same id can be another app.

**Same-org check.** A Vibe app is registered in the org's *Preview Environment*, which can be a sandbox org, while a connection works in the org it is signed in to. Right after `app connect`, run `facilio-connected-apps.list-connected-apps` and confirm that this app's link name is there with the same id. If it isn't, stop: tell the user the connection reaches a different org, and have them either sign the connections in to that org or do steps 5 and 6 in its Setup.

## Workflow (apps not built with Vibe)

1. **Understand the surface.** Which Facilio screen should the app appear on? Map it to a widget `entityType` with `references/widget-surfaces.md` — note `entityId` means different things per type (module, form, view, application), and `entityType` is sent as the number.
2. **Prepare the module side** (only if needed) with `facilio-customization`: `module-metadata` / `list-fields` / `create-field` / `create-form` / `create-custom-button`. See `references/customization.md`.
3. **Create the app** — `facilio-connected-apps.create-connected-app`. Prefer **INTERNAL** hosting (Facilio hosts the files) unless the user already serves it; internal hosting must be enabled for the org. External apps need `sandBoxBaseUrl`.
4. **Write the files** (INTERNAL only): `get-connected-app-file-tree` → `create-connected-app-file` (folders with `directory: true`, files with `contentType`+`rawContent`) → `update-connected-app-file` (replaces whole content — read first with `get-connected-app-file-content`). Build the UI with Facilio's front-end standards (the `build-frontend` skill); inside Facilio use the host bridge (`initConnectedApp`) for user, org and record context.
5. **Bind widgets** — `set-connected-app-widget` per surface (`entityType`, `entityId`, `resourcePath`, `linkName`). Omit `widgetId` to create, pass it to update. Verify with `list-connected-app-widgets` / `view-connected-app-widget`. **Then do the type's *To make it show* step**: most types don't appear from this call alone.
6. **Wire dependencies** — `set-connected-app-connector` (saved connections the app may call), `set-connected-app-variable` (runtime values), SAML via `get-connected-app-saml*` if SSO is needed.
7. **Deploy to testing** — `can-deploy-connected-app` → `deploy-connected-app-to-sandbox`. Check `list-connected-app-deployments`. Hand the user the place to try it.
8. **Publish on request** — `publish-connected-app` with a `comments` release note.

Full action catalog for both connections: `references/action-catalog.md`. End-to-end examples: `references/recipes.md`.

## Related

- Making a Vibe app ready to run inside Facilio (host bridge, routes): `build-connected-app-setup`.
- Connected-app custom filter (`resolve`/`defaults`): `build-custom-filter`.
- Reading/writing Facilio data from the app's server side: `build-connections`.
