---
name: build-notifications
description: "Push notifications from a Vibe app to its users' phones in the Facilio Store mobile app (formerly Facilio Builds): a function, job or webhook POSTs `/api/runtime/push/notify` on its own `VIBE_APP_URL` with user ids; image, buttons, reply and digest templates; users turn it on in Profile ▸ Notifications. Trigger on 'send a push notification', 'notify the technician', 'approve from the notification', 'notifications not arriving', `push/notify`, `VIBE_APP_URL`."
metadata:
  version: "0.3.0"
---

# Vibe push notifications (Facilio Store)

A server-side run of the app sends a notification to **its own users' phones**, through the **Facilio Store** mobile app (iOS and Android; it was called Facilio Builds before 1.0.4). There is no browser send, no web push, and no separate app per Vibe app.

```
function / job / webhook ──POST /api/runtime/push/notify──▶ vibe-server ──APNs / FCM──▶ Facilio Store on the user's phone
                                                                                          tap → opens the app at `path`
                                                                                          button → runs a function handler as that user
```

## Requirements — check these first

| Piece | Requirement | If missing |
|---|---|---|
| Users' phones | **Facilio Store 1.0.4+** (iOS or Android), signed in | Older versions get plain notifications only (no image or buttons) |
| App listing | Listed in the mobile app (`facilio vibe app update --pwa`, `build-basics`) and published | Users can't open it in Facilio Store or switch its notifications on |
| App address | On `*.vibe.facilio.com` (or another domain the function sandbox signs for) | The sandbox attaches no service token and notify answers 401; apps on `build.facilio.*` need that domain registered first |
| Server | Push credentials set up for the app's region | `notify` answers 503 `push is not configured on this server`; tell the user, fall back to realtime or email |

## How It Works

1. **Check who can receive it.** A user gets a notification only when all three hold: they can open the app (its Share setting), they have Facilio Store signed in on a phone, and they **turned notifications on for this app** in Facilio Store ▸ Profile ▸ Notifications. Everyone else is skipped silently and counted in `skipped`. For an app only used on desktop, use realtime (`build-websocket`) or email via a connection instead.
2. **Send from server code only.** In a function handler (also scheduled jobs and webhook handlers), POST to `${process.system.VIBE_APP_URL}/api/runtime/push/notify`. The sandbox attaches the run's service token (`X-Service-Token`) itself; the code holds no token. The server takes the app and channel from that address and refuses browser sessions. Load `references/notifications-basics.md` for the helper and the payload.
3. **Address users by `uid`.** `userIds` are Facilio user ids: `me.user.uid` from `vibe.getCurrentUser()`. Not CMMS people ids or org-user ids. Store the `uid` beside your own records (assignee, requester) when the user acts in the app, and notify those ids. Up to 500 per call.
4. **Pick the template.** Plain `basic` (title, body, `path`) covers most cases. `image`, `actions` (up to 3 buttons), `reply` (inline text box) and `digest` (up to 6 lines) are the rich ones. Use a `tag` per record (`wo-42`) so a newer notification replaces the older one, and `{clear: true, tag}` to remove it when it's handled. Load `references/notifications-basics.md` → *Templates*.
5. **Buttons and replies run a function as the person who tapped.** Set `handler: {function, handler}`; that handler gets `{actionId, reply, data, tag}`, with `data` as **JSON text** (declare it as a string and `JSON.parse` it). It runs in the background (up to 5 minutes) and its result goes nowhere, so it must do the work itself and can notify again. Load `references/notifications-basics.md` → *Buttons and replies*.
6. **Make `path` routes work.** A tap opens the app at `path` (for example `/work-orders/42`) inside Facilio Store. The app's router must open that screen directly on a cold start. Put the record id in the path; a plain tap carries no `data` to the page.
7. **Never fail the handler's real work over a notification.** Notify after your writes commit, wrap the call in `try/catch`, and log the result (`sent`, `skipped`, `failed`). One notify call per event, never one per user in a loop; batch the ids.

## Triggers

Use this skill for: "send a push notification", "notify the user on their phone", "phone alert when …", "notify the technician / requester / approver", "notification when a work order is assigned / approved / overdue", "daily digest notification", "approve or reject from the notification", "reply from the notification", "notification with a photo", "notification buttons", "remove the notification once it's done", "turn on notifications", "notifications not arriving", "Facilio Store notifications", "Facilio Builds notifications", `/api/runtime/push/notify`, `VIBE_APP_URL`, `template: 'actions'`, `tag`, `clear`.

**Not** for: live updates inside an open app (`build-websocket`), email or SMS (a connection, `build-connections`), notifying people who don't use Facilio Store, or showing a toast in the page.

## Security Checklist

- **Only the app's own address.** The service token names the user and org, not the app, so the server trusts the address the call is made to. Always use `process.system.VIBE_APP_URL`; never build another app's address.
- **Server-side only.** Never expose a handler that sends whatever recipients and text the browser passes. The browser says *what happened* (a record id); the function reads who to tell and what to say from your own records.
- **Public-app visitors can't be notified.** They have no `uid` (`getCurrentUser()` is `null`); only signed-in users with Facilio Store can.
- **No secrets or personal data in the text.** Titles and bodies show on the lock screen. Say "WO-42 needs your approval", not the tenant's phone number or a cost breakdown.
- **`data` is signed, not secret.** It rides inside the button token on the phone. Keep it to ids (2 KB max); look the rest up in the handler.
- **Re-check in the button handler.** The tap proves who tapped and that they can still open the app, nothing more. Check that the record is still in the state the button assumes (not already approved by someone else) and that this user may act on it.
- **`imageUrl` must be a signed link from the app's file store** (`/api/runtime/files/{id}?signedUrl=true`, fetched in the function) or the app's own host. Anything else is refused, because phones fetch the image themselves. A private app's own host needs sign-in the phone doesn't have, so use the signed link.
- **Buttons expire after 7 days.** A tap after that gets "this notification has expired"; don't promise longer.

## References

| Reference | Load when… |
|-----------|-----------|
| `references/notifications-basics.md` | Writing the notify helper, any template (basic, image, actions, reply, digest), `tag` / `clear` / `silent`, button and reply handlers, limits, and debugging "it didn't arrive" |
