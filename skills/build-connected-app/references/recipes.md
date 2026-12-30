# Recipes

All commands: `facilio connections execute <slug> --params '<json>'` (discover schema first).

## A. Hosted app opened by a custom button on work orders
1. `facilio-connected-apps.create-connected-app` `{"name":"WO Helper","hostingType":1,"appType":1}` → note `connectedAppId`.
2. `create-connected-app-file` index.html (`"contentType":"text/html"`, `rawContent`) under the root folder id from `get-connected-app-file-tree`.
3. `list-connected-app-modules` → confirm `workorder`.
4. `set-connected-app-widget` `{"connectedAppId":<id>,"widgetName":"WO Helper","linkName":"wohelper","entityType":9,"resourcePath":"/index.html"}` → note `widgetId`.
5. `facilio-customization.create-custom-button` `{"moduleName":"workorder","name":"Open Helper","positionType":1,"buttonType":2,"config":{"actionType":"Connected App","appId":<id>,"widgetId":<widgetId>}}`.
6. `can-deploy-connected-app` → `deploy-connected-app-to-sandbox` → user tests → on their go-ahead `publish-connected-app`.

## B. Tab on a record page
1. `list-connected-app-modules` → module id.
2. `set-connected-app-widget` `{"connectedAppId":<id>,"widgetName":"Asset Insights","linkName":"assetinsights","entityType":2,"entityId":<moduleId>,"resourcePath":"/index.html"}`.
3. Add the tab to the page: *Page tab for `SUMMARY_PAGE`* in `widget-surfaces.md`. The widget doesn't show without it.

## C. External app (you serve it)
`create-connected-app` `{"name":"…","hostingType":2,"sandBoxBaseUrl":"https://…","productionBaseUrl":"https://…"}`; skip the file steps; bind widgets; no sandbox deploy needed for files — change URLs with `update-connected-app`.

## D. App needs an external service
Link the connection (`facilio connections link <slug>`), then `set-connected-app-connector` `{"connectedAppId":…,"connectorId":…}`. Secrets via `set-connected-app-variable` with `visibility` set deliberately.

## E. Vibe app opened by a custom button on work orders
1. `facilio vibe app create`, then `facilio vibe app connect` before any code (one-way, so confirm first).
2. `facilio-connected-apps.list-connected-apps` → find the app by link name and note `connectedAppId`. Not listed → the connection is in another org: stop (see *Same-org check* in `SKILL.md`). Then build the app and run `facilio vibe deploy`.
3. `facilio vibe app widget create "WO Helper" --type custom_button --resource-path "/#/helper" --link-name wohelper` → note the widget `id`. `facilio vibe app widget list` shows it again.
4. `facilio-customization.create-custom-button` `{"moduleName":"workorder","name":"Open Helper","positionType":1,"buttonType":2,"config":{"actionType":"Connected App","appId":<connectedAppId>,"widgetId":<id>}}`.
   On a list instead of a record page: `positionType` 2, 3 or 4 plus `"viewIds":[<viewId>,…]` from `facilio-customization.list-views`.
5. User tests it, and publishes from Vibe Studio or the Facilio Build page. If the app was registered in the live org, Facilio opens the production URL there: publish first, or check the preview copy with `?sandbox=true` (step 7 of the Vibe workflow in `SKILL.md`).

## F. Vibe app as a tab on the asset page
1. Create, connect, same-org check, build and `deploy`, as in E steps 1 and 2.
2. `facilio-connected-apps.list-connected-app-modules` → asset module id.
3. `facilio vibe app widget create "Asset Insights" --type summary_page --entity-id <moduleId> --resource-path "/#/asset" --link-name assetinsights`.
4. `facilio-customization.list-page-layouts` `{"moduleName":"asset","appId":<appId>}` → the page the record really uses: the first by `sequenceNumber` that has no condition or whose condition it meets, which may not be the default one.
5. `facilio-customization.create-connected-tab` `{"pageId":<pageId>,"moduleName":"asset","widgetName":"assetinsights"}`. `widgetName` is the widget's **link name**. Without this step the tab doesn't show.
6. In the app, read the current record from the host bridge (`initConnectedApp()` → `context.id`; the record's fields are at the top level on a tab), not from the URL. Other types differ: *Where the page finds its record* in `widget-surfaces.md`.

## G. Vibe app as a page in the menu
1. Create, connect, same-org check, build and `deploy`, as in E steps 1 and 2.
2. `facilio vibe app widget create "SLA Scorecard" --type web_tab --resource-path "/#/scorecard" --link-name slascorecard` (no `--entity-id`) → widget `id`.
3. Create the tab and put it in a group: *Menu tab for `WEB_TAB`* in `widget-surfaces.md`.
