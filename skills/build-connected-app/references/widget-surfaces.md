# Widget types: where they appear, which id, what makes them show

A **widget** is how a connected app shows up inside Facilio. **Creating it often isn't enough**: many types are only a definition until a second step puts them on a screen. Pick the type and `entityId` from the table, then do its *To make it show* step.

- **Vibe app:** create the widget with `facilio vibe app widget create --type <type in lower case>`.
- **Any other app:** `facilio-connected-apps.set-connected-app-widget`. Its `entityType` takes the **number** in the table; the name fails with "invalid value for action input: entityType".

Look up every id **in the org the app is registered in** (see *Same-org check* in `SKILL.md`).

| Type (number) | Where it appears | `entityId` | To make it show |
|---|---|---|---|
| `WEB_TAB` (1) | Page in an application's menu | leave out | **Add a menu tab** (step 1 below) |
| `SUMMARY_PAGE` (2) | Tab on a record's page | module id | **Add the tab to the page layout** (step 2) |
| `DASHBOARD_WIDGET` (3) | Tile on a dashboard | leave out | **Place the tile** (step 3) |
| `DIALER` (4) | Dialer of an application | application id | **The app must call `open`** or nothing shows (*Calls the page must make*). Only the first dialer per application is used, so check for an existing one |
| `RELATED_LIST` (5) | Related list on a record | module id | **Not placed yet.** The user adds it in **Setup > Modules > the module > Page Layout > the page > Related tab > Related List > Edit**: drag it in from *Connected Apps*, Save (no connection action). A module's "Default … Page" usually needs this too |
| `CREATE_RECORD` (6), `EDIT_RECORD` (7) | In place of the create or edit form | module id | **May need linking to the button** (step 4) |
| `CREATE_RECORD_SIDEBAR` (8) | Beside a form | form id | Nothing more. One per form |
| `CUSTOM_BUTTON` (9) | Opened by a button | leave out | **Create the button** (step 5) |
| `FORM_BACKGROUND` (10) | Logic behind a form | form id | Nothing more. It can set field values, not hide, disable or require fields |
| `VIEW_BACKGROUND` (11) | Logic behind a list view | view id | **Don't use.** It saves, but no Facilio screen was found that loads it. Tell the user, and ask whether a `CUSTOM_FILTER` or a `WEB_TAB` page would do |
| `TOPBAR` (12) | Icon in the top bar | application id | **The app must call `show`** or no icon appears (*Calls the page must make*) |
| `PDF_TEMPLATE` (13) | A record's PDF | module id | **Setup step: add the template, then create a button for it** (step 6) |
| `HOME_PAGE` (14) | Home page of the **mobile app** | application id | **Setup step:** Setup > Tabs & Layouts > the application > Mobile > the home page > *Home Page Type* > the connected app option, then pick the app and widget. One per application. No web screen was found that uses it: for a web landing page use `WEB_TAB` |
| `APP_HOOK` (15) | Runs when a **portal** application loads; seen working only in the vendor mobile app | leave out | **Add the hook** (step 7). Not for alerts or banners on other events: tell the user if that is what they want |
| `CUSTOM_FILTER` (16) | Filter pill on a list view | saved view id | **Publish the app before you create the widget** (*Filters* below). The app needs `resolve` and `defaults` (`build-custom-filter`). One per view. *All views*, or a built-in view that was never saved: add it in Setup > Connected Apps > the app > Widgets |
| `DASHBOARD_CUSTOM_FILTER` (17) | Filter pill on a dashboard tab | dashboard tab id | Same as `CUSTOM_FILTER`. One per tab |
| `SUMMARY_HEADER_INFO` (18) | Record page header | module id | **The Vibe CLI can't create it yet**: it fails with "Select the app the summary header info shows in." because the CLI can't send the application. **Setup step:** Setup > Connected Apps > the app > Widgets > Add Widget, with the same name and resource path, the module, and the application it shows in |

When a step is done in Setup, say so and give the user the exact screen. Don't call the widget done until it shows. The exact spot inside a screen (left or right side, dialog size) is Facilio's, not a widget setting.

## Where the ids come from

| Id | Action |
|---|---|
| Module | `facilio-connected-apps.list-connected-app-modules` |
| Application | `facilio-customization.list-applications` |
| Form | `facilio-customization.list-forms` |
| View | `facilio-customization.list-views` |
| Dashboard tab | `facilio-analytics-dashboards.list-all-dashboards`, then `list-tabs-in-a-dashboard` |

Search or read the schema for each action's other inputs. Form and view types need only `entityId`; there is no separate module or application id to send.

## Steps that make a widget show

`<widgetId>` is the id printed by `widget create` (or `widget list`). `<connectedAppId>` comes from `list-connected-apps`. These are live changes: name the org, application and screen, and get a yes first.

### 1. Menu tab for `WEB_TAB`
1. `facilio-customization.list-applications` → `appId`.
2. `facilio-customization.create-web-tab` `{"name":"<label>","tabType":"APPS","appId":<appId>,"config":"{\"widgetId\":<widgetId>}"}`. It is the widget's id, not the app's. Send `config` as a **JSON string**: the server refuses an object ("Cannot deserialize value of type `java.lang.String`"), although the action's schema says object.
3. `facilio-customization.list-web-tab-groups` `{"appId":<appId>}` → the group the user names. Two groups can have nearly the same name (*Asset* and *Assets*) in different menu layouts, and only one is the menu the user sees: pick the group whose existing tabs match that menu, and ask if it isn't clear.
4. `facilio-customization.associate-web-tab-to-group` `{"webTabGroupId":<groupId>,"webTabId":<tabId>}`. A tab in no group doesn't show.
5. If some roles can't see it: `get-role-tab-permissions`, then `update-role-tab-permissions` with the role's **whole** set plus the new tab.

### 2. Page tab for `SUMMARY_PAGE`
1. `facilio-customization.list-page-layouts` `{"moduleName":"<module>"}` (add `"appId":<appId>` for one application) → the page the record really uses. **It may not be the one marked default:** Facilio goes through the active layouts by `sequenceNumber` and uses the first that has no `criteriaId` or whose condition the record meets. So a layout such as "Default Asset Page Mobile" can come first even on the web. To cover records that match a conditional layout, add the tab to that layout too.
2. `facilio-customization.create-connected-tab` `{"pageId":<pageId>,"moduleName":"<module>","widgetName":"<widget link name>"}`. `widgetName` is the **link name**; always send it.
3. `get-page-layout` to confirm the tab is there, then open a real record: a tab saved on a layout nobody gets looks correct here and never shows.

Don't use `create-page-tab`, `create-page-section` or `create-page-widget` on a record page: the server refuses them. A Facilio playbook still suggests `create-page-widget` for this.

### 3. Tile for `DASHBOARD_WIDGET`
Connection: `facilio-analytics-dashboards`.
1. `list-all-dashboards` → `list-tabs-in-a-dashboard` → `list-sections-in-a-tab` → `sectionId`.
2. `get-widget-layouts-on-a-tab` → find a free row.
3. `add-a-connected-app-widget-to-a-section` `{"sectionId":<id>,"title":"<title>","connectedAppWidgetId":<widgetId>,"layout":{"w":12,"h":155,"x":0,"y":<free row>}}`. `w` is 6, 9 or 12; `h` and `y` are multiples of 31; `x + w` is at most 12; no overlaps.

### 4. Linking `CREATE_RECORD` / `EDIT_RECORD`
Orgs with the `CONNECTED_APP_RECORD_BUTTON` licence replace the form only with widgets linked to the button. Other orgs use the module's first widget, so an older one wins over yours. The licence can't be read here: test by opening the form.
1. `facilio-connected-apps.list-associated-connected-app-widgets` `{"moduleName":"<module>","buttonType":1}` (1 create, 2 edit).
2. If the widget isn't listed, link it to the module's Create or Edit button in Setup > Modules > the module, or with the page builder on the open form. No connection action does this.
3. If another widget is listed, name it and ask before replacing it.

### 5. Button for `CUSTOM_BUTTON`
`facilio-customization.create-custom-button` `{"moduleName":"<module>","name":"<label>","positionType":1,"buttonType":2,"config":{"actionType":"Connected App","appId":<connectedAppId>,"widgetId":<widgetId>}}`. `positionType`: 1 record page, 2 list row, 3 bulk bar, 4 top of list. **For 2, 3 and 4 also send `"viewIds":[<viewId>,…]`**, or the button never appears. More in `customization.md`.

### 6. Template and button for `PDF_TEMPLATE`
Connection: `facilio-platform`.
1. `facilio-platform.list-pdf-templates` `{"moduleName":"<module>"}` → reuse one that already fits.
2. **Setup step:** the user adds the template in Setup > PDF Templates > choose the module > Add Template, and picks the connected app and this widget. If the widget list says "No data" after changing the module, reload the page with the module already chosen.
   Don't use `facilio-platform.add-or-update-pdf-template` for a connected app: it fails every time (seen 2026-12-29), because it can't say that the template is a connected app one.
3. `list-pdf-templates` again → `templateId`.
4. To open it from the record page: `facilio-customization.create-custom-button` with `"positionType":1,"buttonType":2,"config":{"navigateTo":"Pdf","templateId":<templateId>}`.
5. `facilio-platform.preview-pdf-template` with a real record shows what the app receives.

### 7. Hook for `APP_HOOK`
1. The hook runs a Facilio function. Pick one with `facilio-customization.list-functions`, or make it with `create-function`. For the *App loaded* type it must return a Boolean.
2. **Setup step:** Setup > Connected Apps > the app > Hooks > Add Hook: a name, the hook type, the application, this widget and the function. No connection action adds the hook. An application can have one *App loaded* hook.

## Calls the page must make

Some widgets stay hidden, or do nothing, until the page calls Facilio through the host bridge (`const app = await initConnectedApp()`). The SDK does not make these calls by itself. Check them before deploying: a missing call gives no error, the widget just never appears.

| Type | Call once the app has loaded |
|------|------------------------------|
| `TOPBAR` | `app.interface.trigger('setIcon', { iconGroup: 'action', icon: 'help' })` (or `{ iconUrl }`), then `app.interface.trigger('show')`. The group and icon must be a real Facilio icon: a wrong name gives no error and shows nothing. `action` / `help` is known to work, so start with it and change it only while looking at the top bar |
| `DIALER` | `app.interface.trigger('open')`; `resize`, `setTitle`, `setBadge` as needed |
| `CREATE_RECORD`, `EDIT_RECORD` | Save the record with the data API, then `app.interface.trigger('save', { [moduleName]: record })` (*Saving from a form* below); `app.interface.trigger('cancel')` to leave. The page replaces the whole form, so without these the user is stuck |

`FORM_BACKGROUND` and `CREATE_RECORD_SIDEBAR` change the form with `app.interface.trigger('setValue', { fieldName, value })`. `fieldName` is the field's API name, not its label; check the result on the open form.

### Saving from a form

`save` must carry the saved record **under its module's API name**, with its `id`. Facilio reads `response[moduleName].id` to close the form and open the record. A bare record fails with "Trigger invoke failed." although the record was saved, so the user tries again and makes a duplicate.

```js
const record = await saveRecord(values)                       // your function; returns the saved record with its id
await app.interface.trigger('save', { workorder: record })    // the key is the module's API name
```

## Where the page finds its record

`app.context` has a different shape for each type. Don't guess: read it like this, and print it once on the real screen if a value is missing.

| Type | What `context` holds |
|------|----------------------|
| `SUMMARY_PAGE`, `RELATED_LIST`, `CUSTOM_BUTTON` on a record page | The record's own fields at the top level: `context.id`, `context.name` |
| `CREATE_RECORD`, `EDIT_RECORD` | `context.record` (the record being edited is `context.record.id`) and `context.query` |
| `CREATE_RECORD_SIDEBAR` | `{ moduleName }` |
| `PDF_TEMPLATE` | `{ template, record, … }` |
| `CUSTOM_FILTER` | `applied`, plus the list's module and view |
| `DASHBOARD_CUSTOM_FILTER` | `{ scope: 'dashboard', dashboardLink, dashboardTabId, applied }` |
| `DASHBOARD_WIDGET` | The tile's own settings, no record |
| `WEB_TAB` | `{ query }`, no record |
| `CUSTOM_BUTTON` at the top of a list, `DIALER`, `TOPBAR` | `null`, so the page must work without it |

```js
const recordId = app.context?.record?.id ?? app.context?.id ?? null
```

A lookup field such as `siteId` can arrive as an object instead of a number: send its `id` when saving.

## Filters: before you call them done

- **Publish the app first, then create the widget.** Facilio calls the **published** copy of `resolve` and `defaults`, even with `?sandbox=true`. Before that the pill and the picker open, but picking a value breaks the list ("Unable to fetch data") for anyone who tries it. Publishing is the user's step in Vibe Studio. Not published yet: finish the rest and leave the filter widget for last.
- **To match nothing on `id`, send `["0"]`, not `["-1"]`.** With `id` and operator 9, `-1` breaks the list ("Unable to fetch data"); `0` gives an empty list.
- **Wait after `facilio vibe connection enable`.** For the first several minutes `<link name>.resolve` can answer on one call and fail with "Unknown action_slug" on the next. Run it about 8 times until all pass, then test on screen.
- **Publish after changing the function.** The connection runs the published version, so `facilio vibe fn build` alone doesn't change what a live filter does.
- Test every choice in the picker, the empty one too, then clear it.

## General rules

- **Read the reply, not only the status line.** `facilio connections execute` can print `ok` while the reply says `"success": false` with an error. The step is done only when the reply has the new id.
- `widgetName` and `linkName` are needed, and the connected app must be active. A hosted app's `resourcePath` is `/<filePath>` of a deployed file; a Vibe or external app's is relative to its base URL.
- To change a widget pass its id (`--id`, or `widgetId` on the action) **with its `entityId` and its `--link-name`**. Without the id you get a duplicate; without the link name Facilio makes a new one from the widget's name, which breaks a filter whose handlers check the old one.
- Saving checks the `entityId` only for types 11, 14, 16, 17 and 18. For the others a wrong id saves without an error and the widget never shows, so check it first.
- Expected errors: "This application already has a connected app home page.", "Invalid application.", "Invalid dashboard tab.", "This dashboard tab already has a connected app custom filter.", "Invalid module.", "Invalid view.", "This view already has a connected app custom filter." The one-per-view and one-per-tab checks also count widgets of inactive apps.
- `delete-connected-app-widget` is permanent.

## Types the connection doesn't list (apps not built with Vibe)

The `set-connected-app-widget` schema lists 12 types. It leaves out `VIEW_BACKGROUND`, `HOME_PAGE`, `APP_HOOK`, `CUSTOM_FILTER`, `DASHBOARD_CUSTOM_FILTER` and `SUMMARY_HEADER_INFO`. The server accepts them, but the matching actions aren't published yet. Search first (`facilio connections search "facilio-connected-apps home page widget"`); if there is none, use Setup > Connected Apps > the app > Widgets > Add Widget.
