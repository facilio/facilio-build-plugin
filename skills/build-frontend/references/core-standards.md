# Core Connected App Engineering Standards

## Contents

1. Delivery model
2. Clean-code baseline
3. HTML and resources
4. JavaScript and asynchronous behavior
5. CSS and responsive layout
6. iframe, WebView, and export behavior
7. Dependency and configuration discipline
8. Review anti-patterns

## 1. Delivery model

Classify before changing or reviewing code. Connected Apps may be a single traditional HTML page with global scripts, an ESM/import-map page, or generated output from a bundler. Valid code in one model can be invalid in another.

- Do not introduce JSX, TypeScript, decorators, Vue SFC syntax, Sass, or bare npm imports into browser-delivered files without a compilation/resolution step.
- Do not require npm, a bundler, or a framework for a small no-bundler app.
- For bundled apps, verify generated output and chunk paths rather than approving source alone.
- Keep framework and DSM runtimes single-instance. Loading two Vue/React runtimes or registering the same custom elements twice is a correctness and performance risk.

## 2. Clean-code baseline

### Structure

- Give each function, component, or module one coherent responsibility.
- Name values for domain intent, not implementation trivia: `workOrders`, `loadWorkOrders`, `selectedSiteId`, not `data`, `doIt`, `val`.
- Keep entry files orchestration-focused. Move cohesive SDK access, mapping, validation, and presentation logic into named units when complexity warrants it.
- Prefer early returns over deeply nested conditionals.
- Replace repeated literals that carry business or platform meaning with named constants.
- Remove dead code, commented-out implementations, stale feature flags, and unused dependencies.
- Avoid premature generic utilities. Extract only when behavior is stable and reused or when a focused unit materially improves testing.

### Data flow

- Make ownership explicit. Keep one source of truth instead of mirroring the same value across props, component state, globals, and DOM state.
- Derive values instead of storing redundant state.
- Avoid mutation across module or component boundaries. Return new values unless the framework API explicitly owns mutation.
- Normalize and validate external data at the boundary. Internal code should not repeatedly guess response shapes.
- Distinguish `loading`, `empty`, `success`, `partial`, and `error`; do not overload `null` to mean every state.

### Errors

- Never use an empty `catch`, unconditional success notification, or fallback that hides a failed operation.
- Add context when rethrowing or displaying an error, but retain the original cause where supported.
- Assign one layer to display an error. Avoid duplicate toasts from SDK, service, and component layers.
- Give users a recovery action when retry is safe.
- Do not automatically retry a non-idempotent create, update, or delete operation without an idempotency strategy.

### Comments

- Explain constraints and decisions, not obvious syntax.
- Keep TODOs actionable and owned; remove vague TODOs and historical narration.
- Update or delete comments when behavior changes.

## 3. HTML and resources

- Use a valid document structure, UTF-8 charset, and responsive viewport declaration.
- Use semantic elements and native controls before generic `div` click targets.
- Load scripts in dependency order. Do not add `async` where execution order matters.
- Use `type="module"` only for browser-compatible modules and resolved specifiers.
- Ensure every local script, stylesheet, image, font, worker, and module exists with matching case.
- Resolve relative resources from the deployed entry file, not a local development server root.
- Match widget `resourcePath` to a real entry file when bindings are available.
- Avoid inline handlers and large inline scripts when separation improves safety and maintenance; a small self-contained page need not be fragmented artificially.
- Do not leak application names into globals. Prefer modules or one explicit namespace for classic scripts.

## 4. JavaScript and asynchronous behavior

- Use `const` by default and `let` only for reassignment. Never introduce `var` in modern code unless maintaining a constrained legacy block.
- Use strict equality and explicit coercion at boundaries.
- Prefer small pure transformations over loops that combine fetching, mutation, rendering, and logging.
- Await, return, or deliberately detach every Promise. A detached Promise must handle its own failure.
- Prevent stale responses from overwriting newer selections by using request identity, cancellation, or sequence checks.
- Disable or deduplicate repeated destructive submissions.
- Bound user-visible waiting. A bridge or network call must not leave an endless spinner.
- Clean up global listeners, live subscriptions, observers, intervals, timeouts, object URLs, and framework roots.
- Avoid expensive work in render paths and high-frequency handlers; debounce input-driven requests where appropriate.

## 5. CSS and responsive layout

- Use DSM tokens and supported custom properties for color, spacing, typography, radius, shadow, and z-index.
- Avoid styling DSM shadow internals or depending on undocumented generated markup.
- Prefer layout systems that respond to the host container. Avoid fixed desktop widths and brittle `100vh` assumptions inside an iframe.
- Keep selectors shallow and component-owned. Avoid global tag overrides and escalating `!important` chains.
- Represent states with classes or attributes rather than repeated inline style mutation.
- Preserve visible focus and reduced-motion preferences.
- Test overflow, long text, loading placeholders, narrow widths, and virtual-keyboard resize.

## 6. iframe, WebView, and export behavior

- Use SDK interface methods instead of `window.top`, `parent.location`, or frame navigation.
- Do not assume cookies, popups, downloads, clipboard, camera, file selection, geolocation, or storage behave identically across web, Android, and iOS.
- Namespace non-secret storage by Connected App and relevant org/user context.
- Handle touch, safe areas, narrow layouts, orientation changes, and virtual keyboards.
- Keep export rendering deterministic. Do not require interaction, live animation, or a WebView-only capability to produce export content.
- Treat a desktop mobile viewport as layout evidence only, not proof of native bridge behavior.

## 7. Dependency and configuration discipline

- Prefer platform and DSM capabilities over new libraries.
- Pin supported dependency/CDN versions where a pinned asset exists.
- Load external assets only over HTTPS from approved origins.
- For bundled apps, commit the lockfile with dependency changes and inspect production bundle impact.
- Keep environment-specific URLs and identifiers in explicit configuration, not scattered literals.
- Never put secrets in HTML, JavaScript, source maps, build-time public variables, or repository configuration.

## 8. Review anti-patterns

- Recommending a rewrite because a reviewer prefers another framework.
- Treating every function-length or file-length threshold as a defect without a concrete maintenance failure.
- Demanding abstraction before reuse or stability exists.
- Flagging all numeric/string literals as tenant-specific identifiers.
- Calling every CDN a security blocker without policy or threat evidence.
- Confusing lint/style preferences with runtime correctness.
- Approving generated output without tracing its source and deployment path.
