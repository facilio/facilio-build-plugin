# Testing and Review Output Standards

## Contents

1. Verification by delivery model
2. SDK behavior matrix
3. Framework-specific checks
4. Surface matrix
5. Finding policy
6. Required output

## 1. Verification by delivery model

### Every app

- Parse or compile every executable source format.
- Resolve the entry file and local resource graph.
- Check cold-load script/import order.
- Exercise initialization, loading, useful data, empty data, failure, repeated action, and teardown.
- Search source and generated output for secrets and unsafe sinks.
- Check keyboard navigation and narrow layout for changed interactions.

### No-bundler HTML

- Serve through HTTP rather than relying on `file://`.
- Inspect console/network for parse, MIME, CORS, CSP, 404, and module-resolution failures.
- Verify CDN dependencies under a cold cache.
- Confirm no uncompiled JSX, TypeScript, SFC, decorator, or preprocessor syntax ships directly.
- Resolve assets from a nested path matching Facilio hosting.

### Bundled app

- Run only scripts that exist in `package.json`/documented tooling.
- Prefer the narrowest relevant lint, typecheck, unit test, and production build.
- Inspect generated HTML, JS chunks, CSS, fonts, workers, source maps, and dynamic imports.
- Test the production output through HTTP at the deployed base path.

## 2. SDK behavior matrix

Use a host harness or accurate SDK mock to cover:

- delayed successful initialization
- `init()` returning `false`
- `initSync()` rejection
- context access after load
- Promise rejection
- resolved response with `error`
- slow or never-returning host operation and UI recovery
- permission and validation errors
- mobile and export flags
- destruction during an in-flight request
- live-event subscribe/unsubscribe and remount

Mock the host/SDK boundary, not the application unit under review. Preserve real beta method and response shapes.

## 3. Framework-specific checks

### Vue 2

- Exercise new object keys, indexed array replacement, deletion, and clearing to expose reactivity mistakes.
- Verify initial watcher behavior and cleanup across destroy/keep-alive transitions.
- Verify `@facilio/design-system` package imports or cold-load Vue, its pinned UMD, the SDK, and app scripts in actual order.
- Confirm the app does not import the Vue 3 wrapper or React Native `@facilio/facilio-mobile-dsm`.
- When raw Stencil elements are deliberately required, verify `.prop`, exact custom-event naming, `event.detail`, listener teardown, and the first method call.

### Vue 3

- Prove the wrapper and app use one Vue instance.
- Exercise declared props/emits, computed state, watcher cleanup, and composable teardown.
- Test actual import map or production bundle.

### React

- Confirm a greenfield app targets React 19; for an existing React 18 app, confirm the pinned version remains within the DSM wrapper peer range.
- Confirm `createRoot`/`root.unmount()` ownership and absence of React 19-removed DOM APIs.
- Prove browser output contains executable JavaScript rather than raw JSX.
- Prove browser import maps resolve `react`, `react-dom/client`, and `react/jsx-runtime` to one React 19 version.
- Exercise generated DSM event props, `event.detail`, controlled value write-back, and aligned wrapper/core versions.
- Test effect dependency changes, cleanup, stale responses, and remount behavior.
- Use development Strict Mode when the project supports it, while distinguishing development diagnostics from production behavior.
- Prefer user-observable tests; do not introduce deprecated `react-test-renderer` for React 19.

### Custom elements

- Test primitive attributes separately from object/array properties.
- Wait for definition, dispatch documented custom events, and verify controlled value synchronization.
- Mount and teardown repeatedly to expose leaked listeners.

## 4. Surface matrix

| Surface | Minimum | Feature-dependent |
| --- | --- | --- |
| Web iframe | load, initialize, primary flow, resize, teardown | navigation, download, live events, export |
| Android WebView | primary touch flow and SDK bridge | camera, scanner, file, download, geolocation, keyboard |
| iOS WKWebView | primary touch flow and SDK bridge | camera, scanner, file, download, geolocation, keyboard |
| Export mode | deterministic render and data availability | PDF/image layout, print styles, fonts |

Use status `verified`, `source-supported`, `at risk`, `not applicable`, or `not verified`. Do not call a desktop responsive simulation a WebView verification.

## 5. Finding policy

| Severity | Meaning |
| --- | --- |
| `critical` | Exposed secret, exploitable security defect, or code that cannot load/parse in its declared production form |
| `high` | Likely production failure, data loss, broken SDK contract, or a declared surface with no viable behavior |
| `medium` | Demonstrated but conditional correctness, compatibility, accessibility, or material performance issue |
| `low` | Limited-impact maintainability or defensive improvement |
| `info` | Optional observation or a precise verification suggestion |

Required changes need deterministic source reasoning, a failing test, a reproducible sequence, or an authoritative contract mismatch. Otherwise use a verification gap or low-confidence feedback.

Framework preference is not a defect. Recommend React for greenfield work with concrete wrapper, typing, integration, and maintenance benefits. Keep React migration guidance for a justified Vue 2 app under Constructive Feedback, never Required Changes, unless the current integration demonstrates an independent critical/high failure.

## 6. Required output

Return these sections:

### Review Context

- detected profile and confidence
- bundled or no-bundler
- entry point
- SDK and DSM integration
- intended surfaces
- missing files/configuration

### Executive Assessment

Use 3-6 sentences covering safety, main risks, and verification performed.

### Required Changes

Order `critical` then `high`. Use:

```text
[high] Short title — path/to/file.js:42
Profile/surface: VUE2_DESIGN_SYSTEM; web + Android
Confidence: high
Evidence: <minimal code>
Failure scenario: <state/input> -> <observable failure>
Correction: <specific fix>
```

Write `None` when no evidenced required changes exist.

### Constructive Feedback

Include focused `medium`, `low`, and `info` findings in the same evidence-based form.

### Compatibility Assessment

Provide the four-surface status table with reasons.

### Verification Gaps

Name the missing artifact/test needed to close each gap.

### Recommended Verification

Give the smallest commands and manual matrix supported by the actual project.

### Final Decision

Choose exactly one:

- `CHANGES REQUIRED`
- `ADVISORY FINDINGS ONLY`
- `NO MATERIAL ISSUES FOUND`
- `INSUFFICIENT EVIDENCE`
