# Security, Privacy, Accessibility, and Resilience

## Contents

1. Secrets and API boundaries
2. Untrusted data
3. Frame and message security
4. Browser storage and privacy
5. Accessibility
6. Resilient user experience

## 1. Secrets and API boundaries

- Never embed API keys, bearer tokens, passwords, connector credentials, private endpoints, or customer secrets in HTML, JavaScript, source maps, public build variables, fixtures, logs, or screenshots.
- Use `request.invokeConnectorAPI` so connector credentials remain server-side.
- Use the Connected Apps SDK for Facilio APIs so host context and policy are preserved.
- Redact any discovered credential in review evidence and recommend rotation when exposure is plausible.
- Treat third-party scripts as executing with the Connected App's browser privileges. Require an approved origin and reviewed need.

## 2. Untrusted data

Treat SDK records, variables, query/hash parameters, message payloads, browser storage, uploaded files, and external responses as untrusted.

- Prefer `textContent`, framework interpolation, and safe property binding.
- Block untrusted flow into `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, `new Function`, script URLs, and inline event attributes.
- If HTML rendering is a real product requirement, sanitize with the approved sanitizer and a narrow configuration before the render boundary.
- Validate URL scheme and destination before navigation, image loading, download, or external requests.
- Validate identifiers, enums, numbers, dates, and record shapes before using them.
- Do not confuse client validation with authorization; the host/backend remains authoritative.

## 3. Frame and message security

- Use SDK interface methods instead of frame escape or direct parent navigation.
- Raw message handlers must validate source/origin where available, event name, payload type, required fields, and allowed action.
- Never accept wildcard commands that map arbitrary input to SDK method names.
- Correlate request/response identifiers and dispose of pending entries on every terminal path.
- Do not weaken SDK/host checks merely to make a development harness work.

## 4. Browser storage and privacy

- Store no credential or sensitive record body in local/session storage.
- Namespace non-sensitive cache keys by Connected App and relevant org/user context.
- Clear context-sensitive cache when user/org/site changes.
- Avoid long-lived personal data in console logs, analytics events, error text, and exported HTML.
- Do not rely on third-party cookies inside an iframe or WebView.

## 5. Accessibility

- Use semantic native elements before recreating controls.
- Every control needs an accessible name, keyboard operation, and visible focus.
- Use native `disabled` where supported and communicate busy state with the documented DSM/native semantics.
- Dialogs require initial focus, focus containment where appropriate, a keyboard close path, and focus restoration.
- Associate validation messages with their fields and do not communicate state by color alone.
- Give informative images alternative text and mark decorative images accordingly.
- Preserve heading order, landmarks, reading order, and zoom.
- Respect reduced-motion preferences.
- Verify DSM composition does not remove labels or keyboard behavior from the surrounding flow.

## 6. Resilient user experience

- Show purposeful loading UI for meaningful waits.
- Distinguish an empty result from a failed request.
- Keep failure messages actionable without exposing internal or sensitive details.
- Prevent duplicate submissions while a mutation is active.
- Preserve user input when retrying a safe operation.
- Ensure touch targets, scrolling, overlays, and the virtual keyboard remain usable in mobile WebViews.
- Provide a fallback or clear unavailability message for surface-specific functionality.
