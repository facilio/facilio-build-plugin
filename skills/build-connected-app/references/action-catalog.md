# Action catalog (as of 2026-12-04; re-discover, it grows)

## facilio-connected-apps (34 actions)
- **Apps:** `list-connected-apps`, `view-connected-app`, `create-connected-app`, `update-connected-app`, `delete-connected-app` (permanent; removes widgets and variables), `list-connected-app-modules`
- **Files (INTERNAL hosting):** `get-connected-app-file-tree`, `list-connected-app-files`, `get-connected-app-file`, `get-connected-app-file-content`, `create-connected-app-file`, `update-connected-app-file`, `delete-connected-app-file`
- **Widgets:** `set-connected-app-widget`, `get-connected-app-widget`, `view-connected-app-widget`, `list-connected-app-widgets`, `list-all-connected-app-widgets`, `list-associated-connected-app-widgets`, `export-connected-app-widget`, `delete-connected-app-widget`
- **Variables:** `set-connected-app-variable`, `get-connected-app-variable`, `list-connected-app-variables`, `delete-connected-app-variable`
- **Connectors:** `set-connected-app-connector`, `delete-connected-app-connector`
- **SAML/SSO:** `get-connected-app-saml`, `get-connected-app-saml-metadata`, `delete-connected-app-saml`
- **Release:** `can-deploy-connected-app`, `deploy-connected-app-to-sandbox`, `list-connected-app-deployments`, `publish-connected-app`


## facilio-customization — complete list (229 actions)
Source: the Actions tab at `connections.facilio.com/connections/facilio-customization/actions` (all 12 pages read on 2026-12-04). Slug form: `facilio-customization.<action>`. This replaces the partial keyword list that was here before. Grouped by topic; each action appears once. Re-read the Actions tab when the count changes.

### Modules, fields, relationships (26)
`add-form-field`, `add-summary-widget-fields`, `create-field`, `create-module`, `create-relationship`, `criteria-fields`, `delete-field`, `delete-form-field`, `delete-relationship`, `get-field`, `get-lookup-record`, `get-module`, `get-module-fields`, `get-relationship`, `list-fields`, `list-form-fields`, `list-lookup-records`, `list-modules`, `list-relationships`, `module-metadata`, `picklist`, `reorder-form-fields`, `update-field`, `update-form-field`, `update-module`, `update-relationship`

### Forms, sections, form rules, validation rules (25)
`add-section`, `create-form`, `create-form-rule`, `create-page-section`, `create-script-named-criteria`, `create-validation-rule`, `delete-form-rule`, `delete-page-section`, `delete-section`, `delete-validation-rule`, `get-form`, `get-form-rule`, `get-page-section`, `get-validation-rule`, `list-form-rules`, `list-forms`, `list-sections`, `list-validation-rules`, `reorder-page-sections`, `update-form`, `update-form-rule`, `update-page-section`, `update-section`, `update-validation-rule`, `validate-script`

### Custom buttons (5)
`create-custom-button`, `delete-custom-button`, `get-custom-button`, `list-custom-buttons`, `update-custom-button`

### Page layouts, tabs, columns, widgets (20)
`create-page-column`, `create-page-layout`, `create-page-tab`, `create-page-widget`, `delete-page-layout`, `delete-page-tab`, `delete-page-widget`, `get-page-column`, `get-page-layout`, `get-page-tab`, `get-page-tab-by-name`, `get-page-widget`, `get-widget-detail`, `list-page-layouts`, `rearrange-page-widgets`, `reorder-page-tabs`, `set-page-tab-status`, `update-page-layout`, `update-page-tab`, `update-page-widget`

### Views and view groups (10)
`create-view`, `create-view-group`, `delete-view`, `delete-view-group`, `get-view`, `get-views-in-group`, `list-view-groups`, `list-views`, `update-view`, `update-view-group`

### Navigation: web tabs, tab groups, mobile tabs, and `create-connected-tab`, which adds a tab to a record page (16)
`associate-web-tab-to-group`, `create-connected-tab`, `create-web-tab`, `create-web-tab-group`, `delete-web-tab`, `delete-web-tab-group`, `disassociate-web-tab-from-group`, `get-web-tab`, `get-web-tab-group`, `list-mobile-navigation-tabs`, `list-web-tab-groups`, `list-web-tabs`, `remove-mobile-navigation-tab`, `set-mobile-navigation-tab`, `update-web-tab`, `update-web-tab-group`

### Criteria (7)
`build-criteria`, `create-named-criteria`, `criteria-operators`, `delete-named-criteria`, `get-named-criteria`, `list-named-criteria`, `update-named-criteria`

### Functions and namespaces (11)
`create-function`, `create-function-namespace`, `delete-function`, `delete-function-namespace`, `execute-function`, `get-function`, `get-function-namespace`, `list-function-namespaces`, `list-functions`, `update-function`, `update-function-namespace`

### Variables (10)
`create-variable`, `create-variable-group`, `delete-variable`, `delete-variable-group`, `get-variable`, `get-variable-group`, `list-variable-groups`, `list-variables`, `update-variable`, `update-variable-group`

### Roles, teams, users, applications, org (20)
`add-accessible-spaces`, `create-role`, `delete-role`, `get-accessible-spaces`, `get-application`, `get-org-features`, `get-role`, `get-role-tab-permissions`, `get-team`, `get-workorder-settings`, `list-app-users`, `list-application-layouts`, `list-applications`, `list-roles`, `list-teams`, `remove-accessible-spaces`, `replace-accessible-spaces`, `update-role`, `update-role-tab-permissions`, `update-workorder-settings`

### Visitor management (22)
`connect-visitor-kiosk`, `create-visitor-kiosk`, `create-visitor-printer`, `create-visitor-type`, `delete-visitor-kiosk`, `delete-visitor-printer`, `disconnect-visitor-kiosk`, `get-visitor-kiosk`, `get-visitor-kiosk-qr`, `get-visitor-notification`, `get-visitor-printer`, `get-visitor-type`, `get-visitor-type-settings`, `list-visitor-kiosks`, `list-visitor-notifications`, `list-visitor-printers`, `list-visitor-types`, `update-visitor-kiosk`, `update-visitor-notification`, `update-visitor-printer`, `update-visitor-type`, `update-visitor-type-settings`

### Work permits (15)
`create-work-permit-checklist-category`, `create-work-permit-checklist-item`, `create-work-permit-type`, `delete-work-permit-checklist-category`, `delete-work-permit-checklist-item`, `delete-work-permit-type`, `get-work-permit-checklist-category`, `get-work-permit-checklist-item`, `get-work-permit-type`, `list-work-permit-checklist-categories`, `list-work-permit-checklist-items`, `list-work-permit-types`, `update-work-permit-checklist-category`, `update-work-permit-checklist-item`, `update-work-permit-type`

### Asset, space and ticket reference data (42)
`create-asset-category`, `create-asset-department`, `create-asset-type`, `create-space-category`, `create-ticket-category`, `create-ticket-priority`, `create-ticket-type`, `delete-asset-category`, `delete-asset-department`, `delete-asset-type`, `delete-space-category`, `delete-ticket-category`, `delete-ticket-priority`, `delete-ticket-type`, `find-asset-category-by-name`, `find-asset-department-by-name`, `find-asset-type-by-name`, `find-space-category-by-name`, `find-ticket-category-by-name`, `find-ticket-priority-by-priority`, `find-ticket-type-by-name`, `get-asset-category`, `get-asset-department`, `get-asset-type`, `get-space-category`, `get-ticket-category`, `get-ticket-priority`, `get-ticket-type`, `list-asset-categories`, `list-asset-departments`, `list-asset-types`, `list-space-categories`, `list-ticket-categories`, `list-ticket-priorities`, `list-ticket-types`, `update-asset-category`, `update-asset-department`, `update-asset-type`, `update-space-category`, `update-ticket-category`, `update-ticket-priority`, `update-ticket-type`

Narrative guidance for the important ones: `customization.md`.

Related connections that also expose connected-app actions (use only if the above lack something): `facilio-platform.add-or-update-a-custom-button-that-launches-a-connected-app-widget`, `facilio-ref-comp.*`. The `-dev` variants (`facilio-connected-apps-dev`, `facilio-platform-dev`) are development environments — don't target them unless the user asks.

Slugs are written `<connection>.<action>` and run with `facilio connections execute <slug> --params '<json>'`.

## Known gaps (2026-12-29)
No connection actions exist for: connected-app **hooks** (APP_HOOK), choosing the mobile app's **home page**, adding a **related list** to a page layout, linking a widget to the **create or edit button**, or creating the 6 types at the end of `widget-surfaces.md`. Dashboard tiles are placed with `facilio-analytics-dashboards.add-a-connected-app-widget-to-a-section`. A **connected app PDF template** is added in Setup: `facilio-platform.add-or-update-pdf-template` fails for it (`widget-surfaces.md`, step 6). Say so to the user rather than improvising raw API calls.
