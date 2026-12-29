---
name: build-webhooks
description: "Incoming webhooks for a Vibe app — a public, token-secured URL that another system (Stripe, GitHub, Twilio, a BMS/IoT gateway, a form tool — anything that can POST) calls to run one of the app's function handlers with the request as its args, no browser open. Managed with `facilio vibe webhooks create / list / get / update / rotate-token / delete / logs` (alias `webhook`); every request is logged, and `logs <name> --last --json` returns a real payload to write the handler against. Trigger on 'receive a webhook', 'webhook URL', 'callback URL', 'let Stripe/GitHub call my app', 'when X happens in another system, do Y', 'react to an external event', 'push instead of polling', 'the sender gets 404/502', 'rotate the webhook URL', `facilio vibe webhooks`, `rotate-token`. Requires `@facilio/cli` v0.11.0+."
metadata:
  version: "0.2.0"
---

An incoming webhook is a public URL owned by the app that maps to **one function handler**. The other system POSTs to it; the handler runs as the app's agent user with the request as its args; the sender gets back only `{"ok":true|false}`; every request lands in a log. Created and changed from the CLI; the Studio **Webhooks** tab copies URLs and shows logs.

## How It Works

1. **Check the CLI** — `facilio vibe webhooks --help` needs `@facilio/cli` **v0.11.0+**. If it's missing, update the CLI yourself (`build-basics`).
2. **Confirm the sender fits** — it must deliver a plain `POST`/`PUT`. Handshakes that need a reply body (Slack `url_verification`, Microsoft Graph `validationToken`) or a GET challenge (Meta / WhatsApp) can't complete, and the query string isn't passed. If the sender needs those, say so and poll it from a scheduled job (`build-jobs`) instead.
3. **Write the handler, declaring its args** — the request arrives as five **string** args: `body` (raw text), `headers` (a JSON string), `method`, `contentType`, `webhook`. **Args the handler doesn't declare in `parameters` are silently dropped** — declare `body: { type: "string" }` (and `headers` if you read it). Return normally for events you ignore, dedupe on the provider's event id, throw only on a real failure. Then `facilio vibe function build <fn>` — `create` doesn't check the build. Load `references/webhooks-basics.md` for the template.
4. **Create it** — `facilio vibe webhooks create <name> --function <fn> --handler <h>` prints a **Production** and a **Preview** URL. The token in the last path segment is the only credential.
5. **Prove it on preview** — fire a test event at the **preview** URL (the sender's test mode, or `curl`), then `facilio vibe webhooks logs <name> --last --json` for the `status`, the `error`, and the real `bodyJson` to write against. Iterate `function update` → `build` → resend until the log shows `success`. Preview and production share one database, so use test events.
6. **Production URL = the Published build** — it fails `502` until the user Publishes in the Studio, and each later handler change reaches it only on the next Publish. Hand over the production URL for the real sender after that, in plain language: *"Here's the address to paste into Stripe's webhook settings — treat it like a password."*
7. **Debug from the log, not the sender** — the sender only ever gets the verdict. `404` with an empty log = wrong or stale URL (never logged); `502` = the handler failed, and its error text is in `logs`.

## Triggers

Use this skill for: "receive a webhook", "incoming webhook", "webhook URL / endpoint", "callback URL", "let Stripe / GitHub / Twilio / our BMS call my app", "when a payment / alarm / form submission happens, do X", "react to events from another system", "push instead of polling", "the sender gets 404 / 413 / 502", "webhook not firing", "see what the webhook received", "sample webhook payload", "rotate / regenerate the webhook URL", "the webhook URL leaked", `facilio vibe webhooks`, `facilio vibe webhook`, `webhooks create`, `webhooks logs`, `--last --json`, `rotate-token`, `/api/runtime/webhooks/`.

**Not** for: taking card payments in the app — that is built in, with no Stripe webhook to set up (`build-payments`); reacting to a click in the app (`vibe.executeFunction` → `build-functions`), work on a timer (`build-jobs`), other Vibe apps / Facilio products / AI agents calling the app's logic (`build-connection`), or calling *out* to another system (`build-connections`).

## Security Checklist

- **The URL is a password.** It works whatever the app's Share setting — a Private app's webhook is still reachable by anyone holding the URL. Never commit it, put it in front-end code, or post it in a ticket or chat. Leaked → `rotate-token`; the old URL dies at once, so update the sender right after.
- **Credential headers never reach the handler** — `authorization`, `proxy-authorization`, `x-api-key`, `cookie`, `set-cookie`, `x-service-token` are stripped. Signature headers pass through, but the sandbox has **no `crypto`**: checking an HMAC signature needs a pure-JS implementation bundled with `--package`.
- **It runs as the app's agent user, never a person.** Anything it does in Facilio CMMS needs that user granted least-privilege access in CMMS. Never authorize on an identity *claimed inside the payload*.
- **Treat the body as untrusted input** — validate its shape, bind every value as a SQL parameter.
- **Confirm the target app before `create` / `update` / `rotate-token` / `delete`** — all change live state, and `rotate-token` / `delete` break the sender immediately.

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/webhooks-basics.md` | The full `facilio vibe webhooks` lifecycle and aliases, URL anatomy, the handler contract and a complete template (dedupe, form bodies), the status codes the sender sees, preview vs production, realtime from a webhook, the request log and its limits, security (URL token, stripped headers, signatures, agent user), senders that can't work, the Studio Webhooks tab, and the error table. |

## Related

| Need | Load |
|------|------|
| Author and build the handler | `build-functions` |
| Store processed event ids or the app's own records | `build-db` |
| Write to Facilio CMMS or another app from the handler | `build-connections` |
| Push the event to open tabs live | `build-websocket` |
| Process slow work later, or poll a system that can't call you | `build-jobs` |
| Publish, the agent user, the Studio Webhooks tab | `build-basics` → `references/vibe-studio.md` |
