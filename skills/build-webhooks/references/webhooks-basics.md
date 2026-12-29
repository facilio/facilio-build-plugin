# Incoming webhooks

An incoming webhook gives a Vibe app a **public URL that another system calls** — a payment provider, a code host, a BMS/IoT gateway, a form tool, anything that can send an HTTP `POST`. Each request runs **one function handler** with the request as its arguments, as the app's agent user, with no browser open, and is written to a request log. Managed entirely with `facilio vibe webhooks` (**`@facilio/cli` v0.11.0+**); the Vibe Studio **Webhooks** tab shows the same list, URLs, and logs.

```
sender ── POST ──▶ https://{linkName}.{appDomain}/api/runtime/webhooks/{name}/{token}
                     │  token check (the only auth) → runs as the app's agent user
                     ▼
                   function handler( body, headers, method, contentType, webhook )
                     ├─▶ sender gets only a verdict: 200 {"ok":true} or 4xx/5xx {"ok":false}
                     └─▶ one row in the request log  →  facilio vibe webhooks logs <name>
```

## When to reach for a webhook

| The trigger is… | Use |
|---|---|
| Something happening in **another system that can call a URL** (payment succeeded, PR merged, sensor alarm, form submitted) | **A webhook** |
| A person acting in the app | `vibe.executeFunction` (`build-functions`) |
| The clock ("every day at 9", "every 30 min") | A scheduled job (`build-jobs`) |
| Another Vibe app, a Facilio product, or an AI agent calling this app's logic | Expose it as a connection (`build-connection`) |
| A change in a system that **can't** send webhooks | Poll it from a scheduled job (`build-jobs`) |

Prefer a webhook over a polling job whenever the sender supports one: it reacts in seconds instead of every 15+ minutes, and spends no calls asking "anything new?".

## Prerequisites

1. **`@facilio/cli` v0.11.0+** — `facilio vibe webhooks --help` must exist. If not, update the CLI (`build-basics` → `references/setup.md`).
2. **The app has an agent user.** Every request runs as it. New apps get one at `app create`; an older app that predates it gets one on its next `facilio vibe deploy`. `create` refuses an app that has none.
3. **The function exists on the app.** `create` checks this. It **cannot** check the handler name — a wrong handler only shows up as a failed request.
4. **The function is built** (`facilio vibe function build <fn>`). `create` does not check this either; an unbuilt function fails on the first request.
5. **For the production URL, the app is Published** in the Vibe Studio — see *Preview vs production*.

## The URLs

```
https://{linkName}.{appDomain}/api/runtime/webhooks/{name}/{token}           ← production
https://preview-{linkName}.{appDomain}/api/runtime/webhooks/{name}/{token}   ← preview
```

- **`{name}`** — lowercase letters, digits, `-` and `_`; starts with a letter or digit; max 64 chars. **Immutable** — it is in every sender's URL. To rename, create a new webhook and delete the old one.
- **`{token}`** — 43 random URL-safe characters minted by the server. **It is the only credential**, and both URLs share it.
- **Never assemble a URL by hand.** Copy it from `create`, `get`, `rotate-token`, or the Studio's **Copy URL** menu.

## Lifecycle

```bash
# Create — maps the name to one function handler and prints both URLs
facilio vibe webhooks create stripe-events \
  --function payments \
  --handler onStripeEvent \
  --description "Stripe invoice events"

# Inspect
facilio vibe webhooks list                  # NAME / RUNS / DESCRIPTION
facilio vibe webhooks get stripe-events     # id, description, handler, both URLs (token included)

# See what arrived (newest first)
facilio vibe webhooks logs stripe-events                 # last 20 — one line each + a body preview
facilio vibe webhooks logs stripe-events --limit 50      # up to 100
facilio vibe webhooks logs stripe-events --last          # the newest request in full: headers + body
facilio vibe webhooks logs stripe-events --last --json   # the same as raw JSON — a real payload to write the handler against

# Change what it runs (partial — pass only what changes; the URL stays the same)
facilio vibe webhooks update stripe-events --handler onInvoiceEvent
facilio vibe webhooks update stripe-events --description "Stripe events → tenant invoices"

# New token → new URLs. The old URL stops working immediately; the request log is kept.
facilio vibe webhooks rotate-token stripe-events

# Remove — the URL starts answering 404 and the request log is deleted
facilio vibe webhooks delete stripe-events
```

Aliases: `webhook` (webhooks), `ls` (list), `show` (get), `rotate` (rotate-token), `rm` (delete). Every command accepts `--app <linkName>` (default: `vibe.json`'s `app`). `create` requires both `--function` and `--handler`; `update` needs at least one of `--function` / `--handler` / `--description`.

`create` prints:

```
→ Creating webhook "stripe-events" in "billing-portal"...
✓ Created "stripe-events" → payments › onStripeEvent
  Production : https://billing-portal.<app-domain>/api/runtime/webhooks/stripe-events/<token>
  Preview    : https://preview-billing-portal.<app-domain>/api/runtime/webhooks/stripe-events/<token>
  Then: paste the URL into the sender, fire a test event, run `facilio vibe webhooks logs stripe-events --last --json`.
```

## The handler contract

The request arrives as **five string args**:

| Arg | Value |
|---|---|
| `body` | The raw request body as text, exactly as sent (up to 1 MB) — what a signature check needs |
| `headers` | A **JSON string** of the request headers: keys lowercased, repeated headers joined with `, `, credential headers removed (see *Security*) |
| `method` | `POST` or `PUT` — no other method reaches the handler |
| `contentType` | The request's `Content-Type`, or `""` when absent |
| `webhook` | The webhook's name — lets one handler serve several webhooks |

- **The runtime passes only the parameters a handler declares.** A handler that reads `body` without declaring it gets `undefined` — no error, no warning. Declare every arg you read as `{ type: "string" }`.
- **`JSON.parse` it yourself** — `headers` is always a JSON string; `body` is whatever the sender sent.
- **The query string is not passed.** Everything the handler can see is in the body or the headers.
- **The return value never reaches the sender** — it only gets the verdict. Return something small; **throw** to report failure, so the sender gets `502` and retries.

### Handler template

```js
import StudioFunctions, { StudioDatabase } from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "payments" });

server.addHandler({
  name: "onStripeEvent",
  description: "Receives Stripe webhook events",
  parameters: {
    body:    { type: "string", description: "Raw request body" },
    headers: { type: "string", description: "Request headers, JSON-encoded" },
  },
  execute: async ({ body, headers }) => {
    const event = JSON.parse(body);     // a non-JSON body throws → 502, and the error is in the log
    const h = JSON.parse(headers);      // e.g. h["stripe-signature"]

    // Not an event this app handles: acknowledge it, or the sender keeps retrying.
    if (event.type !== "invoice.paid") return { ignored: event.type };

    const db = new StudioDatabase({
      userName: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      schema: process.env.SCHEMA,
    });

    // Senders retry on timeouts and non-2xx, so the same event can arrive twice.
    const seen = db.query("select 1 from webhook_events where event_id = $1", [event.id]);
    if (seen.rowCount > 0) return { duplicate: event.id };

    // ... the real work: update the app's tables, call a connection, publish a realtime event ...

    db.query(
      "insert into webhook_events (event_id, received_at) values ($1, $2)",
      [event.id, new Date().toISOString()],
    );
    return { handled: event.id };
  },
});

server.execute();
```

```bash
facilio vibe function create payments --code ./functions/payments.js --description "Stripe webhook receiver"
facilio vibe function build payments
facilio vibe webhooks create stripe-events --function payments --handler onStripeEvent
```

- `webhook_events` is an app-database table with `event_id` and `received_at` columns, created once with `facilio vibe db import` from a CSV with that header. **Functions can't run DDL** and imported tables have no defaults, so generate timestamps and ids in the handler (see `build-db`).
- **Check → work → record** gives at-least-once processing: a failure before the insert makes the retry redo the work, rather than skipping an event that never finished. The check narrows but does not close the window for two simultaneous deliveries, so keep the work itself safe to repeat — update by the provider's id instead of inserting blindly.
- **Keep the handler short.** The sender's connection stays open until the handler finishes, and many senders give up within seconds and retry. For slow work, have the handler only record the event in an app-DB table and let a scheduled job (`build-jobs`) work through the backlog.
- Run `facilio vibe function instructions` before authoring — it is the authoritative runtime contract.

### Non-JSON bodies

Form-encoded senders (`application/x-www-form-urlencoded` — e.g. Twilio, Slack slash commands) deliver the raw `key=value&…` string. The sandbox is QuickJS, not Node or a browser — don't assume Web APIs like `URLSearchParams`. This helper uses only standard JavaScript:

```js
function parseForm(body) {
  const out = {};
  for (const pair of body.split("&")) {
    if (!pair) continue;
    const i = pair.indexOf("=");
    const key = i < 0 ? pair : pair.slice(0, i);
    const value = i < 0 ? "" : pair.slice(i + 1);
    out[decodeURIComponent(key.replace(/\+/g, " "))] = decodeURIComponent(value.replace(/\+/g, " "));
  }
  return out;
}
```

Branch on `contentType` when a sender can post either format. Binary bodies (file uploads, `multipart/form-data`, protobuf) are decoded as text and do not survive intact — not a fit for a webhook.

## What the sender sees

The body is **always** `{"ok": true}` or `{"ok": false}` — handler output, error text, and function/handler names never leave the server. Debug from the log, not from the sender's delivery screen.

| Status | When | Logged? |
|---|---|---|
| `200` | The handler returned | ✅ `success` |
| `404` | Unknown app, unknown webhook name, or wrong token — deliberately indistinguishable | ❌ never, so strangers can't fill the log |
| `413` | Body over 1 MB | ✅ `failed` |
| `500` | The app has no agent user (an older app, not redeployed since) | ✅ `failed` |
| `500` | A server-side lookup failed before the webhook was identified | ❌ |
| `502` | The handler threw, the handler name isn't in the build, the function isn't built, or the function runtime errored | ✅ `failed`, with the error text |

## Preview vs production

| | Preview URL | Production URL |
|---|---|---|
| Host | `preview-{linkName}.{appDomain}` | `{linkName}.{appDomain}` |
| Runs | The latest **build** (`facilio vibe function build`) | The function as of the last **Publish** in the Studio |
| Before the first Publish | Works | Every request fails `502` |
| Realtime events it publishes | PREVIEW channel — only preview tabs see them | PROD channel |
| `channel` in the log | `preview` | `prod` |

- **One webhook backs both URLs** — one name, one token, one function/handler mapping. `update`, `rotate-token`, and `delete` change both at once.
- **Both channels share the one app database.** A request to the preview URL writes to the same tables production reads — test with the sender's sandbox/test mode, not live events.
- **Develop on the preview URL.** Point a test sender (or `curl`) at it and iterate `function update` → `function build` → resend until the log shows `success`.
- **Give the production URL to the real sender only after the user has Published** — and every later handler change reaches it only on the next Publish.
- **Renaming the handler of a live webhook:** `update --handler` switches both URLs immediately, but production won't have the new handler until the next Publish. Do it N-1, like a schema change: add the new handler beside the old one → build → the user Publishes → `update --handler <new>` → remove the old handler in a later release.

```bash
# fire a test event at the preview URL (copy the real URL from `create` / `get`)
curl -X POST "https://preview-billing-portal.<app-domain>/api/runtime/webhooks/stripe-events/<token>" \
  -H "Content-Type: application/json" \
  -d '{"id":"evt_test_1","type":"invoice.paid"}'
# → {"ok":true}
```

## Realtime from a webhook

A handler can `await events.publish(topic, payload)` (`VibeEvents` — see `build-websocket`) so open tabs update the moment the external event lands — "sensor alarm → live dashboard" with no polling. The event goes to the channel of the URL that was called: a request to the preview URL is seen only by preview tabs.

## Request log

Every request that passes the token check gets one row, written once its outcome is known:

| Field | Notes |
|---|---|
| `id`, `receivedAt`, `channel`, `method`, `contentType` | `channel` is `prod` or `preview` |
| `status`, `httpStatus`, `durationMs` | `success` / `failed`, what the sender was told, how long it took |
| `headers` | As the handler received them — credential headers are never stored |
| `body`, `bodyJson` | The first 64 KB of the body (the handler got all of it); `bodyJson` is the parsed form when the body is JSON |
| `error` | The handler or runtime error, up to 2,000 chars — **the only place it appears** |

- The **newest 200 requests per webhook** are kept; older rows are pruned as new ones arrive.
- `logs` returns 20 by default and at most 100 per call.
- `rotate-token` keeps the log; `delete` removes it.
- Wrong-token/unknown-webhook requests (the `404`s) and other HTTP methods are never logged.

## Security

- **The URL is a password.** Anyone holding it can run the handler as the app's agent user — **whatever the app's Share setting**: a Private app's webhook is still reachable by anyone with the URL. Paste it only into the sender's webhook settings; never commit it, put it in front-end code, or post it in a ticket or chat. It is not a one-time secret — `get` and the Studio re-print it.
- **Leaked? Rotate.** `rotate-token` (or Studio → **Copy URL** → **Regenerate URL…**) mints a new token and the old URL dies at once — no grace period. Then update the sender.
- **Credential headers are stripped** before the handler or the log see the request: `authorization`, `proxy-authorization`, `cookie`, `set-cookie`, `x-service-token`, `x-api-key`. A sender that proves itself **only** with one of these (e.g. a bearer secret) can't be checked in the handler — for that sender the URL token is the gate. Signature headers (`stripe-signature`, `x-hub-signature-256`, `x-slack-signature`, …) pass through.
- **Signature checks are optional hardening, and harder than usual.** The sandbox has **no `crypto`** — no `crypto.createHmac`, no Node built-ins. To verify an HMAC signature, bundle a pure-JavaScript HMAC-SHA256 implementation with the function (`facilio vibe function create/update --package package.json`) and prove it against a real signed event on the preview URL before relying on it. There is no CLI-managed secret store for functions: keep the signing secret out of the function source (`facilio vibe function get` prints it, and the deploy attaches the project source) — for example in an app-DB settings row that no handler ever returns.
- **The payload is untrusted input.** Validate its shape before acting; bind every value as a SQL parameter (`db.query(sql, [values])`); never build SQL or HTML from it.
- **The run is the app's agent user, never a person.** Anything the handler does in Facilio CMMS runs with that user's permissions — an admin must add the agent user (email in Studio → Settings → **Agent user**) to CMMS with least-privilege roles, or those calls fail. Never authorize an action on a user identity *claimed inside the payload*.

## Senders that won't work today

- **Handshakes that need a reply body** — e.g. Slack's `url_verification` challenge, or Microsoft Graph's `validationToken` echo. The response is always `{"ok":…}`; no handler can return the challenge.
- **GET-based verification** — e.g. Meta / WhatsApp `hub.challenge`. Only `POST` and `PUT` are routed.
- **Data only in the query string** — it is not passed to the handler.
- **Binary payloads** — the body is decoded as text.

Say so plainly and choose another path (usually a scheduled job that polls the source) instead of debugging a handler that cannot fix it.

## The Studio's Webhooks tab

`https://<region>.vibes.facilio.studio/apps/<appId>/webhooks` lists each webhook ("Runs *function* › *handler*") with:

- **Copy URL** → *Production URL*, *Preview URL*, or *Regenerate URL…* (rotates the token and copies the new production URL).
- **Logs** — recent requests, each expandable to its headers and body.
- **Delete** — the URL stops working and the log is removed.

**Creating a webhook or changing what it runs is CLI-only.** When a business user has to paste the URL into the other system themselves, the Studio's Copy URL menu is the easiest place to hand them to.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `facilio vibe webhooks`: unknown command | CLI older than 0.11.0 | Update `@facilio/cli` (`build-basics`) |
| `Webhook name "X" is invalid…` | Uppercase, spaces, or other characters | Lowercase letters, digits, `-`, `_`; max 64 chars |
| `--function <name> is required` / `--handler <name> is required` | `create` needs both | Pass both flags |
| `function 'x' not found in app y` | The function isn't on this app, or the wrong `--app` | `facilio vibe function list`; create the function first |
| `webhook 'x' already exists in app y` | Names are unique per app | Choose another name, or `update` the existing webhook |
| `app has no public user provisioned; redeploy the app…` | An older app that predates agent users | `facilio vibe deploy` (it provisions one), then `create` again |
| `Nothing to update — pass at least one of…` | `update` with no flags | Pass `--function`, `--handler`, or `--description` |
| Sender gets `404` and the log is empty | Wrong or stale URL — token rotated, webhook deleted, typo | Copy the current URL from `get` |
| `502`; log error `No function named "…"` | The mapped handler isn't in the build | Fix it with `update --handler`, or add the handler and rebuild |
| `502` on the production URL only | App not Published yet, or the handler exists only in the preview build | The user Publishes in the Studio |
| `502` right after `create` | Function created but never built | `facilio vibe function build <fn>` |
| Handler sees `body` / `headers` as `undefined` | Args not declared in `parameters` | Declare each arg as `{ type: "string" }`, then rebuild |
| `JSON.parse` fails on `body` | The sender posts form-encoded or plain text | Branch on `contentType`; parse form bodies (see above) |
| Sender gets `413` | Body over 1 MB | Have the sender send ids, not whole documents |
| Duplicate records / sender keeps retrying | Handler slower than the sender's timeout, or returned non-2xx for an ignored event | Dedupe on the event id; keep the handler short; return normally for ignored events |
| Auth header missing in `headers` | `authorization` / `x-api-key` are stripped | Rely on the URL token for that sender |
| `crypto is not defined` / `createHmac` fails | No Node built-ins in the sandbox | Bundle a pure-JS HMAC implementation via `--package` |
| The sender's URL verification never completes | It needs a challenge echoed back, or a GET handshake | Not supported today — see *Senders that won't work today* |
| Realtime event from the webhook never reaches the open app | A preview-URL request publishes on the PREVIEW channel | Call the URL that matches the tab you have open |
