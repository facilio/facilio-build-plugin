# Facilio Apps SDK beta and Runtime Standards

## Contents

1. Canonical SDK
2. Initialization
3. API boundaries
4. Interface and surface compatibility
5. Live events and teardown
6. Bridge and message safety
7. Review checklist

## 1. Canonical SDK

Use the requested beta guest SDK as the review baseline:

```html
<script
  type="text/javascript"
  src="https://static.facilio.com/apps-sdk/beta/facilio_apps_sdk.min.js"
></script>
```

Load it once, before application code reads `FacilioAppSDK`. Do not transfer findings from another mutable `latest` build without reproducing them against beta.

The beta SDK selects `window.ReactNativeWebView` when present and otherwise uses `window.parent`. It exposes current-app and mobile context. Review mobile behavior against beta, not an older SDK assumption.

## 2. Initialization

Use one of these shapes:

```js
const app = await FacilioAppSDK.initSync()
startConnectedApp(app)
```

or:

```js
const app = FacilioAppSDK.init(() => startConnectedApp(app))
if (!app) showInitializationError()
```

Rules:

- Initialize exactly once at the application boundary.
- Handle `init()` returning `false` and `initSync()` rejecting.
- Do not call context getters or SDK operations until initialization completes.
- Pass the initialized `app` through explicit modules/composables/services instead of repeatedly reading unrelated globals.
- Represent initialization loading and failure in the UI.
- Do not perform SDK calls during a component render function.

Context includes current user, org, widget, app, widget context, export mode, and mobile detection. Treat context as data for behavior, not proof of authorization.

## 3. API boundaries

The SDK exposes namespaces for record APIs, requests, variables, interface actions, common operations, and live events.

- Use SDK record methods for supported CRUD and upload operations.
- Pass Facilio-relative paths to `request.invokeFacilioAPI`; do not include a Facilio domain.
- Use `request.invokeConnectorAPI` for connector-backed calls so credentials stay server-side.
- Use external API invocation only for intended, reviewed destinations.
- Check both thrown/rejected errors and resolved response objects carrying an `error` value.
- Validate response shape once at the boundary and map it into an application-owned shape.
- Handle pagination, empty data, partial records, permissions, validation errors, slow responses, and teardown during a request.
- Validate upload type and size before reading a file; expose upload progress/failure where appropriate.
- Avoid logging full records or contexts that can contain personal or tenant data.

Example boundary:

```js
async function fetchWorkOrders(app, params) {
  try {
    const response = await app.api.fetchAll('workOrder', params)
    if (response?.error) throw new Error(response.error.message || 'Unable to load work orders')
    return Array.isArray(response?.data) ? response.data : []
  } catch (error) {
    throw new Error('Failed to load work orders', { cause: error })
  }
}
```

Adapt names and response shape to the actual beta method contract; do not copy an example blindly.

## 4. Interface and surface compatibility

SDK exposure alone does not prove that every Facilio host implements an action identically.

- Establish the target surfaces: web iframe, Android WebView, iOS WKWebView, and export mode.
- Check the current Facilio runtime capability contract when available.
- Guard or provide a fallback for surface-specific navigation, scanner, download, fullscreen, analytics, and similar operations.
- Do not infer surface solely from user agent. Use SDK context for presentation branching and capability evidence for support decisions.
- For an unavailable capability, provide a disabled state, alternate action, or explicit message rather than silent failure.
- Wrap user-visible operations with a bounded application timeout/recovery path when the host may never answer. A timeout does not prove the original operation was cancelled.

## 5. Live events and teardown

- Store subscription identifiers or callbacks in the owner that created them.
- Unsubscribe when the view/app is destroyed and before replacing a subscription.
- Make repeated initialization idempotent so a remount does not double-subscribe.
- Ignore late callbacks after teardown.
- Clean up browser listeners, timers, observers, and framework roots together with SDK subscriptions.

## 6. Bridge and message safety

Prefer SDK methods. When raw `postMessage` is unavoidable:

- document the missing SDK capability
- use an explicit message schema and narrow event names
- validate `origin` and `source` where the surface supplies them
- validate payload type and required fields on every surface
- never let arbitrary messages trigger navigation, record mutation, download, or external requests
- correlate request and response IDs and remove pending entries on resolve, reject, timeout, and teardown

Do not copy beta's internal bridge assumptions into application code.

## 7. Review checklist

- SDK loaded once and before use.
- Exactly one initialization path.
- Failure, resolved-error, and slow/no-response behavior handled.
- No context access before load.
- Promises awaited, returned, or deliberately handled.
- Facilio request URLs and connector boundaries correct.
- Surface-dependent methods have capability evidence or fallback.
- Live events and pending work cleaned up.
- No secrets, sensitive logs, or unvalidated raw messages.
