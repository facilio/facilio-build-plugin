# Payments basics

Everything needed to take a payment (card, UPI or wallet) in a Vibe app, end to end. The example is a meeting-room booking paid by card; swap the `bookings` table for your own orders table.

## The pieces

| Piece | Where | What it does |
|-------|-------|--------------|
| **Payments tab** | Vibe Studio → the app → Payments | The owner switches Stripe on, then **Connect with Stripe** (sign in to Stripe, or sign up there, and approve Facilio's Stripe App). The gear **Settings** tab holds the optional **payment handler** (**Function** + **Handler**, then Save). **Transactions** lists every payment, with a **Channel** picker for preview and production. |
| **`facilio vibe payments`** | CLI **0.18.0+**, inside the app folder (or `--app <linkName>`) | `status`, `enable <provider>` / `disable <provider>`, `hook set --function <fn> --handler <h>` / `hook clear`, `list [--channel preview] [--provider P] [--reference R] [--limit N] [--offset N] [--json]` (id, reference, status, date; never amounts). Everything the tab does except linking or creating the live account, which only the owner can do, in the tab. On an older CLI, use the tab. |
| **`VibePayments`** | `@facilio/studio-functions`, in a function | `create`, `get`, `list`, `refund`, `redact`. Talks to vibe-server; the host attaches the run's payments token, so there is no key or token for you to read or pass on. |
| **`vibe.payments.mount`** | `@facilio/vibe-sdk`, in the page | `vibe.payments` is a `PaymentForms`. `mount` loads Stripe.js from Stripe and shows Stripe's card form inline. `form.submit()` confirms the payment. |
| **Payment handler** | a handler in one of the app's functions | Optional. Runs on every status change, so the app can mark an order paid even if the payer closed the tab. |

Money goes to the **owner's own Stripe account**. Facilio never holds it.

## Preview and production

| | Preview (`preview-<app>…` URL, `facilio vibe function run`) | Production (after Publish) |
|---|---|---|
| Stripe account | Facilio's shared **test** account | The owner's own account |
| Cards | Stripe test cards only | Real cards |
| Needs owner set-up | No — only Stripe switched on (`facilio vibe payments enable stripe`, or the Payments tab) | Yes — refused with `account_not_connected` / `account_not_ready` until the owner links an account or finishes onboarding |
| Payments list | Payments tab → Transactions, Channel Preview; `facilio vibe payments list --channel preview` | Payments tab → Transactions, Channel Production; `facilio vibe payments list` |

Preview and production **payments** never mix: each run's token names its channel, so a preview function cannot see or refund a production payment. Your app's **data** may mix, though: on an app without its own project, preview functions write to the production database. So a preview payment (free test card) must never mark a real order paid:

- Keep test orders apart from real ones, or check `payment.channel === "prod"` before treating money as received.
- On such an app, only the app's creator or an org admin can create, refund or redact payments in a preview run. Anyone else — another org member, an anonymous visitor, the payment handler, a webhook — can only `get` and `list` (with `checkout: null`, so no form to show) and gets `payments_read_only` on everything else. The same applies to `facilio vibe function run` against production: `--prod`, or any run on an older app without a preview. Test the payment flow on preview signed in as the creator.

Test cards: `4242 4242 4242 4242` succeeds · `4000 0000 0000 0002` is declined · `4000 0025 0000 3155` asks for 3-D Secure (approve it in the pop-up). Any future expiry, any CVC, any postcode.

## Payment methods

The app writes one flow; Stripe's form decides which methods to offer. There is no per-method code, and the payment object does not say which method was used (look in the Stripe dashboard when you need to know).

| Method | Shows when | Notes |
|--------|-----------|-------|
| Cards | Always | 3-D Secure may open the bank's page; `submit()` handles it |
| **UPI** (GPay, PhonePe, Paytm…) | The owner switched UPI on in Stripe › Settings › Payment methods, the payment is in `INR`, and the payer is in India | Phone: opens the payer's UPI app, then comes back to the `mount` option `returnUrl` (default: the current page; handle it with `readPaymentReturn` + `confirm`). Laptop: a QR code to scan. The payer has 5 minutes. ₹1–₹1,00,000 per payment by Stripe's rules, but the 0.50 USD minimum below still applies. Refunds settle in the background (up to 7 business days; within 60 days of the payment). Test mode: a stand-in QR with **Simulate scan** → **Authorize payment** |
| Google Pay / Apple Pay | Switched on in Stripe and the browser supports it | Inside an `<iframe>` (for example an app embedded in Facilio) the frame must allow `payment *`, which the host page controls, not the app |

If a method the owner expects does not show: check it is switched on in Stripe (in **test** mode for preview), the currency fits, and the payer's country fits. UPI is only for payers in India; elsewhere the same form shows cards.

## Amounts are integer minor units

| Currency | `amountMinor` for 250 | Note |
|----------|----------------------|------|
| AED, USD, GBP, EUR, INR, AUD, SGD | `25000` | 2 decimals |
| JPY, KRW, VND | `250` | no decimals |
| UGX, ISK | `25000` | Stripe takes these with 2 decimals, although the currency has none |
| BHD, KWD, OMR, JOD | `250000` | 3 decimals |

`amountMinor` must be a positive whole number up to 9,999,999,999; `12.5` or anything larger is refused with `invalid_amount`. Keep money as integers in the database too (`amount_minor bigint`).

**Smallest payment:** Stripe refuses a payment worth less than about **0.50 USD** in the account's settlement currency, with "Amount must convert to at least 50 cents". `₹1` or `₹2` fails; `₹50` is safe. If your order holds a slot or stock before the payment starts, release it when `payments.create` throws, or the hold stays with no payment to expire it.

## Statuses

| Status | Means | Final? |
|--------|-------|--------|
| `OPEN` | Created; the payer has not paid yet | no |
| `PROCESSING` | Submitted; the provider has not settled it yet (some bank methods) | no |
| `SUCCEEDED` | **Paid.** The only status that means "deliver the goods" | until refunded |
| `FAILED` | The provider refused it (the create call failed for good) | almost — see below |
| `EXPIRED` | Nobody paid before `expiresAt`; the platform cancelled it | almost — see below |
| `PARTIALLY_REFUNDED` | Paid, then part refunded (`amountRefundedMinor`) | no |
| `REFUNDED` | Paid, then fully refunded | yes |

`EXPIRED` and `FAILED` are not strictly final: if the payer paid at the very moment the platform cancelled, the money is recorded and the payment moves on to `SUCCEEDED`. Always handle `SUCCEEDED`, whatever status came before, and don't delete an order or re-sell its slot only because its payment expired.

A declined card does **not** fail the payment: it stays `OPEN` and the payer can try another card in the same form. `disputed: true` means the payer opened a chargeback; the owner handles it in Stripe.

## Function

```js
import StudioFunctions, { StudioDatabase, VibePayments, VibePaymentsError, getCurrentUser } from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "bookings" });
const payments = new VibePayments();

function db() {
  return new StudioDatabase({
    userName: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    schema: process.env.SCHEMA,
  });
}

const HOURLY_RATE_MINOR = 12500; // AED 125.00 an hour — the server owns the price

server.addHandler({
  name: "startPayment",
  description: "Start (or resume) the card payment for a booking",
  parameters: { bookingId: { type: "number" } },
  execute: async ({ bookingId }) => {
    const { rows } = db().query(
      "select id, hours, status, payment_id, attempt from bookings where id = $1",
      [bookingId],
    );
    const booking = rows[0];
    if (!booking) throw new Error("booking not found");
    if (booking.status === "paid") return { alreadyPaid: true };

    // Resume an open payment instead of starting a second one.
    if (booking.payment_id) {
      const { payment, checkout } = await payments.get({ paymentId: booking.payment_id, withCheckout: true });
      if (payment.status === "SUCCEEDED") return { alreadyPaid: true };
      if (payment.status === "PROCESSING") return { processing: true };   // the bank has it; no new form
      if (checkout) return { checkout };                                   // OPEN: show the same payment again
    }

    const attempt = (booking.attempt || 0) + 1;
    const { payment, checkout } = await payments.create({
      reference: `booking-${booking.id}`,
      amountMinor: booking.hours * HOURLY_RATE_MINOR,
      currency: "AED",
      description: `Meeting room, ${booking.hours} h`,
      idempotencyKey: payments.idempotencyKey("booking", booking.id, attempt), // a retry of THIS attempt never charges twice
      metadata: { bookingId: String(booking.id) },
    });
    db().query(
      "update bookings set payment_id = $1, attempt = $2, status = 'awaiting_payment' where id = $3",
      [payment.id, attempt, booking.id],
    );
    return { checkout };
  },
});

// The page calls this after submit() resolves, and the handler below does the same work.
// The server's own read is what marks the booking paid.
server.addHandler({
  name: "confirm",
  description: "Re-read a booking's payment and mark it paid when it has succeeded",
  parameters: { bookingId: { type: "number" } },
  execute: async ({ bookingId }) => {
    const { rows } = db().query("select payment_id from bookings where id = $1", [bookingId]);
    if (!rows[0] || !rows[0].payment_id) return { status: "none" };
    return applyPayment(rows[0].payment_id);
  },
});

// Payment handler: `facilio vibe payments hook set --function bookings --handler onPayment` (or set it in the Payments tab → gear Settings).
// Args arrive as plain strings / numbers and only if declared here.
server.addHandler({
  name: "onPayment",
  description: "Told by the platform about every payment status change",
  parameters: {
    paymentId: { type: "string" },
    status:    { type: "string" },
    reference: { type: "string" },
    seq:       { type: "number" },
  },
  execute: async ({ paymentId }) => applyPayment(paymentId),
});

// Idempotent: safe to run twice, in any order, from either path.
async function applyPayment(paymentId) {
  const { payment } = await payments.get({ paymentId });   // the read, not the event, decides
  if (payment.status === "SUCCEEDED") {
    db().query(
      "update bookings set status = 'paid', paid_at = now() where payment_id = $1 and status <> 'paid'",
      [payment.id],
    );
  } else if (payment.status === "REFUNDED") {
    db().query("update bookings set status = 'refunded' where payment_id = $1", [payment.id]);
  } else if (payment.status === "EXPIRED" || payment.status === "FAILED") {
    db().query(
      "update bookings set status = 'unpaid' where payment_id = $1 and status = 'awaiting_payment'",
      [payment.id],
    );
  }
  return { status: payment.status };
}

server.addHandler({
  name: "refund",
  description: "Refund a paid booking (admins only)",
  // requestId: made once per refund click on the page (crypto.randomUUID()) and sent again
  // on a retry, so a retried partial refund returns the first one instead of refunding twice.
  parameters: { bookingId: { type: "number" }, amountMinor: { type: "number" }, requestId: { type: "string" } },
  execute: async ({ bookingId, amountMinor, requestId }) => {
    const me = getCurrentUser();
    const admins = db().query("select email from app_admins").rows.map((r) => r.email);
    if (!me || !admins.includes(me.email)) throw new Error("only an admin can refund");
    const { rows } = db().query("select payment_id from bookings where id = $1 and status = 'paid'", [bookingId]);
    if (!rows[0]) throw new Error("booking is not paid");
    try {
      const paymentId = rows[0].payment_id;
      const { payment } = amountMinor
        ? await payments.refund({ paymentId, amountMinor, idempotencyKey: payments.idempotencyKey("refund", bookingId, requestId) })
        : await payments.refund({ paymentId }); // full refund: safe to repeat, no key needed
      return { status: payment.status, refunded: payment.amountRefundedMinor };
    } catch (err) {
      if (err instanceof VibePaymentsError && err.code === "refund_exceeds_paid") {
        throw new Error("that is more than is left to refund");
      }
      throw err;
    }
  },
});

server.execute();
```

Build it: `facilio vibe function build bookings`. The `bookings` table needs `payment_id text`, `attempt int`, `status text`, `paid_at timestamptz` (`build-db`).

### `VibePayments` reference

| Call | Returns | Notes |
|------|---------|-------|
| `idempotencyKey(...parts)` | `string` | Builds the key for `create` and partial `refund` from your own ids: `payments.idempotencyKey("booking", id, attempt)` → `"booking:42:1"`. Same parts, same key, so a retry reuses it; a new attempt is a new part. Parts are non-empty strings or whole numbers; `:` inside a part is escaped, so keys can't collide. Over 200 characters, or a bad part, throws `invalid_request`. No request is made. Also `VibePayments.idempotencyKey(...)`. |
| `create({ reference, amountMinor, currency, description?, metadata?, idempotencyKey?, expiresInSeconds?, returnUrl?, provider? })` | `{ payment, checkout }` | `reference` ≤ 200 chars, your own id (e.g. `booking-42`): **never a name or email**, because it stays after `redact`. `description` ≤ 200 chars; left out, Stripe shows the reference instead. `metadata` an object (nested is fine) ≤ 4 KB as JSON; anything that is not an object is dropped. `idempotencyKey` ≤ 255 printable ASCII characters. `expiresInSeconds` is kept within 300–86400 (outside values are clamped), default 3600. `provider` defaults to `"stripe"`. `returnUrl` is only stored for Stripe (https, or `http://localhost`, ≤ 1000 chars): where the payer lands after a bank or UPI redirect is set on the page (`mount`'s `returnUrl`), so leave it out. Calling `create` again with the same `idempotencyKey` returns the same payment with a fresh `checkout`; it is refused with `idempotency_conflict` only if the reference, amount or currency differ. An unknown field throws `invalid_request`. |
| `get({ paymentId, withCheckout? })` | `{ payment, checkout \| null }` | `checkout` only while the payment is still open and you asked for it. An open payment whose stored row is more than 2 s old is re-read from Stripe first, so a `get` just after the page's submit usually already shows `SUCCEEDED`. |
| `list({ reference?, limit?, offset? } = {})` | `{ payments }` | Newest first. `limit` default 50, max 200. This app and channel only. |
| `refund({ paymentId, amountMinor?, idempotencyKey? })` | `{ payment }` | **Leave `amountMinor` out** for "everything left" (safe to repeat). A key that is present but `null`, `undefined` or `NaN` (an empty database column, a failed sum) is refused with `invalid_amount`, and an unknown field such as `amount` throws `invalid_request`: neither can turn a partial refund into a full one. A partial refund **needs** an `idempotencyKey`, one per refund you mean to make: the same key returns the refund already made, even after a timeout. Only `SUCCEEDED` / `PARTIALLY_REFUNDED` payments. |
| `redact({ paymentId })` | `{ payment }` | Clears a finished payment's `metadata`, `description`, return URL and error text in Facilio, then the description and reference the platform sent to Stripe. Amounts, status and `reference` stay in Facilio. Safe to repeat. An open payment is refused with `payment_open` (409). |

Arguments go in **one object**; `list()` may be called with none. Positional arguments (`get(id)`, `refund(id, amount)`) throw `invalid_request`.

`payment` = `{ id, reference, amountMinor, currency, description, status, amountRefundedMinor, disputed, channel, provider?, expiresAt, createdAt, updatedAt, lastErrorCode?, lastErrorMessage?, metadata?, notifyState?, notifyAttempts }`. `provider` is filled by `create` / `get` / `refund` but missing from `list`, `redact` and the handler's `payment` arg; `metadata` and `notifyState` are left out when empty. There is no payment-method field: whether the payer used a card, UPI or a wallet shows only in Stripe. `notifyState` is the payment handler's delivery for the latest change: `PENDING` (not told yet, or retrying — `notifyAttempts` failures so far), `DONE`, or `GAVE_UP` (the handler failed every retry; the Payments tab shows it). `lastErrorCode` is a short code (for example `card_declined`, `amount_mismatch`, `handler_failed`); `lastErrorMessage` is the human text with it. Times are epoch milliseconds.

Every call **throws** `VibePaymentsError` on failure, with `.code` (see Common Errors) and `.status` (HTTP status, `0` when there was no answer). Each call is a blocking round trip, longer when `get` re-reads an open payment from Stripe: never call `get` in a loop over many rows — use `list({ reference })` or the handler. There is no automatic retry; retry `create` or a partial `refund` yourself with the **same** `idempotencyKey` — build it with `payments.idempotencyKey(...)` from the same parts and it is the same key.

**Erasure requests.** When a payer asks you to delete their data, clear it from your own tables and call `payments.redact({ paymentId })` for each of their finished payments, from a function behind a permission check. Redact clears Facilio's copy and the description and reference that were sent to Stripe. If it throws `provider_busy`, call it again later. If it throws `redact_partial`, Facilio's copy is gone but Stripe could not be reached (for example the owner unlinked the account): pass the error message to the owner, who clears those two fields in their Stripe dashboard. The payer's card name and email at Stripe are Stripe's records; the owner handles those through Stripe.

## Page

```ts
import { createVibe, readPaymentReturn, type PaymentCheckout } from "@facilio/vibe-sdk";
const vibe = createVibe();

async function payForBooking(bookingId: number, el: HTMLElement, button: HTMLButtonElement, note: HTMLElement) {
  const start = await vibe.executeFunction<{ alreadyPaid?: boolean; processing?: boolean; checkout?: PaymentCheckout }>(
    "bookings", "startPayment", { bookingId });
  if (start.alreadyPaid) return showPaid();
  if (start.processing) { note.textContent = "Your bank is processing this payment. We'll update the booking when it clears."; return; }
  if (!start.checkout) return;

  const form = await vibe.payments.mount(el, start.checkout, {
    appearance: { theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light" },
    onReady: () => (button.disabled = false),
  });

  button.onclick = async () => {
    button.disabled = true;
    const result = await form.submit();               // a double click submits once
    if (result.status === "failed") {
      note.textContent = result.error?.message ?? "The payment did not go through.";
      button.disabled = false;                         // same form, payer can fix the card and retry
      return;
    }
    note.textContent = "Payment received — confirming…";
    // confirm's get re-reads the open payment from Stripe, so this is usually SUCCEEDED already.
    const { status } = await vibe.executeFunction<{ status: string }>("bookings", "confirm", { bookingId });
    if (status === "SUCCEEDED") { form.destroy(); showPaid(); }
    else note.textContent = "Your bank is still processing this. We'll update the booking when it clears."; // PROCESSING methods
  };
}

// Only for redirect-based methods (some wallets and bank methods): on the page they return to.
const back = readPaymentReturn();     // { providerPaymentId, claimedStatus } | null: the URL's claim, never proof (anyone can type it)
if (back) await vibe.executeFunction("bookings", "confirm", { bookingId: currentBookingId() });
```

- Show the price and what it is for **next to** the form, from the server's booking, before the payer types a card.
- Keep one pay button; disable it until `onReady` and while `submit()` is in flight.
- Call `confirm` once, right after `submit()`; a card payment is usually `SUCCEEDED` by then. Only a method that is really `PROCESSING` (some bank methods) stays open: tell the payer and let the handler finish the job. Don't poll.
- `checkout` carries `v: 1`. Pass it from `payments.create` to `mount` unchanged.
- In the page, payment errors are `PaymentFormError` (with `.code`): `mount` throws one when the form cannot load (`sdk_load_failed`, `element_load_failed`, `invalid_checkout`, `unsupported_checkout_version`, `unsupported_provider`, `no_target`, `no_browser`), `cancelled` when the mount was cancelled or replaced, and `submit()` throws `destroyed` after `form.destroy()` or `confirm_failed` when Stripe.js itself fails. See Common Errors. A declined card is not an error: `submit()` resolves `failed`.
- Want the page to update when the handler marks the booking paid (payer in another tab, a slow bank)? Publish from `applyPayment` with `VibeEvents` and `vibe.subscribe` to it (`build-websocket`). Never put card or payment details on a topic.
- Mount options: `appearance` (`theme`, `colorPrimary`, `colorBackground`, `colorText`, `borderRadius`, `fontFamily`), `locale`, `returnUrl` (defaults to the current page), `signal` (an `AbortSignal` that cancels a mount still loading), and the callbacks `onReady`, `onSucceeded`, `onProcessing`, `onFailed`.
- In React, mount inside an effect and clean up: `const ctl = new AbortController(); vibe.payments.mount(el, checkout, { signal: ctl.signal }).then(setForm).catch(() => {}); return () => ctl.abort();`. A second mount on the same element replaces the first, so StrictMode's double effect leaves one form.
- After `submit()` resolves `succeeded` or `processing`, calling it again returns that same result and never asks Stripe twice. An error thrown inside one of your callbacks is reported to the console and does not change the result.
- Don't put the pay page inside another `<iframe>` if you can avoid it: Stripe advises against a card form in a nested frame, and Apple Pay / Google Pay need `allow="payment *"` on the frame.

## The payment handler

Set with `facilio vibe payments hook set --function <fn> --handler <h>` (clear with `hook clear`), or set in the Payments tab → gear **Settings** (**Function** + **Handler**, then Save). Optional, but without it a payment that succeeds after the payer closed the tab is only noticed the next time something calls `get`.

- **Args** (declare the ones you read; undeclared args are dropped): `paymentId` (string), `status` (string), `reference` (string), `seq` (number, rises with every change of that payment), `event` (`"payment.updated"`), `channel` (`"preview"` / `"prod"`), `payment` (the whole payment as a **JSON string** — `JSON.parse` it).
- **Args are a hint, not proof.** Any app user can run the same handler from the browser with made-up args. Always re-read with `payments.get({ paymentId })` and act on what that returns, as `applyPayment` does.
- **At least once, maybe out of order, maybe twice at once.** A run cut off at 60 s can still be running when the retry starts, so two runs for one payment can overlap and an older `seq` can arrive after a newer one. Never act on the `seq` or `status` args; act on what `payments.get` returns, and make the update idempotent.
- **Finish within 60 seconds** (the default; a server can be set between 5 and 120 s). A run that takes longer is cut off and retried. Do slow work (emails, other systems) from a job, not the handler.
- **Return normally** when there is nothing to do. **Throw** only on a real failure: it is retried after 1, 2, 5, 15, 30 min, 1, 3 and 6 h, then given up (the platform raises an alert).
- Runs as the app's **public user**, on the payment's channel: a preview payment runs the preview build of the function; a production payment runs the Published build. Change the handler and Publish, or production keeps running the old code.

## Who can call `VibePayments`

Any run of the app's own functions: from the browser (`vibe.executeFunction` and `executeFunctionAsync`), a scheduled job (production channel), an incoming webhook, the payment handler, and `facilio vibe function run` (preview channel; production with `--prod`, or on an older app without a preview). Another app's functions never see this app's payments.

## Content-Security-Policy

Only relevant if the app sets its own CSP. Add:

```
script-src https://js.stripe.com https://*.js.stripe.com; frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com; connect-src https://api.stripe.com
```

Without it `mount` fails: a blocked `script-src` gives `sdk_load_failed`, a blocked `frame-src` gives `element_load_failed`.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `payments_unavailable` | The host attached no payments access to this run: Stripe was never switched on in the Payments tab, payments are not enabled in this region yet, or this is not a Vibe app run | Ask the owner to switch Stripe on in the Payments tab; then rerun |
| `payments_off` (423) | The owner switched the provider off. Only `create` is refused; `get`, `list`, `refund` and the handler keep working | Owner turns it back on in the Payments tab |
| `account_not_connected` (409), production only | The owner has not connected a Stripe account | Owner: Payments tab → **Connect with Stripe**. Preview works meanwhile |
| `account_not_ready` (409), production only | Stripe still needs details from the owner, or a linked account's access was removed | Owner, in the Payments tab: a **linked** account → finish the details in their own Stripe dashboard, then **Check status**, or **Reconnect** if it shows disconnected; an account **Facilio created** → **Continue set-up**, then **Check status** |
| `provider_unconfigured` (503) | Preview payments are not set up in this region, or Stripe refused Facilio's own credentials (any channel) | Report it to Facilio; nothing in the app can fix it |
| `provider_busy` (503) | Stripe is slow or failing, so the server paused calls for a few seconds | Retry shortly; `create` with the same `idempotencyKey` |
| `rate_limited` (429) | Too many new payments from this app in a short time (about 30 a minute in production, 10 a minute in preview, with a short burst allowed) | Wait and retry with the same `idempotencyKey`; a retry with a used key is never limited |
| `invalid_amount` / `invalid_currency` / `invalid_reference` (400) | Not a positive whole number / not a 3-letter code / empty or > 200 chars | Fix the value; amounts are minor units |
| `provider_unavailable` (422) | The provider is not offered on this server or region | Use `stripe` (the default); report it to Facilio if Stripe itself is missing |
| `provider_error`, or HTTP 502 | Stripe refused or failed the call; a 502 is worth retrying | Retry with the same `idempotencyKey`; read `lastErrorMessage` |
| `account_missing` / `internal_error` (500), `app_not_found` (404) | A platform fault, not the app's | Report it to Facilio with the payment id |
| `invalid_metadata` (400) | Over 4 KB as JSON (a value that is not an object is silently dropped, not refused) | Store detail in your own table; keep ids in metadata |
| `invalid_description` / `invalid_idempotency_key` / `invalid_provider` (400) | Description over 200 chars / key over 255 chars on create (200 on refund) or not printable ASCII / unknown provider | Fix the value; build keys with `payments.idempotencyKey(...)` |
| "Amount must convert to at least 50 cents" (422) from `payments.create` | The payment is worth less than about 0.50 USD (Stripe's minimum), e.g. ₹1 | Charge more (₹50 or more in rupees); release any hold the order took |
| UPI (or another method) is missing from the form | Not switched on in Stripe › Settings › Payment methods (test mode for preview), wrong currency (UPI needs `INR`), or the payer is outside India | Owner switches it on in Stripe; price in `INR`; no code change |
| `invalid_return_url` (400) | A `returnUrl` passed to `create` is not https (or `http://localhost`) or is over 1000 chars. `create` only stores it; the redirect target is `mount`'s `returnUrl` | Leave it out of `create`; set `returnUrl` on `mount` if the page needs another return page |
| `idempotency_conflict` (409) | The key was used for a different reference, amount or currency (or, for a refund, a different amount) | New attempt → new key: `payments.idempotencyKey("booking", id, attempt)` with the next `attempt` |
| `invalid_payment_id` / `payment_not_found` | Not a `pay_…` id from this app and channel | Use `payment.id` from `payments.create`; preview ids don't exist in production |
| `not_paid` (409) | Refund of a payment that is not `SUCCEEDED` | Only refund paid payments |
| `refund_exceeds_paid` (422) | More than is left to refund | Check `amountMinor - amountRefundedMinor` first |
| `idempotency_key_required` (thrown in the function before any request, `.status` 0) | A partial refund without an `idempotencyKey` | Pass one key per refund you mean to make; reuse it on retry |
| `invalid_request` | A call with arguments passed positionally (`get(id)`, `refund(id, amount)`), an unknown field (`amount` instead of `amountMinor`), a bad `idempotencyKey(...)` part, or a non-number `limit` / `offset` / `expiresInSeconds` | Pass one object with the documented field names: `get({ paymentId })`, `refund({ paymentId, amountMinor, idempotencyKey })` |
| `payment_open` (409) | `redact` of a payment that is still open | Wait until it is no longer open, then redact |
| `redact_partial` (409) | `redact` cleared Facilio's copy, but Stripe could not be reached (account unlinked) | Tell the owner: the message names the Stripe payment whose description and `vibe_reference` they must clear in their dashboard |
| `unsupported_version` (400) | The server and the function's runtime disagree on the payments contract version | Rebuild the function with the current `@facilio/studio-functions` (built WASM is frozen against its runtime) |
| `payments_read_only` (403) | A preview run by someone other than the app's creator or an org admin, on an app whose preview shares the production database, called anything but `get` / `list` | Test payments on preview signed in as the app's creator |
| `not_app_manager` (403, CLI) | `facilio vibe payments enable` / `disable` / `hook` by someone other than the app's creator or an org admin | Ask one of them to run it |
| `payments_manager_required` (403, CLI) | On an app with payments, someone other than its creator or an org admin tried to upload, build or delete a function that runs in production (`facilio vibe function` on an older app without a preview, or any delete) | Ask the app's creator or an org admin to make the change |
| `not_function_caller` (403) | The payments API was called from outside a function run | Call `VibePayments` only from a server function |
| `network_error` (status 0) | The request never got an answer | Retry; `create` with the same `idempotencyKey` |
| `sdk_load_failed` (page) | Stripe.js blocked by CSP, an ad blocker, or offline, or it did not load within 30 s | Allow Stripe hosts in the CSP (above); tell the payer to retry |
| `element_load_failed` (page) | Stripe.js loaded but Stripe's card form frame was not ready within 30 s: CSP `frame-src` blocks `js.stripe.com`, or Stripe refused the `checkout` (e.g. an expired payment) | Allow Stripe in `frame-src` (above); start or resume the payment again from the server |
| `invalid_checkout` (page) | `mount` got something other than `payments.create`'s `checkout`, or a field is missing | Pass `checkout` through unchanged |
| `unsupported_provider` (page) | `checkout.provider` names a provider this `@facilio/vibe-sdk` cannot render | Update `@facilio/vibe-sdk`; pass `checkout` unchanged |
| `no_target` (page) | The element or selector given to `mount` is not in the page | Mount after the element is rendered; check the selector |
| `no_browser` (page) | `mount` ran outside a browser (server-side rendering, a test without a DOM) | Call `mount` only in the browser |
| `destroyed` (page) | `submit()` after `form.destroy()` | Mount a new form |
| `cancelled` (page) | The mount's `signal` was aborted, or another mount took the same element, before the form was ready | Expected during cleanup; ignore it |
| `confirm_failed` (page) | Stripe.js threw while confirming (an integration problem, not a decline) | Mount a fresh form with a fresh `checkout`; report it if it repeats |
| `unsupported_checkout_version` (page) | The page's `@facilio/vibe-sdk` does not know this `checkout`'s `v` | Update `@facilio/vibe-sdk` |
| Transactions shows "Hook gave up" (or "Hook failing (N×)" while it still retries) | Your payment handler failed every retry (`notifyState: "GAVE_UP"`), e.g. a wrong handler name or a bug | Fix the handler (check the Function/Handler names in the Payments tab → gear Settings), Publish; then run your `confirm` for the affected bookings |
| Page says paid, booking still unpaid | The page called nothing after `submit()`, and no handler is set | Call `confirm` after submit, and set the payment handler |
| Handler args are `undefined` | Not declared in `parameters` | Declare `paymentId`, `status`, … as shown, rebuild, Publish |
| Handler sees `"[object Object]"` | Read `payment` as an object | It is a JSON string — `JSON.parse(payment)` |
