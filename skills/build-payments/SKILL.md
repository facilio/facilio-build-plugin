---
name: build-payments
description: "Take card, UPI and wallet payments in a Vibe app — money goes to the app owner's own Stripe account, set up by the owner in the Vibe Studio Payments tab. A server function calls `VibePayments` `create / get / list / refund / redact` (@facilio/studio-functions); the page shows Stripe's own card form inline with `vibe.payments.mount(el, checkout)` (@facilio/vibe-sdk); an optional payment handler hears every status change. Trigger on 'take payments', 'accept card payments', 'add a pay button', 'checkout', 'charge the tenant', 'collect a booking fee / deposit / invoice', 'refund a payment', 'Stripe in my vibe app', 'Payment Element', 'payment status', 'erase payer data', 'UPI', 'GPay / PhonePe / Paytm', 'Google Pay', 'Apple Pay', 'amount must convert to at least 50 cents', 'store payment details', 'reference number', 'idempotency', 'double charge', 'payment attempt', 'reconcile payments', `VibePayments`, `payments.create`, `payments.redact`, `vibe.payments.mount`, `PaymentFormError`, `account_not_ready`, `payments_off`, `payments_unavailable`. NEVER hand-roll Stripe keys, Stripe.js, Checkout links or Stripe webhooks."
metadata:
  version: "0.6.0"
---

# Vibe payments

Payments are a **platform feature**, not an integration you build. The app never holds a Stripe key, never sees card data, and never receives a Stripe webhook. Three pieces, all provided:

```
function: payments.create({...})  →  { payment, checkout }
page:     vibe.payments.mount(el, checkout) → form.submit()     (Stripe's own card form, inline)
server:   Stripe → vibe-server → status → your payment handler  (optional)
```

## How It Works

1. **Check the pieces exist** — `@facilio/studio-functions` must export `VibePayments`, and the page needs `@facilio/vibe-sdk` **0.4.0 or later** (`vibe.payments.mount`). If either is missing or older, update it. After updating `@facilio/studio-functions`, rebuild the function: built WASM is frozen against its runtime. Payments also need Stripe switched on for the app: the switch in the app's **Payments tab**, or `facilio vibe payments enable stripe` (`@facilio/cli` **0.18.0+** against a server that has it; on an older CLI the command does not exist, and an older server answers 404 — use the tab). Before that, every call fails with `payments_unavailable`; if the owner later switches it off, only `payments.create` is refused (`payments_off`) and existing payments stay readable and refundable.
2. **The owner sets up Stripe, never you** — in Vibe Studio → the app → **Payments**: switch Stripe on, then **Connect with Stripe**: the owner signs in to Stripe (or signs up there) and approves Facilio's Stripe App. If Stripe still needs details, the tab shows **Continue set-up**. You must not create accounts, link accounts, enter bank details, or paste keys. App code is the same either way. **Preview needs none of this**: preview charges Facilio's shared Stripe **test** account with test cards. Production refuses (`account_not_connected` / `account_not_ready`) until the owner finishes, and works only after Publish. `facilio vibe payments status` shows where things stand and, when the live account still needs the owner, prints the Payments tab link to send them.
3. **Price on the server** — the function works out the amount from the app's own data (the booking, the invoice row). Never take an amount from the browser. Amounts are **integer minor units** (`25000` AED = AED 250.00). Stripe refuses anything worth less than about **0.50 USD** ("amount must convert to at least 50 cents"): in rupees that is about ₹45, so test with ₹50 or more, never ₹1.
4. **Design the order first** — for a real feature, load `references/building-a-payment-feature.md`: one order table (the platform keeps the payments; don't copy them), the reference number, idempotency at every layer (the platform key, the attempt number, guarded writes, refund request ids), order states with a hold deadline, a complete function and page, a reconcile job, and the test plan.
5. **Write the flow** — load `references/payments-basics.md` for the API and the short function + page + handler code: create (with `payments.idempotencyKey("booking", id, attempt)` as the key), store `payment.id` on the order, return `checkout`, mount, submit, then confirm **from the server** (`payments.get` or the handler) before marking the order paid.
6. **Test on preview with test cards** — `4242 4242 4242 4242`, any future date, any CVC; `4000 0000 0000 0002` declines; `4000 0025 0000 3155` asks for 3-D Secure. Every payment shows in the Payments tab → **Transactions**, with a **Channel** picker for preview and production.
7. **Payment methods need no code** — Stripe's form shows whatever the owner switches on in **Stripe › Settings › Payment methods** that fits the payment's currency and the payer's device: cards always; **UPI** (pay from GPay, PhonePe, Paytm) for `INR` payments by buyers in India; Google Pay / Apple Pay where the browser supports them. Never add a method in code or ask for a different integration per method. In test mode UPI shows a stand-in QR with **Simulate scan** → **Authorize payment**; no real UPI app opens. Details in `references/payments-basics.md` → *Payment methods*.

## Triggers

"take payments", "accept card payments", "accept UPI", "GPay", "Google Pay", "Apple Pay", "pay with PhonePe / Paytm", "pay button", "checkout page", "pay online", "charge the tenant / customer / visitor", "booking fee", "deposit", "pay an invoice", "collect money", "refund", "partial refund", "payment status", "did they pay", "delete the payer's data", "erasure request", "Stripe in my vibe app", "connect Stripe", "Payment Element", "card form", "3-D Secure", "test cards", `VibePayments`, `payments.create`, `payments.get`, `payments.list`, `payments.refund`, `payments.redact`, `vibe.payments.mount`, `PaymentForms`, `PaymentFormError`, `readPaymentReturn`, `VibePaymentsError`, `idempotencyKey`, `element_load_failed`, `payments_off`, `payments_unavailable`, `account_not_ready`, `account_not_connected`, `idempotency_conflict`, `refund_exceeds_paid`, `payment_open`, `redact_partial`, `invalid_request`, `unsupported_version`, `unsupported_checkout_version`.

**Not** for: receiving another system's webhooks (`build-webhooks`), calling a payment provider's own API for data such as reports (`build-connections`), or invoicing inside Facilio CMMS (`build-connections`).

## Rules that are never negotiable

- **No Stripe keys, no `stripe` npm package, no Stripe.js `<script>` of your own, no Checkout or Payment Links, no Stripe webhook endpoint.** The platform does all of it. If you catch yourself writing `sk_` or `pk_` anywhere, stop.
- **The page never decides "paid".** `onSucceeded` / `submit()` resolving `succeeded` only lets the page say "Payment received — confirming…". The order turns paid when the **server** reads status `SUCCEEDED` (`payments.get`, or the handler's re-read).
- **Never put card fields, a card number or a CVC in your own HTML or state.** The card form lives in Stripe's iframes; nothing else collects card data.
- **Refunds only from a function, behind a permission check**: compare `getCurrentUser().uid` (or `email`) with the app's own list of admins. `getCurrentUser()` has no role field. Never expose a refund handler to every user. A partial refund takes an `idempotencyKey` (`payments.idempotencyKey("refund", orderId, requestId)`), so a retry cannot refund twice.
- **The handler's args are a hint.** Anyone can run that handler with made-up args: re-read with `payments.get` before changing anything.
- **A preview payment is test money.** On an app whose preview shares the production database, never let it mark a real order paid (check `payment.channel`).
- **Confirm before anything that moves money in production** — a production refund is real money; say amount and payment first.

## Security Checklist

- Amount, currency and reference come from the server's own data, never from handler args the browser sent.
- One `idempotencyKey` per order attempt, built with `payments.idempotencyKey("order", id, attempt)` — never hand-built strings — so a retry or double click cannot charge twice.
- The handler runs as the app's public user and must finish within 60 s (the default); treat its args as a hint and re-read with `payments.get` before changing anything.
- `checkout.clientSecret` can pay that one payment only — fine to send to the payer, pointless to store or log.
- Apps with a Content-Security-Policy must allow Stripe's hosts (the exact policy is in `references/payments-basics.md` → *Content-Security-Policy*); a blocked script fails `mount` with `sdk_load_failed`, a blocked frame with `element_load_failed`.

## References

| Reference | Load when… |
|-----------|------------|
| `references/building-a-payment-feature.md` | Building a payment feature end to end: the order table and its CSV (payments stay on the platform), reference numbers, idempotency (platform keys, attempt numbers, guarded writes without unique constraints, refund request ids), order states with a hold deadline, a complete function (create, release, start/resume, confirm, handler, refund, reconcile job) and page, payment history from `list`, preview vs production data, erasure, a test plan and real pitfalls. |
| `references/payments-basics.md` | Writing or fixing any payments code: the full function / page / handler template, statuses and what each means, the handler's args and retry rules, preview vs production, refunds, redacting a payment for an erasure request, minor units per currency, the redirect-return case, CSP, and the Common Errors table. |

## Related skills

`build-functions` (authoring and building the function) · `build-frontend` (the checkout screen) · `build-db` (the orders table that stores `payment.id`) · `build-websocket` (tell the page the server confirmed the payment) · `build-basics` (Publish — production payments need it)
