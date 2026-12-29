# Push notifications — notify basics

Everything a Vibe app needs to send notifications to its users' phones through **Facilio Store** (the Facilio mobile app that lists every Vibe app; called Facilio Builds before 1.0.4).

## The notify helper (server function)

Put this in the function that sends notifications. It works the same from a browser-invoked handler, a scheduled job and a webhook handler.

```js
import StudioFunctions from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "workorders" });

/**
 * Sends one notification to up to 500 users. Never throws: the caller's own work
 * is already done and must not fail over a lost notification.
 * Returns { ok, users, devices, sent, failed, skipped } or { ok: false, error }.
 *
 * Calls the app's own address; the sandbox attaches the run's service token
 * (X-Service-Token) by itself, so there is no token in this code.
 */
async function notify(message) {
  const appUrl = process.system.VIBE_APP_URL;
  if (!appUrl) return { ok: false, error: "VIBE_APP_URL is missing: send from a function, job or webhook run" };
  try {
    const res = await fetch(`${appUrl}/api/runtime/push/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(message),
    });
    const out = await res.json().catch(() => ({}));
    return res.ok ? out : { ok: false, status: res.status, error: out.error || res.statusText };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

server.addHandler({
  name: "assign",
  description: "Assign a work order and tell the assignee",
  parameters: {
    workOrderId: { description: "Work order id", type: "number" },
  },
  execute: async (args) => {
    const id = Number(args.workOrderId);
    if (!id) throw new Error("workOrderId is required");
    // 1. Do the real work first, and read the recipient from your own data, not from the caller:
    //    e.g. the assignee's uid saved on your task row when they last used the app.
    const assigneeUid = 123; // ← from your own records
    // 2. Tell the person, after the work committed.
    const result = await notify({
      userIds: [assigneeUid],
      title: `WO-${id} assigned to you`,
      body: "Chiller 2 tripping on high discharge pressure",
      path: `/work-orders/${id}`,
      tag: `wo-${id}`,
    });
    console.log("notify", JSON.stringify(result));
    return { ok: true };
  },
});

server.execute(); // REQUIRED, and the last statement
```

Every other example below calls this `notify` helper: copy it into each function that sends.

Then `facilio vibe function build <function>` as usual (`build-functions`).

- **How it's authenticated.** `process.system.VIBE_APP_URL` is the app's own address (its preview address on a preview run). The sandbox sees a Facilio Vibe host and attaches the run's service token as `X-Service-Token`; the code never handles a token. The server takes the app and channel (preview or production) from that address, and refuses a call without a service token, so a signed-in user can't send from the browser.
- `VIBE_APP_URL` is set on function runs, scheduled job runs and webhook runs. LLM agents have none, so an agent can't notify; do it from a function.
- Always call the app's **own** `VIBE_APP_URL`. Never build another app's address: the server would treat the call as that app.
- A preview run sends real notifications to real phones, the same as production. A tap always opens the app's **production** address in Facilio Store. Test on preview with your own `uid` only.

## Who receives it

`userIds` are **Facilio user ids**, the `uid` from `vibe.getCurrentUser()`:

```ts
const me = await vibe.getCurrentUser();   // { user: { uid, email, name, … }, org: { orgId } }
me.user.uid;                              // ← the id to notify
```

They are not CMMS people ids, org-user ids (`ouid`) or record ids. Save the `uid` with your own rows when people use the app (for example `assignee_uid` on a task, `requested_by_uid` on a request) and notify those. Visitors of a public app (Share → Anyone) have no `uid` (`getCurrentUser()` is `null`), so they can't be notified.

A user in `userIds` is **skipped** (counted, no error) unless all of these hold:

| Condition | Where it's set |
|---|---|
| They can open the app | The app's Share setting in Vibe Studio |
| Facilio Store is signed in on their phone | The user signs in once |
| Notifications are on **for this app** | Facilio Store ▸ Profile ▸ Notifications |
| The phone allows notifications for Facilio Store | iOS / Android settings |

A user with two phones gets it on both. `devices` in the result counts phones, `sent` counts deliveries handed to Apple / Google.

## Turning notifications on

Each user turns notifications on for an app in **Facilio Store ▸ Profile ▸ Notifications** (one switch per app; the first one asks the phone's permission). The app doesn't need any code for this. If a user says they get nothing, ask them to switch the app on there.

## Payload fields

| Field | Type / limit | Notes |
|---|---|---|
| `userIds` | 1–500 numbers | Required. Facilio `uid`s. |
| `title` | ≤ 120 chars | Required (optional only with `silent`). |
| `body` | ≤ 1000 chars | Shown under the title; long text is cut on the lock screen. |
| `path` | starts with one `/`, ≤ 512 | Where a tap opens the app, e.g. `/work-orders/42`. Default: the app's home. |
| `tag` | ≤ 64 chars | A newer notification with the same tag **replaces** the older one on the phone. Use one per record. |
| `data` | object, ≤ 2 KB as JSON | Only reaches button / reply handlers. A plain tap does not pass it to the page. |
| `template` | `basic` (default), `image`, `actions`, `reply`, `digest` | See below. |
| `imageUrl` | `https://`, ≤ 1024 | `image`, `actions`, `reply` only. Host rules below. |
| `actions` | 1–3 buttons (`reply`: up to 2) | `{id, label, style?, opens?, path?, auth?}`. |
| `handler` | `{function, handler}` | Required when a button doesn't open the app, and for `reply`. |
| `reply` | `{label?, placeholder?}` | `reply` template only. `label` ≤ 24, `placeholder` ≤ 40. |
| `lines` | 1–6 strings, ≤ 80 each | `digest` only. |
| `summary` | ≤ 60 | `digest` only, e.g. `"4 overdue"`. |
| `priority` | `passive`, `active` (default), `timeSensitive` | `passive` arrives quietly; `timeSensitive` may break through Focus on iOS. Use it for real urgency only. |
| `sound` | `default` or `none` | |
| `silent` | `true` | No alert. Facilio Store refreshes the app's offline copy in the background. Title optional; no buttons or reply. |
| `clear` | `true` | Removes the notification with this `tag` from the users' phones. Send only `userIds` + `tag` + `clear`. |

The whole message must fit Apple's and Google's 4 KB. The server answers 400 with the reason if it doesn't; shorten `body` or `data`.

## Templates

**basic** (default):

```js
await notify({ userIds, title: 'Request received', body: 'SR-118 · Leaking tap, Level 3', path: '/requests/118', tag: 'sr-118' });
```

**image**: a large picture under the text.

```js
const img = await signedImageUrl(photoFileId);   // see "Images" below
await notify({ userIds, template: 'image', title: 'Inspection failed: Fire door 3B', body: 'Photo attached', imageUrl: img, path: '/inspections/77', tag: 'insp-77' });
```

**actions**: up to 3 buttons.

```js
const approverUid = 123; // ← the approver's uid from your own records
await notify({
  userIds: [approverUid],
  template: 'actions',
  title: 'PO-1042 needs approval',
  body: 'HVAC filters · $4,280 · Acme Supplies',
  path: '/purchase-orders/1042',
  tag: 'po-1042',
  data: { poId: 1042, approverUid },
  actions: [
    { id: 'approve', label: 'Approve' },
    { id: 'reject', label: 'Reject', style: 'destructive', auth: true },
    { id: 'open', label: 'Review', opens: true, path: '/purchase-orders/1042' },
  ],
  handler: { function: 'approvals', handler: 'onPoAction' },
});
```

- `id`: 1–32 of `a-z 0-9 _ -`, unique, not `reply`. `label` ≤ 24 chars.
- `style: 'destructive'` shows the button in red.
- `auth: true` asks the user to unlock the phone first (use it for anything that spends money or can't be undone).
- `opens: true` opens the app (at its own `path`, else the notification's) instead of running the handler.

**reply**: an inline text box, plus up to 2 buttons.

```js
await notify({
  userIds: [techUid],
  template: 'reply',
  title: 'Tenant asked about WO-42',
  body: '"Will someone come before 5pm?"',
  tag: 'wo-42-chat',
  data: { workOrderId: 42 },
  reply: { label: 'Reply', placeholder: 'Message the tenant' },
  handler: { function: 'chat', handler: 'onReply' },
});
```

**digest**: a list of short lines, for a scheduled summary.

```js
await notify({
  userIds: [managerUid],
  template: 'digest',
  title: 'Morning summary',
  summary: '4 overdue',
  lines: ['WO-12 Chiller 2 · overdue 23 h', 'WO-15 Fire alarm test · overdue 6 h', 'WO-19 UPS battery · due today', 'WO-21 Water leak · due today'],
  path: '/work-orders?filter=overdue',
  tag: 'morning-digest',
});
```

**Replace, then clear** when the work is done (for example once the PO is approved):

```js
await notify({ userIds: [approverUid], clear: true, tag: 'po-1042' });
```

Phones on a Facilio Store version older than 1.0.4 get templates as a basic notification (title, body, tap opens the app; a digest's lines go in the body), so every notification must make sense without its image or buttons. Those phones skip `silent` and `clear` (counted in `skipped`).

## Buttons and replies

A button without `opens`, or a reply, runs `handler.function` / `handler.handler` in the background **as the user who tapped**, on the same channel (preview or production) as the run that sent it. It gets four args:

| Arg | Value |
|---|---|
| `actionId` | The button's `id`, or `"reply"` |
| `reply` | The typed text (≤ 1000 chars), or `null` |
| `data` | The notify call's `data` as **JSON text**, or `null` |
| `tag` | The notification's `tag`, or `null` |

A handler only receives parameters it declares, and parameters are strings or numbers. So declare all four as strings and parse `data`:

```js
// In the "approvals" function, which also has the notify helper.
server.addHandler({
  name: "onPoAction",
  description: "Runs when Approve or Reject is tapped on a PO notification",
  parameters: {
    actionId: { description: "Button id, or 'reply'", type: "string" },
    reply: { description: "Typed reply text, or null", type: "string" },
    data: { description: "The notify call's data, as JSON text", type: "string" },
    tag: { description: "The notification's tag", type: "string" },
  },
  execute: async (args) => {
    const { poId, approverUid } = JSON.parse(args.data || "{}");
    if (!poId || !approverUid) return { ok: false };
    // Re-check the record: someone may have approved it already, or this user may no longer be the approver.
    // … callAction(…) to approve or reject in Facilio …
    const done = args.actionId === "approve" ? "approved" : "rejected";
    // Replace the notification (same tag) so the buttons go away.
    await notify({ userIds: [approverUid], title: `PO-${poId} ${done}`, tag: args.tag, path: `/purchase-orders/${poId}` });
    return { ok: true };
  },
});
```

- Missing args arrive as `null` (a `string` parameter accepts it). `data` is signed with the button, so values in it (like `approverUid`) can be trusted.
- The result goes nowhere: the button doesn't wait or show it. Report back with another notification (same `tag`), realtime, or the record itself.
- Up to 5 minutes per run. A user can tap at most 30 buttons a minute.
- The function must exist **and be built** when you notify; the notify call fails with 400 if it doesn't exist.
- A button stops working 7 days after it was sent ("this notification has expired"), or once the user can no longer open the app.

## Images

Phones download the image themselves, with no Facilio session. So `imageUrl` must be `https`, use a host name (not an IP), and be on:

- the app's file store, through a **signed link** (works for private apps), or
- the app's own address (only reachable by the phone if the app is public), or
- a host Facilio added to the server's image allowlist.

Get a signed link for an image the app stored (`build-files`) from inside the function:

```js
async function signedImageUrl(fileId) {
  const res = await fetch(`${process.system.VIBE_APP_URL}/api/runtime/files/${fileId}?signedUrl=true&ttlSeconds=900`);
  if (!res.ok) return null;                 // 415 = not an image, 501 = store can't sign
  return (await res.json()).url;            // { fileId, fileName, contentType, url, expiresAt }
}
```

The link lasts at most 15 minutes, which is enough: the phone fetches it when the notification arrives. Images only (png, jpeg, gif, webp). Send without `imageUrl` if it returns `null`.

## Limits

| Limit | Value |
|---|---|
| Users per call | 500 (more: split into calls of 500) |
| Notify calls per app | 120 a minute |
| Button / reply taps per user | 30 a minute |
| Message size | 4 KB after encoding |
| Button lifetime | 7 days |

One notify call per event with all the user ids, never one call per user. A job that alerts on many records should send one `digest` per person, not one notification per record.

## Common Errors

| Error | Cause | Fix |
|---|---|---|
| `skipped` equals the user count, `sent: 0` | Those users haven't turned notifications on for this app, can't open it, or don't use Facilio Store | Ask them to switch the app on in Facilio Store ▸ Profile ▸ Notifications; check Share |
| `devices: 0`, `skipped: 0` | The user turned it on but isn't signed in on any phone now | They sign in to Facilio Store again |
| 400 `userIds must be a non-empty list of up to 500 user ids` | Empty list, strings, or over 500 | Pass numbers (`uid`s), split big lists |
| 400 `title is required` | No title on a normal notification | Add `title` (only `silent` may omit it) |
| 400 `handler {function, handler} is required …` | A button without `opens`, or a `reply`, with no handler | Add `handler`, or make the button `opens: true` |
| 400 `handler function 'x' not found in this app` | Wrong function name, or it was never created | Use the function's name; create and build it |
| 400 `imageUrl must be on this app's own host or an allowed image host` | Image on another site | Store it in the app's files and send a signed link |
| 400 `… is larger than …` / message too big | Body, data or lines too long | Shorten; put ids in `data`, not whole records |
| 401 `send from a server function, to its own VIBE_APP_URL` | Called from the browser, or the sandbox attached no service token (an app on a domain it doesn't sign for yet, such as `build.facilio.*` before that domain is registered) | Send from a function to `process.system.VIBE_APP_URL`; for a new domain, ask the platform team to register it |
| 401 with no JSON body | The service token was rejected (expired, or for another environment) | Notify within the run; don't cache the response or reuse a token |
| 429 `more than 120 notify calls this minute` | A loop sending per record or per user | One call per event with all `userIds`; digests for batches |
| 503 `push is not configured on this server` | Push isn't set up in this region yet | Tell the user; fall back to realtime or email |
| Helper returns `VIBE_APP_URL is missing` | Not a Vibe function run (an LLM agent, or a local script) | Send from a function, job or webhook handler |
| Tap opens the app's home, not the record | The router can't open `path` on a cold start, or `path` is missing | Send `path`; make the route load its own data from the URL |
| Button tap does nothing | Handler not built, handler params not declared, or it threw | `facilio vibe function build`; declare `actionId`, `reply`, `data`, `tag` as strings; check the function's logs |
