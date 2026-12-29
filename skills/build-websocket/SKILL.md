---
name: build-websocket
description: "Real-time / streaming updates in a Vibe app over WebSocket — push live data to the browser, subscribe to server-side events, keep UI in sync without polling. Browser subscribes with `vibe.subscribe(topic, cb)` (@facilio/vibe-sdk 0.3.0+); a server function publishes with `await events.publish(topic, payload)` via `VibeEvents` from @facilio/studio-functions. Trigger on 'real-time updates in my Vibe app', 'websocket', 'push updates to the browser', 'live data feed', 'live dashboard', 'subscribe to changes', 'activity feed', 'notify other users', 'streaming job progress', `vibe.subscribe`, `VibeEvents`, `events.publish`, or any 'without refreshing / without polling' request. SHIPPED — do not build polling instead."
metadata:
  version: "1.1.0"
---

# Vibe realtime (WebSocket)

**Shipped.** Browser subscribes, a server function publishes, every subscribed browser gets it. Do **not** write a polling loop for this any more, and do not invent API beyond what is below.

Realtime reaches only browsers that have the app **open**. To reach a person's **phone** when the app is closed ("notify the technician", "alert the approver"), use push notifications: `build-notifications`.

```
function: await events.publish('posts', {...})  →  vibe-server  →  browser: vibe.subscribe('posts', cb)
```

## Requirements — check these first

| Piece | Requirement | If missing |
| :--- | :--- | :--- |
| `@facilio/vibe-sdk` | **0.3.0+** | `npm i @facilio/vibe-sdk@latest`; without it there is no `vibe.subscribe` |
| `@facilio/studio-functions` | must export `VibeEvents` | update it, then `facilio vibe function build <name>` — the built WASM is frozen against the runtime it was built with |
| Server | realtime enabled for the environment (it is Redis pub/sub) | subscribe fails with a give-up warning; `publish` returns `ok:false, error:"realtime publishing is not enabled for this run"` |

Nothing goes in `vibe.json`. There is no `facilio vibe realtime` command and no per-app enable step — subscribing connects.

## Browser side (the entire client surface)

```ts
const sub = vibe.subscribe<{ type: string; post: Post }>('posts', (evt) => {
  // evt = { topic, eventId, ts, payload }
  if (evt.payload.type === 'post.created') prependCard(evt.payload.post);
});
sub.unsubscribe();

vibe.realtimeState;                    // 'idle'|'connecting'|'open'|'reconnecting'|'closed'
vibe.onRealtimeState((s) => …);        // returns a remove-listener fn
vibe.closeRealtime();
```

- One socket per tab, all topics multiplexed, opened lazily on first `subscribe`.
- Reconnect/backoff/re-subscribe is automatic. **Never hand-roll it.**
- **There is no client publish.** No `vibe.publish`. Browser → server is `vibe.executeFunction`.
- **No `since` / seq / replay / presence / typing / SSE.** If you catch yourself writing one, it does not exist.

Always return the unsubscribe from a React effect, or re-renders stack handlers.

## Function side

```js
import StudioFunctions, { VibeEvents } from '@facilio/studio-functions';
const events = new VibeEvents();                       // takes NO arguments

// inside a handler, AFTER your own writes committed:
const sent = await events.publish('posts', { type: 'post.created', post });
// → { ok, topic, receivers, error? }
```

- **`await` it** — unlike `db.query()` it is async, and it costs ~50 ms of handler time. One publish per mutation, never inside a row loop.
- **It never throws.** Delivery failure returns `ok:false`; the handler's own work is already committed and must not be failed over a lost notification.
- **`receivers` counts server nodes, not browsers.** `0` is normal (nobody has the app open).
- Publish **after** the work succeeds — never announce a write that may still fail.

Who can publish: browser-invoked functions ✅, scheduled jobs ✅ (always `PROD` channel), `facilio vibe function run` ✅, browser ❌, **LLM agents ❌** (no publish credentials today — do the publish from a function).

## Topics

Leaf only, `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`. Dots for hierarchy: `posts`, `post.42`, `job.a91f`. **No `/`, no `*`, no spaces** — they are bus metacharacters and get a `bad_topic` error frame.

The server prepends `{env}/vibe/{appUuid}/{channel}/` itself, from the authenticated handshake (browser) or the signed run token (function). Consequences:

- Cross-app leakage is structurally impossible.
- **PREVIEW and PROD are different channels** — same leaf, two different topics. A preview tab never sees a `PROD` job's events. This is the #1 cause of "published, nothing arrived".
- **Topics are app-wide, not per-user.** Every subscriber in the app gets every event on the leaf. Never put one user's private data on a topic — especially in a PUBLIC app, where all anonymous visitors share one identity. Fetch sensitive data through `executeFunction`.

## Delivery semantics — write the client to survive these

| Reality | What the code must do |
| :--- | :--- |
| Events published while a tab is disconnected are **lost** (no backlog/replay) | treat `onRealtimeState === 'open'` as a refetch cue; that covers first connect *and* every reconnect |
| Duplicates possible across reconnect | dedupe on `eventId` |
| An event can arrive **before** the `executeFunction` that caused it returns | the apply must be idempotent, order-independent |
| Publish failure is silent to the caller | the DB stays the source of truth; realtime is a hint |

Canonical shape: `loadFeed()` on mount and on every `'open'`; events patch state in between.

## Limits

20 topics/connection · 32 KB payload (`413` above it — send ids, not blobs) · 5000 sockets/node · 25 s heartbeat · publish token valid 30 min per run. Fixed, not configurable.

## Local dev

Subscribing works locally. **The publish leg cannot be tested on a laptop** — the function sandbox's fetch is HTTPS/443/public-hosts only, so it can never reach `localhost:8080`. Exercise the full loop on a deployed preview or prod app; say this plainly instead of debugging a phantom.

## Debug order when "nothing arrives"

1. `vibe.realtimeState` — `closed` after ~30 s of never opening ⇒ realtime disabled server-side or a proxy stripped the `Upgrade` headers (the browser cannot tell you which).
2. `publish` result — `ok:false` ⇒ no credentials for the run; `ok:true, receivers:0` ⇒ nothing subscribed anywhere, usually a **channel mismatch** (preview vs prod).
3. Leaf string must match `subscribe`'s exactly — case-sensitive.
4. Handler throwing? It is caught and logged as `[vibe] realtime handler threw`, so the socket looks healthy while nothing updates.
5. Network tab frames: `hello` → `ack` → `event`. Error codes: `bad_frame`, `bad_topic`, `too_many_subscriptions` (none of them close the socket).

## Wire protocol (read-only — the SDK speaks it for you)

`wss://<app-host>/api/runtime/events`, same-origin, identity cookie.

```
→ {"t":"sub","topics":["posts"]} | {"t":"unsub","topics":[…]} | {"t":"ping"}
← {"t":"hello",…} | {"t":"ack",…} | {"t":"event","topic","eventId","ts","payload"} | {"t":"error",…} | {"t":"pong"}
```

No `pub` frame exists.

## When polling is still right

Realtime needs a function to publish. If the change happens **outside** the app (a Facilio CMMS record edited in the product, an external system's data), nothing publishes — poll a function with a cursor, or have a scheduled job detect the change and publish. If that system can send webhooks, prefer an incoming webhook whose handler publishes (`build-webhooks`) — it lands in seconds with no polling; mind that a request to the preview webhook URL publishes on the PREVIEW channel. Say which one you chose and why. A browser poll must be one cheap call at ≥ 30–60 s, back off while nothing changes, pause when the tab is hidden, and stop on unmount — helper in `build-connections` → `references/api-efficiency.md`.

## Related skills

`build-functions` (authoring/building the publisher) · `build-jobs` (publishing from a schedule) · `build-basics` (SDK install, deploy) · `build-db` (source of truth behind the events)
