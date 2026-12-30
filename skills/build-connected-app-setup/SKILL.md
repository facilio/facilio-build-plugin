---
name: build-connected-app-setup
description: "Integrate a Vibe app AS a Facilio Connected App — run your deployed Vibe app natively INSIDE Facilio products (an app tile, embedded page, or product surface) instead of only at its standalone *.vibes.facilio.studio URL. Register it with `facilio vibe app connect` or the Vibe Studio toggle (Extensions → Connected App); it is IRREVERSIBLE once turned on. Trigger on 'make my vibe app a connected app', 'run my app inside Facilio', 'surface/register my vibe app in Facilio', 'ship my app as a Facilio integration', 'embed my vibe app in the Facilio product'."
metadata:
  version: "0.3.0"
---

> **Available today** from the CLI (`facilio vibe app connect`) or the **Vibe Studio → Extensions → Connected App** toggle ("Run this app natively inside Facilio"). Both do the same thing, and it is **irreversible — "can't be turned off once enabled."**

## What this will cover

By default a deployed Vibe app lives at its own `<linkName>.vibes.facilio.studio` URL. **Connected App integration** brings that app *into Facilio itself* — it runs natively inside the Facilio product (an app tile / launcher entry, an embedded page, or a product surface), in Facilio's context (signed-in user, org, and — where relevant — the current record/module), rather than being a standalone site users navigate to separately.

It reuses the Vibe building blocks (functions, DB, connections) unchanged — only the *surface* changes: the same app, now reachable from within Facilio.

## How to enable it

1. **Register it first** — right after `facilio vibe app create` and before any code, `facilio vibe app connect`; it needs no deploy. For an app that already exists, run it now. The Vibe Studio does the same: open the app → **Extensions → Connected App → enable**. **This is irreversible**, so confirm the user means it, and the right app, first. If it says the Preview Environment is disabled, an admin picks one in Facilio Setup > Preview Environment, then run it again. If it fails, stop and tell the user before building.
2. **Build and deploy the app normally** with the CLI (`build-basics`), and make it Connected-App-ready: keep every page **URL-addressable** (deep-linkable routes, or hash routing) so a Facilio surface can point at one page; read identity from `getCurrentUser()`; style with FDS so it looks native inside Facilio. Run `build-frontend` over the front-end for the iframe and mobile WebView checks. Its *Facilio Vibe apps* section covers the `initConnectedApp()` host bridge.

   **Host bridge** (`@facilio/vibe-sdk`, checked in 0.3.3):
   ```ts
   import { initConnectedApp } from '@facilio/vibe-sdk';
   const inFacilio = /[?&#]capp_id=/.test(location.search + location.hash);
   if (inFacilio) {                                     // standalone URL: skip the host bridge
     const app = await initConnectedApp();              // resolves after the host handshake
     const { user, currentOrg, context } = app;         // context sent by the Facilio host
     await app.interface.openSummary({ module, id });   // host navigation: navigateTo, openListView, openForm, notify, …
     if (app.isMobile()) { /* running in the mobile WebView */ }
   }
   ```
   - It reads `origin` and `capp_id` from the URL that the Facilio host sets. At the standalone `*.vibes.facilio.studio` URL they are missing and it throws, so call it only when the app runs inside Facilio.
   - Call it once per page load. It has no teardown method, and each call adds another message listener.
   - `context` has a different shape on each Facilio screen, and a create or edit form must send the saved record back under its module name. See *Where the page finds its record* and *Saving from a form* in `build-connected-app` → `references/widget-surfaces.md`.
3. **Place it on a Facilio screen** — `facilio vibe app widget create "<name>" --type <type> --entity-id <id> --resource-path "<route>"`; `facilio vibe app widget list` to check. Load the `build-connected-app` skill first: it says which type and id each screen needs, and adds the Facilio side such as a custom button.

> **Always use the `build-connected-app` skill for placement.** Never run `create-connected-app` for a Vibe app: `app connect` already registers it, and a second one is a duplicate.

## Related

- Choose the Facilio surface, and add buttons or layout around the app → `build-connected-app`.
- Filter a list view or dashboard tab with the app (`custom_filter` / `dashboard_custom_filter` widgets) → `build-custom-filter`.
- Expose the app's *logic* (handlers as callable actions) rather than its UI → `build-connection`.
- Create, build and deploy the app itself → `build-basics`.

## Triggers

Use this skill for: "vibe app as a connected app", "make my app a Facilio connected app", "surface/register my vibe app inside Facilio", "embed my vibe app in the Facilio product", "ship my app as a Facilio integration", or bringing a deployed Vibe app into Facilio's UI.
