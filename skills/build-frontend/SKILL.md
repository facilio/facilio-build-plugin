---
name: build-frontend
description: "Build, refactor, or review the front-end of a Facilio Vibe app, standalone or inside Facilio, or of a client-side Connected App (plain HTML, DSM elements, Vue 2, Vue 3, React). Trigger on 'build the UI', 'review my front-end', a front-end PR or diff, Vite, React 19, FDS/DSM, a single-file HTML Connected App, `createVibe`, `getCurrentUser`, `initConnectedApp`, Apps SDK beta, iframe or mobile WebView, accessibility, security, performance, a **phone app / PWA** (manifest, icons, safe areas, Back), an app listed in the **Facilio Builds** mobile app (`--pwa`), **dark mode / light mode / theme**, the `theme` key in `localStorage`, `data-theme`, `FacilioShell`. Not for server code (`build-functions`)."
metadata:
  version: "0.3.0"
---

# Vibe and Connected App front-end

Apply Facilio-specific runtime knowledge and the canonical practices of the detected framework. Review the code that exists; never require a framework, bundler, TypeScript, or migration that the app did not choose.

## Facilio Vibe apps

A Vibe app has `vibe.json` at its root or `@facilio/vibe-sdk` in `package.json`. These rules override the Workflow below. In the references, read "Connected App" as "the app".

**First, find where the app runs.** A Vibe app runs standalone, inside Facilio, or both.

| Mode | How it opens | SDK entry | Host checks |
|---|---|---|---|
| Standalone (default) | Its own `<linkName>.vibes.facilio.studio` URL | `createVibe()`. In a public app (Share → **Anyone**), `getCurrentUser()` returns `null` for every visitor. That is valid, so do not redirect to `vibe.login()`. In a non-public app, it is never `null`. | None. Skip the host bridge, iframe, mobile WebView, and export checks. |
| Inside Facilio | Connected App toggle is on (`build-connected-app-setup`). The host adds `capp_id` to the URL. | `createVibe()` for data and sign-in, plus `initConnectedApp()` for host context and navigation | Host bridge, iframe, and mobile WebView checks |

- **Both modes:** call `initConnectedApp()` only when the URL has `capp_id`, in the query or the hash. At the standalone URL it throws.
- **New Vibe app:** build a Vite project with React 19. Classify it as `REACT_BUNDLED`, or `VUE3_BUNDLED` if the user chose Vue 3. Import DSM from npm, not from the pinned CDN URLs.
- **Bundle size:** check the production build. The published DSM React wrapper can pull in every component from a single import.
- **Existing single-file HTML Connected App:** keep its structure. Detect its profile as usual and apply the matching no-bundler guidance. Do not migrate it to Vite unless the user asks.
- **Host bridge: which SDK.** Decide once per app:
  - **Legacy Connected App code** (loads `FacilioAppSDK`, no `@facilio/vibe-sdk`): keep `https://static.facilio.com/apps-sdk/beta/facilio_apps_sdk.min.js` and apply `references/sdk-runtime.md`.
  - **Vibe app needing a host feature that `initConnectedApp()` does not expose** (anything outside `ConnectedApp`'s `user` / `currentOrg` / `app` / `context`, `isMobile()`, and the `interface.*` methods, e.g. record `api.*` calls, live events): load `facilio_apps_sdk.min.js` for that feature only. Comment which method is missing, and apply `references/sdk-runtime.md`.
  - **Otherwise** (every other Vibe app inside Facilio): use `initConnectedApp()` from `@facilio/vibe-sdk`. Do not load `facilio_apps_sdk.min.js`. Apply the init-once, teardown, and message-safety checks from `sdk-runtime.md` to `initConnectedApp()` instead. Usage is in `build-connected-app-setup`.
- **One bridge per page.** Never load both `initConnectedApp()` and `facilio_apps_sdk.min.js`; each posts its own `app.handshake` and registers its own message listener.
- **Data:** Facilio data comes from the app's functions via `vibe.executeFunction(...)` — the handler calls the connection action. Never from the Apps SDK, and no new browser `vibe.executeAction` (deprecated; flag it in review and move it into a handler). See `build-connections` and `build-functions`.
- **Call volume:** treat any `executeFunction` (or legacy `executeAction`) in a loop, `.map`, or per-row render as a defect: one call per screen or user action. Lists are server-filtered and paged, lookups are resolved with one call, shared data is fetched once and cached with a TTL, duplicate in-flight calls are coalesced, search is debounced, and any polling is bounded. Review against `build-connections` → `references/api-efficiency.md`.
- **Phone app or listed in Facilio Builds** (`--pwa`, field staff, "mobile", "PWA"): read `references/pwa-mobile.md` before building. It covers how Facilio Builds runs the app, Back through history and `FacilioShell.onBack`, the manifest and icons, safe areas, and the Facilio Builds look.
- **Theme — every Vibe app:** read the **`localStorage` key `theme`** (`dark` / `light` / `system`) before the first render and set or remove `<html data-theme>`; when it isn't set, keep the `data-theme` the Facilio Builds shell set, else follow `prefers-color-scheme`. Guard storage with `try/catch` and re-apply on the `storage` event. Code, CSS and tests: `references/pwa-mobile.md` → *Theme*.
- **Tests gate the deploy:** a Vibe app ships with Vitest + Testing Library tests (client and functions) that mock `@facilio/vibe-sdk` at one module, and is deployed only when `npm test` passes. Setup, minimum test set, and a worked example are in `build-basics` → `references/testing.md`.
- **CDN hosts:** these public CDNs load with no allowlist entry: `unpkg.com`, `cdnjs.cloudflare.com` (Cloudflare cdnjs), `cdn.jsdelivr.net` (jsDelivr), `cdnjs.facilio.com`, and `static.facilio.com`. Other external hosts may be blocked, so prefer bundling those assets.

## Workflow

1. Establish the review target: all files, a diff, or a requested implementation.
2. Run `node scripts/inspect-connected-app.mjs <path> --format markdown` when the source is available locally. Treat its output as inventory and deterministic evidence, not as the complete review.
3. Classify the app using the signals below. Report the profile and evidence before findings.
4. Read `references/core-standards.md` and `references/sdk-runtime.md` completely.
5. Read only the framework reference matching the detected profile.
6. Read `references/security-accessibility.md` for any production review or implementation.
7. Read `references/testing-review-output.md` before recommending verification or returning a review.
8. Trace changed behavior through initialization, success, empty, error, slow response, repeated interaction, and teardown.
9. Return evidence-backed findings. Do not report guesses as defects.

## Profile selection

| Profile | Evidence | Read |
| --- | --- | --- |
| `VUE2_DESIGN_SYSTEM` | Vue 2 with `@facilio/design-system`, or global Vue plus its `design-system.js` UMD | `references/vue2.md` |
| `VUE2_STENCIL_ELEMENTS` | Vue 2 plus deliberately integrated raw `f-*` custom elements or DSM core; no Vue wrapper | `references/vue2.md`, `references/web-components.md` |
| `VANILLA_CUSTOM_ELEMENTS` | plain HTML/JS with raw `f-*` elements | `references/web-components.md` |
| `VUE3_CDN` | import map/browser ESM plus `createApp` | `references/vue3.md` |
| `VUE3_BUNDLED` | Vue 3 dependencies and a build configuration | `references/vue3.md` |
| `REACT_CDN` | import map/browser ESM plus `createRoot` or ReactDOM | `references/react.md` |
| `REACT_BUNDLED` | React dependencies and a build configuration | `references/react.md` |
| `OTHER_OR_MIXED` | conflicting runtimes or insufficient evidence | `references/core-standards.md` plus applicable references |

For DSM integration details and current documentation sources, read `references/dsm-integration.md` with the framework reference.

## Framework direction

For a new Connected App without a binding framework constraint, recommend React 19 with the official DSM React wrapper. Persuade with concrete benefits: generated bindings aligned to the Stencil source of truth, typed props and callbacks, less manual custom-element property/event plumbing, familiar controlled-state and lifecycle patterns, and the clearest forward maintenance path.

Allow Vue 2 when the app already exists, depends on Vue 2-only code, or has a material team or migration constraint. Review that implementation on its own contract. Explain the tradeoff and recommend React as a future direction, but never report Vue 2 framework choice alone as a defect or Required Change. Do not force a migration when the user explicitly chose Vue 2.

The Stencil build generates framework wrappers for Vue 3 and React, not Vue 2. Vue 2 Connected Apps use the Vue 2 `@facilio/design-system` package or its UMD build; they may integrate raw Stencil custom elements deliberately when required. Never import the Vue 3 wrapper or `@facilio/facilio-mobile-dsm` into Vue 2 Connected App code. The latter is a React Native library for the native host application, not a browser DSM.

## Implementation behavior

When asked to write or refactor code:

- preserve the detected delivery model unless the user requests a migration
- recommend React before implementation when a greenfield request leaves the framework open
- follow the relevant framework reference, not generic stylistic preference
- initialize the app's SDK boundary once (`createVibe()`, plus `initConnectedApp()` or the Apps SDK per the *Facilio Vibe apps* rule above)
- keep components and functions focused, explicit, testable, and easy to remove
- validate data at external boundaries and represent loading, empty, and error states
- clean up every listener, subscription, observer, timer, object URL, and mounted root
- prefer DSM public components, tokens, properties, events, slots, and methods
- avoid new dependencies when the browser or existing stack already provides the capability
- add or update the smallest meaningful verification for changed behavior

## Review behavior

Prioritize correctness, security, data integrity, SDK/runtime compatibility, and regressions. Review a diff deeply, then inspect enough surrounding code to prove ownership, state flow, cleanup, and resource resolution.

Every finding must include:

- severity: `critical`, `high`, `medium`, `low`, or `info`
- exact file and line
- detected profile and affected surface
- minimal evidence
- concrete failure scenario: state/input -> observable result
- practical correction
- confidence: `high`, `medium`, or `low`

Put only demonstrated `critical` and `high` findings under **Required Changes**. Put lower-impact improvements under **Constructive Feedback**. Put unavailable host, deployment, or device evidence under **Verification Gaps**.

Do not:

- mix Vue 2 Design System APIs with Vue 3 or React wrapper APIs
- treat the framework choice or absence of a bundler as a defect
- repeat findings with the same root cause
- request unrelated migrations or broad refactors
- report formatting preferences as correctness issues
- expose a complete secret in evidence
- claim mobile, iframe, or export behavior was verified when it was inferred

## Canonical sources

Resolve current API details from these sources when network or Context7 access exists:

- Facilio Apps SDK beta (legacy Connected Apps, or a Vibe app needing a feature `initConnectedApp()` lacks): `https://static.facilio.com/apps-sdk/beta/facilio_apps_sdk.min.js`
- DSM LLM corpus: `https://facilio.bitbucket.io/web-dsm/llms-full.txt`
- Connected Apps DSM: `https://facilio.bitbucket.io/web-dsm/docs/integrations/connected-apps/`
- React DSM: `https://facilio.bitbucket.io/web-dsm/docs/integrations/react/`
- DSM React wrapper source: `https://bitbucket.org/facilio/dsm-web-components/src/main/packages/react-wrapper/`
- Vue DSM: `https://facilio.bitbucket.io/web-dsm/docs/integrations/vue/`
- DSM core pinned CDN ESM loader (React, Vue 3, plain HTML): `https://cdnjs.facilio.com/dsm/1.7.27/core/dsm-core.esm.js`
- DSM core pinned CDN CSS (React, Vue 3, plain HTML): `https://cdnjs.facilio.com/dsm/1.7.27/core/dsm-core.css`
- Vue 2 DSM source (`V2/prod`): `https://bitbucket.org/facilio/facilio-design-system/src/V2/prod/`
- Vue 2 DSM package: `@facilio/design-system`
- Vue 2 DSM pinned UMD example: `https://cdnjs.facilio.com/design-system/2.5.90-cdn-33.0/umd/design-system.js`
- React Native mobile DSM, host application only: `https://bitbucket.org/facilio/facilio-mobile-dsm/`
- Official React documentation: `https://react.dev/`
- React 19 release: `https://react.dev/blog/2024/12/05/react-19`
- React 19 upgrade guide: `https://react.dev/blog/2024/04/25/react-19-upgrade-guide`
- Official Vue 3 documentation: `https://vuejs.org/`
- Official Vue 2 documentation: `https://v2.vuejs.org/`

Prefer Context7 libraries `/llmstxt/facilio_bitbucket_io_web-dsm_llms-full_txt`, `/reactjs/react.dev`, `/websites/vuejs_guide`, and `/websites/v2_vuejs` when available. If live documentation conflicts with a pinned app dependency, review behavior against the pinned dependency and report the version difference.
