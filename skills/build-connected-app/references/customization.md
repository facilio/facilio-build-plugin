# facilio-customization — what a connected app plugs into

Connection slug `facilio-customization` (229 actions; full list in `action-catalog.md`; the notes below cover the ones a connected app touches most). Discover with `facilio connections search "facilio-customization <topic>"`.

## Custom buttons (the main entry point for connected apps)
`create-custom-button` required: `moduleName`, `name`, `positionType` (1 record summary, 2 list row, 3 bulk bar, 4 list top).
- `buttonType 1` (default): action button — `selectedFields` (update record), `formModuleName`+`formId`+`lookupFieldId` (create linked record), or `actions` (workflow actions).
- `buttonType 2` (= SHOW_WIDGET / navigation): `config` one of: Redirect URL (`actionType`,`url`), Form, Summary, or **Connected App** (`actionType: "Connected App"`, `appId`, `widgetId`).
- Scope/permissions: `appIds`, `viewIds`, `approvers` (user/role/team/field/tenant/vendor), `criteria` (FOQL WHERE; fields must exist — check `list-fields`), `enabled`.
- **A button that opens a connected app:** `buttonType 2`, any `positionType`, `config.actionType` exactly `"Connected App"`, and `config.appId` + `config.widgetId` of an **active** app and its own `CUSTOM_BUTTON` widget.
- **A button that opens a connected-app PDF:** `buttonType 2` with `"config":{"navigateTo":"Pdf","templateId":<id>}`; the template is added in Setup first (`widget-surfaces.md`, step 6).
- **A button on a list (`positionType` 2, 3 or 4) shows only on the views in `viewIds`.** Without it the button saves and never appears. Get the ids from `list-views` for the views the user names, and send them when creating the button.
- `positionType 4` (list top) takes no `criteria`.
- `update-custom-button` **replaces the whole button** — `get-custom-button` first, resend everything to keep.
- `delete-custom-button` is permanent.

## Modules and fields
`create-module`, `update-module`, `get-module`, `module-metadata`, `get-module-fields`, `list-fields`, `get-field`, `create-field`, `update-field`, `delete-field`, `create-relationship`, `list-relationships`.

## Forms and in-form logic
`create-form`, `update-form`, `list-forms`, `get-form`, `add-section`, `update-section`, `delete-section`, `list-sections`, `add-form-field`, `update-form-field`, `delete-form-field`, `list-form-fields`; form rules `create-form-rule` / `update-form-rule` / `delete-form-rule` / `get-form-rule` / `list-form-rules` (show/hide/require fields); validation rules `create-validation-rule` / … (block invalid saves with a message); `validate-script`, `criteria-fields`, `delete-named-criteria`.

## Page layouts (where summary-page widgets sit)
To show a connected app as a tab, use **`create-connected-tab`** (`pageId`, `moduleName`, `widgetName` = the widget's link name). It is the only thing that can be added to an existing record page: the server refuses `create-page-tab`, `create-page-section` and, for record pages, `create-page-widget`. The rest reads or changes what the page's template already has.

`list-application-layouts`, `list-page-layouts`, `get-page-layout`, `create-page-layout`, `update-page-layout`, `delete-page-layout`; tabs `create-page-tab` / `reorder-page-tabs` / `delete-page-tab`; sections `create-page-section` / `update-page-section` / `reorder-page-sections` / `get-page-section` / `delete-page-section`; widgets `create-page-widget` (home page layouts only), `update-page-widget`, `rearrange-page-widgets`, `get-page-widget`, `get-widget-detail`, `delete-page-widget`, `add-summary-widget-fields` (module fields on Summary tab — not via create-page-widget).

## Views
`create-view`, `update-view`, `get-view`, `list-views`, `delete-view`, `create-view-group` / `update-view-group` / `list-view-groups` / `get-views-in-group` / `delete-view-group`. View ids feed button `viewIds` and custom-filter widgets.

## Variables
`create-variable`, `update-variable`, `get-variable`, `list-variables`, `delete-variable`, and variable groups (`*-variable-group`).

## Reference data
Asset category/type/department, ticket category/priority/type (`create-/update-/get-/list-/delete-*`), `list-space-categories`, visitor printers/kiosks/notifications.

## Also relevant to connected apps
`create-web-tab` (`tabType` `APPS`, `config` the JSON string `"{\"widgetId\":<id>}"`), `create-web-tab-group`, `associate-web-tab-to-group`, `disassociate-web-tab-from-group`, `list-web-tabs`, `list-web-tab-groups` — app navigation tabs that open a connected app web-tab widget; `set-mobile-navigation-tab` / `list-mobile-navigation-tabs` for mobile; `create-function` / `execute-function` / `list-functions` — Facilio functions (namespaces via `*-function-namespace`); `list-applications`, `get-application`, `list-app-users` — application ids that widgets (TOPBAR, DIALER) and buttons (`appIds`) need; `build-criteria`, `criteria-fields`, `criteria-operators` — for button/widget criteria.
