# Building a payment feature

How to build a complete "pay for this" feature in a Vibe app: the order table, the reference number, idempotency at every step, the function, the page, the payment handler, refunds and a reconciliation job. It is the long version of the flow in `payments-basics.md`; read that first for the API itself.

The running example is a **booking app**: a visitor holds a room for some hours and pays for it. Swap `bookings` for your own orders, invoices or permits.

## 1. Who does what

```
Browser (page)                Your function (server)              Platform (vibe-server)          Stripe
--------------                ----------------------              ----------------------          ------
"Book & pay" ───────────────▶ createBooking: price it, hold it
                              startPayment ─ payments.create ───▶ one payment per idempotency key ─▶ PaymentIntent
mount(checkout) ◀──────────── { checkout } ◀─────────────────────  { payment, checkout }
payer pays in Stripe's form ─────────────────────────────────────────────────────────────────────▶ charge
submit() resolves ──────────▶ confirm: payments.get ─────────────▶ re-reads Stripe
                              mark the booking paid
                              onPayment (handler) ◀──────────────  every status change  ◀──────── webhook
                              reconcile (job, every 15 min)        catches anything missed
```

- **Your app owns the order**: what is bought, its price, its hold, its state.
- **The platform owns the payment**: amount, status, refunds, the history of every attempt. Read it with `payments.get` / `payments.list`, or in the Payments tab. Don't copy it into your own tables.
- **Stripe owns the card data.** It never reaches your page's code, your function or your database.

## 2. The order table

One table: your orders. Each order points at its **current** payment and remembers its attempt number; everything else about payments is read from the platform when needed.

| Column | Type | What it holds |
|--------|------|---------------|
| `id` | NUMERIC | The order id (section 6, *Ids*) |
| `ref` | TEXT | The reference sent with every payment for this order (section 3) |
| `room_id`, `booking_date`, `start_hour`, `hours` | NUMERIC / TEXT | What is being bought |
| `amount_minor`, `currency` | NUMERIC, TEXT | The price, in minor units, set by the server |
| `status` | TEXT | The order's own state (section 5) |
| `hold_until` | NUMERIC | Epoch ms until which the unpaid order keeps its slot |
| `payment_id` | TEXT | The current payment (`pay_…`), or `none` |
| `attempt` | NUMERIC | The current payment attempt (section 4.2) |
| `booked_by` | TEXT | The user's id, as text |
| `created_at`, `updated_at` | NUMERIC | Epoch ms |

`bookings.csv`:

```csv
id,ref,room_id,booking_date,start_hour,hours,amount_minor,currency,status,hold_until,payment_id,attempt,booked_by,created_at,updated_at
0,BK-0,0,2000-01-01,0,0,0,INR,seed,0,none,0,seed,0,0
```

```bash
facilio vibe db import --file bookings.csv --table bookings
facilio vibe db describe bookings     # check every column got the type you meant
```

### What the app database can and can't do

These rules shape the design (`build-db` has the details):

- Tables are created **only** by `facilio vibe db import` from a CSV. Functions can `select / insert / update / delete` but cannot create or alter tables, so plan every column up front.
- Columns are `NUMERIC` (every value a plain number) or `TEXT`. The seed row above gives each column its type: numbers where it must be `NUMERIC` (`0`), letters where it must stay `TEXT` (`seed`, `none`, `INR`, `2000-01-01`). `NUMERIC` values come back from queries as strings: convert with `Number(...)` before comparing.
- A header-only CSV is refused, hence the seed row (id `0`). Skip it in every query (`id > 0`), or delete it from a function.
- **No primary keys, no unique constraints, no sequences, no defaults.** Your code makes ids and guards every update (section 4.3).
- On an **own-project app** production gets the table **empty** on the first Publish, without the seed row and without keys or indexes. On a **shared-project app** preview and production share the same rows. See section 8.

### What never goes in your table

- Card numbers, CVCs, expiry dates: you never see them.
- `checkout` and its `clientSecret`: hand it to the page, never store or log it. Ask `payments.get({ paymentId, withCheckout: true })` for a fresh one when the page needs the form again.
- A copy of the payment's status, refunds or history: it goes stale. The platform has it.
- The payer's name or email inside `reference`, `description` or `metadata`. Keep personal data in your own columns, where you can erase it (section 9).

## 3. The reference number

The `reference` is your id for **what is being paid for**. One order keeps one reference across all its payment attempts.

- **Make it from your own id**: `BK-42`, `booking-42`, `INV-2026-0042`. It shows in the Payments tab, it is sent to Stripe (in the payment's metadata, and as the description when you give none), and it is how you find every attempt for an order: `payments.list({ reference: "BK-42" })`.
- **Stable**: compute it once when the order is created and store it on the order (`bookings.ref`). Never put the attempt number in it: that belongs in the idempotency key.
- **Never personal data**: `redact` blanks it at Stripe, but Facilio's copy of the payment keeps the reference for good. No names, emails or phone numbers.
- **Short and printable**: up to 200 characters. Keep it to plain text with no line breaks or control characters: the server checks only the length, so strip them yourself.
- **Not unique on the platform**: two payments may share a reference (that is the point: one order, many attempts). Uniqueness is your job: one order, one reference.
- `description` is what the payer and the owner read ("Room 3, 24 Nov, 13:00, 2 h"). It is sent to Stripe and defaults to the reference.
- `metadata` is a small object kept with the payment for your own lookups. Put the order id there (`{ bookingId: "42" }`): the handler and the reconcile job use it to find the order of any attempt. It is **not** sent to Stripe.

Human-friendly sequential numbers (`BK-000042`) need a counter, and the database has no sequences. Derive the number from the order id you generate (section 6) rather than from a separate counter.

## 4. Idempotency, end to end

Money code is retried constantly: double clicks, flaky networks, a function cut off by its timeout, a handler called twice. Each layer has its own guard.

### 4.1 Starting a payment: the platform's idempotency key

`payments.create({ ..., idempotencyKey })` is idempotent **per app and channel** (preview and production keys never collide):

| What happens | Same key, same reference + amount + currency | Same key, anything different |
|--------------|---------------------------------------------|------------------------------|
| First call | Creates the payment | — |
| Retry while it is `OPEN`, `PROCESSING` or paid | Returns **the same payment**, with a fresh `checkout` while it is `OPEN` | `409 idempotency_conflict` |
| Retry after a timeout or a 5xx | Finishes the same payment (never a second PaymentIntent) | `409 idempotency_conflict` |
| Retry after it **expired** or **failed** | The key is freed: a **new** payment is made | (a new payment) |

Build the key with the helper, from the order and an **attempt number**:

```js
payments.idempotencyKey("booking", booking.id, attempt)   // "booking:42:1"
```

- Each part is a non-empty string or a whole number; the helper encodes `:` inside parts, so keys can't collide, and refuses keys over 200 characters (the server takes 255 on `create`, 200 on `refund`). Never build key strings by hand.
- **Without a key every call makes a new payment.** Always pass one.

### 4.2 The attempt number: resume or start again

The attempt number is yours, stored on the order. It decides whether the next `startPayment` resumes the current payment or starts a new one:

| Order's current payment | `startPayment` does |
|-------------------------|---------------------|
| none yet | attempt 1, create |
| `OPEN` | **resume**: `payments.get({ paymentId, withCheckout: true })` and return the same `checkout` |
| `PROCESSING` | nothing to pay: tell the payer the bank is processing it |
| `SUCCEEDED` (or refunded) | already paid: mark the order paid if it isn't |
| `FAILED` or `EXPIRED`, hold still valid | attempt + 1, create a new payment |
| the order's hold has run out | cancel the order; the payer books again |

**Order of writes matters.** Work out the attempt, call `create`, and only then save `payment_id` and `attempt` on the order. If the function dies after `create` but before the save, the next call computes the same attempt, sends the same key, gets the same payment back and saves it. Saving the attempt first would skip a number and start a second payment.

If your app lets an order's price change after a payment started, start a new attempt too (the old key would now conflict). The old payment stays payable until it expires, so keep `expiresInSeconds` short and treat a late `SUCCEEDED` on an old attempt as "refund or keep" for a person to decide.

### 4.3 Your own writes

The database has no unique constraints, and the handler, the page's `confirm` and the reconcile job can all run for the same payment at the same moment. So:

- **Guard every update with the state you expect**: `update bookings set status = 'paid' where id = $1 and status = 'awaiting_payment'`. Running it twice changes nothing, and it never revives a cancelled or refunded order.
- **Never trust the order of events.** The handler's `seq` and `status` args can arrive out of order or twice. Re-read with `payments.get` and act on what it says.
- **Monotonic order status.** Once an order is `paid`, only a refund moves it on. A payment expiring never cancels an order: the order's own hold does (4.2).
- **Read one row deterministically**: `order by created_at limit 1`, so a duplicate made under a race never flips which row you see.

### 4.4 Refunds

| Refund | Key | Retry |
|--------|-----|-------|
| Full (`refund({ paymentId })`) | none needed | Safe: once nothing is left, asking again returns the payment unchanged |
| Partial (`refund({ paymentId, amountMinor, idempotencyKey })`) | **required**: one per refund you mean to make | The same key returns the refund already made, even after a timeout; the same key with another amount is `409 idempotency_conflict` |

For a partial refund the key must survive a retry of the same request but differ between two genuine refunds. Make a **request id** in the page when the refund dialog opens (`crypto.randomUUID()` in the browser; functions have no `crypto`), send it with every try, and build the key from it: `payments.idempotencyKey("refund", booking.id, requestId)`. The platform remembers the key, so no refund table is needed.

## 5. Order states

The order's status is yours; never show the payer the raw payment status.

| What happened | `bookings.status` | Slot held? |
|---------------|-------------------|------------|
| Booking created, payment not started, or current payment `OPEN` / `FAILED` / `EXPIRED` | `awaiting_payment` | yes, until `hold_until` |
| Current payment `PROCESSING` (UPI, a bank method) | `awaiting_payment`, hold extended | yes, until it settles |
| A payment `SUCCEEDED` | `paid` | yes |
| `hold_until` passed and nothing paid, or the payer closed the checkout | `cancelled` | no |
| A payment succeeded after the booking was cancelled | `needs_review`: a person refunds it, or reinstates it if the slot is still free | no (the slot may already be someone else's) |
| Your app refunded part of it | `part_refunded` | yes |
| Fully refunded (by your app, or in the Stripe dashboard) | `refunded` | no |
| A partial refund made in the Stripe dashboard | stays `paid` (a goodwill refund) | yes |

`EXPIRED` and `FAILED` are not strictly final: a payment paid at the very moment it expired moves on to `SUCCEEDED`. Always handle `SUCCEEDED`, whatever came before. A disputed payment (`disputed: true`) keeps its status; the owner answers the dispute in Stripe.

## 6. The function

One function, `bookings`, with every handler. It follows the rules above; adapt names and prices to your app.

```js
import StudioFunctions, { StudioDatabase, VibePayments, VibePaymentsError, getCurrentUser } from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "bookings" });
const payments = new VibePayments();

const CURRENCY = "INR";
const RATE_MINOR = 10000;              // ₹100.00 an hour; the server owns the price
const HOLD_MS = 30 * 60 * 1000;        // how long a booking holds its slot unpaid
const PAY_WINDOW_MS = 15 * 60 * 1000;  // how long one payment attempt stays payable (5 min to 24 h)
const ADMINS = ["owner@example.com"];  // or a table of admins; getCurrentUser() has no role

function db() {
  return new StudioDatabase({ userName: process.env.DB_USER, password: process.env.DB_PASSWORD, schema: process.env.SCHEMA });
}
const now = () => Date.now();
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
// getCurrentUser().uid is a number (0 when nobody is signed in); store and compare it as text.
const myUid = () => { const u = getCurrentUser(); return u && u.uid ? String(u.uid) : null; };

function booking(id) {
  const { rows } = db().query("select * from bookings where id = $1 and id > 0 order by created_at limit 1", [id]);
  if (!rows[0]) throw new Error("booking not found");
  return rows[0];
}

function mine(b) {
  if (b.booked_by !== myUid()) throw new Error("not your booking");
  return b;
}

function cancel(id) {
  db().query("update bookings set status = 'cancelled', updated_at = $2 where id = $1 and status = 'awaiting_payment'", [id, now()]);
}

// ---------------------------------------------------------------- order

server.addHandler({
  name: "createBooking",
  description: "Hold a room for some hours and price it",
  parameters: { roomId: { type: "number" }, date: { type: "string" }, startHour: { type: "number" }, hours: { type: "number" } },
  execute: async ({ roomId, date, startHour, hours }) => {
    const uid = myUid();
    if (!uid) throw new Error("sign in to book");
    if (!Number.isInteger(hours) || hours < 1 || hours > 8) throw new Error("book 1 to 8 hours");
    // ... validate the room, date and hours against your own tables ...
    const id = now() * 1000 + Math.floor(Math.random() * 1000); // numeric, sortable, no same-millisecond clash in practice
    const amount = hours * RATE_MINOR;                           // from the server's own data, never from the browser
    db().query(
      `insert into bookings (id, ref, room_id, booking_date, start_hour, hours, amount_minor, currency, status, hold_until,
         payment_id, attempt, booked_by, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 'awaiting_payment', $9, 'none', 0, $10, $11, $11)`,
      [id, `BK-${id}`, roomId, date, startHour, hours, amount, CURRENCY, now() + HOLD_MS, uid, now()],
    );
    // Two people racing for one slot: the earliest booking keeps it, the other backs off.
    const { rows } = db().query(
      `select id from bookings where room_id = $1 and booking_date = $2 and id > 0
         and (status in ('paid', 'part_refunded') or (status = 'awaiting_payment' and hold_until > $5))
         and start_hour < $3 and start_hour + hours > $4
       order by created_at, id limit 1`,
      [roomId, date, startHour + hours, startHour, now()],
    );
    if (rows[0] && num(rows[0].id) !== id) {
      db().query("update bookings set status = 'cancelled', updated_at = $2 where id = $1", [id, now()]);
      return { unavailable: true };
    }
    return { bookingId: id, ref: `BK-${id}`, amountMinor: amount, currency: CURRENCY };
  },
});

server.addHandler({
  name: "release",
  description: "Give up a booking you have not paid for (the payer closed the checkout)",
  parameters: { bookingId: { type: "number" } },
  execute: async ({ bookingId }) => {
    const b = mine(booking(bookingId));
    if (b.payment_id.startsWith("pay_")) {
      const { payment } = await payments.get({ paymentId: b.payment_id });
      // Paid, being paid, or refunded: keep the booking. OPEN / FAILED / EXPIRED: give the slot back.
      if (!["OPEN", "FAILED", "EXPIRED"].includes(payment.status)) return applyPayment(payment);
    }
    cancel(bookingId);
    return { status: "cancelled" };   // an OPEN payment, if any, simply expires
  },
});

// ---------------------------------------------------------------- payment

server.addHandler({
  name: "startPayment",
  description: "Start, resume or restart the payment for a booking",
  parameters: { bookingId: { type: "number" } },
  execute: async ({ bookingId }) => {
    let b = mine(booking(bookingId));
    if (b.status === "paid" || b.status === "part_refunded") return { alreadyPaid: true };
    if (b.status !== "awaiting_payment") return { closed: true };     // cancelled, refunded, needs_review: book again

    let attempt = num(b.attempt) || 0;
    if (b.payment_id.startsWith("pay_")) {
      const { payment, checkout } = await payments.get({ paymentId: b.payment_id, withCheckout: true });
      if (payment.status === "SUCCEEDED") { applyPayment(payment); return { alreadyPaid: true }; }
      if (payment.status === "PROCESSING") { applyPayment(payment); return { processing: true }; }
      if (payment.status === "OPEN" && checkout) return { checkout, amountMinor: num(b.amount_minor), currency: b.currency };
      // FAILED or EXPIRED: a new attempt below, if the hold still allows it.
    }

    const holdLeft = num(b.hold_until) - now();
    if (holdLeft < 5 * 60 * 1000) { cancel(bookingId); return { closed: true }; }   // under the shortest payment window

    attempt += 1;                                                     // decided here, saved only after create (4.2)
    let result;
    try {
      result = await payments.create({
        reference: b.ref,                                             // stable per booking, never personal data
        amountMinor: num(b.amount_minor),
        currency: b.currency,
        description: `Room ${b.room_id}, ${b.booking_date} ${b.start_hour}:00, ${b.hours} h`,
        idempotencyKey: payments.idempotencyKey("booking", bookingId, attempt),
        metadata: { bookingId: String(bookingId) },                   // lets the handler find the order of any attempt
        // 15 minutes per attempt, never past the hold: an expired attempt leaves time to try again.
        expiresInSeconds: Math.floor(Math.min(holdLeft, PAY_WINDOW_MS) / 1000),
      });
    } catch (err) {
      // Refused for good (a 4xx: under Stripe's minimum comes back as 422, payments switched off as 423,
      // the owner's account not ready as 409): give the slot back, then report it. A 5xx or a timeout is
      // left alone: the payer retries, and the same key finishes the same payment.
      if (err instanceof VibePaymentsError && err.status >= 400 && err.status < 500 && err.code !== "rate_limited") cancel(bookingId);
      throw err;
    }
    const { payment, checkout } = result;
    db().query(
      "update bookings set payment_id = $2, attempt = $3, updated_at = $4 where id = $1 and status = 'awaiting_payment'",
      [bookingId, payment.id, attempt, now()],
    );
    // The update above is guarded: if the booking was released or ran out meanwhile, it changed
    // nothing. Never hand out a checkout for a booking that is no longer waiting for it.
    b = booking(bookingId);
    if (b.status !== "awaiting_payment" || b.payment_id !== payment.id) return { closed: true };
    return { checkout, amountMinor: num(b.amount_minor), currency: b.currency };
  },
});

/** The one place an order changes because of a payment. Safe to run any number of times, in any order. */
function applyPayment(payment) {
  // The order id travels in the payment's metadata. A redacted payment (or one made without
  // metadata) has none: fall back to the booking whose current payment it is.
  let bookingId = num(payment.metadata && payment.metadata.bookingId);
  if (!bookingId) {
    const { rows } = db().query("select id from bookings where payment_id = $1 and id > 0 order by created_at limit 1", [payment.id]);
    bookingId = rows[0] ? num(rows[0].id) : null;
  }
  if (!bookingId) return { status: payment.status };
  // Shared-project app (preview and production share rows): uncomment so a test payment never pays a real booking.
  // if (payment.channel !== "prod") return { status: payment.status };
  const s = payment.status;
  if (s === "PROCESSING") {
    // The bank has it (UPI, some bank methods): keep the slot until it settles, whatever the hold said.
    db().query("update bookings set hold_until = $2, updated_at = $3 where id = $1 and status = 'awaiting_payment' and hold_until < $2",
      [bookingId, now() + 60 * 60 * 1000, now()]);
  } else if (s === "SUCCEEDED" || s === "PARTIALLY_REFUNDED") {
    // Paid (a dashboard part-refund of a paid booking leaves it paid).
    db().query("update bookings set status = 'paid', payment_id = $2, updated_at = $3 where id = $1 and status = 'awaiting_payment'",
      [bookingId, payment.id, now()]);
    // Paid after the booking was cancelled: the slot may be gone, so a person decides.
    db().query("update bookings set status = 'needs_review', payment_id = $2, updated_at = $3 where id = $1 and status = 'cancelled'",
      [bookingId, payment.id, now()]);
  } else if (s === "REFUNDED") {
    db().query("update bookings set status = 'refunded', updated_at = $2 where id = $1 and payment_id = $3 and status in ('paid', 'part_refunded', 'needs_review')",
      [bookingId, now(), payment.id]);
  }
  // OPEN / FAILED / EXPIRED never touch the booking: its hold decides (4.2).
  return { status: s };
}

server.addHandler({
  name: "confirm",
  description: "Re-read your booking's payment after the page's submit() and apply it",
  parameters: { bookingId: { type: "number" } },
  execute: async ({ bookingId }) => {
    const b = mine(booking(bookingId));
    if (!b.payment_id.startsWith("pay_")) return { status: "none" };
    const { payment } = await payments.get({ paymentId: b.payment_id });
    return applyPayment(payment);
  },
});

// Payment handler: set it in the Payments tab → gear Settings (Function `bookings`, Handler `onPayment`)
// or with `facilio vibe payments hook set --function bookings --handler onPayment` (CLI 0.18.0+).
// The args are a hint, never proof: re-read before acting.
server.addHandler({
  name: "onPayment",
  description: "Told by the platform about every payment status change",
  parameters: { paymentId: { type: "string" } },
  execute: async ({ paymentId }) => {
    const { payment } = await payments.get({ paymentId });
    return applyPayment(payment);
  },
});

// ---------------------------------------------------------------- refunds

server.addHandler({
  name: "refund",
  description: "Refund a paid booking in full, or part of it (admins only)",
  parameters: { bookingId: { type: "number" }, amountMinor: { type: "number" }, requestId: { type: "string" } },
  execute: async ({ bookingId, amountMinor, requestId }) => {
    const user = getCurrentUser();
    if (!user || !ADMINS.includes(user.email)) throw new Error("only an admin can refund");
    const b = booking(bookingId);
    if (!b.payment_id.startsWith("pay_")) throw new Error("this booking has no payment");
    const partial = amountMinor !== undefined && amountMinor !== null;
    if (partial && !requestId) throw new Error("a partial refund needs a requestId");   // made once per refund in the page
    try {
      const { payment } = partial
        ? await payments.refund({ paymentId: b.payment_id, amountMinor,
            idempotencyKey: payments.idempotencyKey("refund", bookingId, requestId) })
        : await payments.refund({ paymentId: b.payment_id });      // full: safe to repeat, no key needed
      if (payment.status === "PARTIALLY_REFUNDED") {
        db().query("update bookings set status = 'part_refunded', updated_at = $2 where id = $1 and status = 'paid'", [bookingId, now()]);
      }
      applyPayment(payment);
      return { status: payment.status, refundedMinor: payment.amountRefundedMinor };
    } catch (err) {
      if (err instanceof VibePaymentsError && err.code === "refund_exceeds_paid") throw new Error("that is more than what is left to refund");
      throw err;
    }
  },
});

// ---------------------------------------------------------------- reconcile

// A scheduled job (production only, at most every 15 minutes). It catches what the handler
// missed (the handler was failing, or not set yet) and ends holds that ran out.
// Step 1 pages through `list`: stored statuses, which the platform refreshes from Stripe's
// webhooks and its own background sync (a safety net, not a live read), newest first, only
// this run's channel (production). Step 2 calls `get` for at most 20 bookings whose hold ran out.
server.addHandler({
  name: "reconcile",
  description: "Apply payment changes the app missed, and end expired holds",
  parameters: {},
  execute: async () => {
    let seen = 0, cancelled = 0;
    const since = now() - 24 * 60 * 60 * 1000;
    // 1. Payments that settled, were refunded or are processing in the last day. applyPayment's
    //    guarded updates make re-applying a change already applied a no-op, but each costs a few
    //    queries: at high volume, shorten the window or keep the last pass's time and start from it.
    for (let offset = 0; offset < 600; offset += 200) {
      const { payments: page } = await payments.list({ limit: 200, offset });
      for (const p of page) {
        if (num(p.updatedAt) < since) continue;
        if (["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED", "PROCESSING"].includes(p.status)) { applyPayment(p); seen++; }
      }
      if (page.length < 200) break;
    }
    // 2. Holds that ran out: re-read the current payment once, then pay or cancel.
    // `later` looks again in 10 minutes, so a row that can't be settled yet never blocks the rest.
    const later = (id) => db().query("update bookings set hold_until = $2 where id = $1 and status = 'awaiting_payment'", [id, now() + 10 * 60 * 1000]);
    const { rows: due } = db().query(
      `select id, payment_id from bookings where status = 'awaiting_payment' and hold_until < $1 and id > 0
       order by hold_until limit 20`, [now()]);
    for (const b of due) {
      const id = num(b.id);
      try {
        if (b.payment_id.startsWith("pay_")) {
          const { payment } = await payments.get({ paymentId: b.payment_id });
          applyPayment(payment);                                  // SUCCEEDED pays it, PROCESSING extends the hold
          if (payment.status !== "FAILED" && payment.status !== "EXPIRED") {
            // OPEN (still payable), or anything a person must look at: never cancel under it.
            if (payment.status !== "SUCCEEDED" && payment.status !== "PROCESSING") later(id);
            continue;
          }
        }
        cancel(id);
        cancelled++;
      } catch (err) {
        // Not a payment of this channel (a preview payment on a shared-project app): nothing to wait for.
        if (err instanceof VibePaymentsError && err.code === "payment_not_found") { cancel(id); cancelled++; }
        else later(id);
      }
    }
    return { seen, cancelled };
  },
});

server.execute();
```

### Ids

There are no sequences. Pick one:

- **Numeric ids from the clock plus a random tail** (`Date.now() * 1000 + random(0..999)`, as above): sortable, fit a `NUMERIC` column, readable in a reference. A bare `Date.now()` can give two bookings made in the same millisecond the same id, and then neither the slot check nor `booking(id)` can tell them apart.
- **Text ids** (`Date.now().toString(36) + Math.random().toString(36).slice(2, 8)`; functions have no `crypto`): no collisions in practice; store them in a `TEXT` column.
- `select max(id) + 1` is a race under load: avoid it for anything paid.

### Showing payment history

There is no payments table to query. When the app needs to show an order's payments or refunds, ask the platform: `payments.list({ reference: booking.ref })` returns every attempt for that order, newest first, with `status`, `amountMinor` and `amountRefundedMinor`. The owner sees the same in the Payments tab.

## 7. The page

```ts
import { createVibe, readPaymentReturn, type PaymentCheckout, type PaymentForm } from "@facilio/vibe-sdk";
const vibe = createVibe();
let form: PaymentForm | null = null;

type Start = { checkout?: PaymentCheckout; alreadyPaid?: boolean; processing?: boolean; closed?: boolean };

async function bookAndPay(input: { roomId: number; date: string; startHour: number; hours: number }) {
  const created = await vibe.executeFunction<{ bookingId?: number; unavailable?: boolean }>("bookings", "createBooking", input);
  if (created.unavailable || !created.bookingId) return showTaken();
  await openCheckout(created.bookingId);
}

async function openCheckout(bookingId: number) {
  const res = await vibe.executeFunction<Start>("bookings", "startPayment", { bookingId });
  if (res.alreadyPaid) return showPaid();
  if (res.processing) return showProcessing();
  if (res.closed || !res.checkout) return showBookAgain();
  // UPI on a phone leaves the page and comes back: remember which booking this was.
  try { sessionStorage.setItem("payingBooking", String(bookingId)); } catch { /* private mode */ }
  form = await vibe.payments.mount(document.getElementById("card")!, res.checkout, {
    onReady: () => (payButton.disabled = false),
  });
  payButton.onclick = async () => {
    payButton.disabled = true;                                   // one click, one submit
    const result = await form!.submit();
    if (result.status === "failed") { payButton.disabled = false; return showError(result.error?.message); }
    // The page never decides "paid": the server's own read does.
    const { status } = await vibe.executeFunction<{ status: string }>("bookings", "confirm", { bookingId });
    status === "SUCCEEDED" ? showPaid() : showProcessing();
  };
}

// Back from a redirect-based method (UPI on a phone): ask the server, never the URL.
if (readPaymentReturn()) {
  let id: string | null = null;
  try { id = sessionStorage.getItem("payingBooking"); } catch { /* ignore */ }
  if (id) void vibe.executeFunction("bookings", "confirm", { bookingId: Number(id) }).then((r) => {
    try { sessionStorage.removeItem("payingBooking"); } catch { /* ignore */ }
    showStatus(r);
  });
}

// Closing the checkout unpaid gives the slot back (its payment then simply expires).
closeButton.onclick = () => vibe.executeFunction("bookings", "release", { bookingId: currentBookingId });

// A partial refund: one request id per refund the admin means to make. Make it when the
// dialog opens and reuse it when they press Retry after an error; a new dialog, a new id.
function openRefundDialog(bookingId: number) {
  const requestId = crypto.randomUUID();
  refundButton.onclick = () =>
    vibe.executeFunction("bookings", "refund", { bookingId, amountMinor: readAmount(), requestId });
}
```

- Cards, including 3-D Secure, finish inside the page; only redirect-based methods such as UPI on a phone come back through `readPaymentReturn`.
- Show the price and what it is for next to the form, from the server's booking.
- Want the page to update when the handler marks the booking paid? Publish from `applyPayment` with `VibeEvents` and `vibe.subscribe` to it (`build-websocket`). Never publish payment details.

## 8. Preview and production data

- **Own-project app** (most new apps): preview and production have separate databases. Preview's test bookings stay in preview; production starts with an **empty table and no indexes**, so the seed row is not there either (code must not depend on it).
- **Shared-project app**: preview and production share the same rows, so a test payment on preview could mark a real booking paid. Uncomment the channel check at the top of `applyPayment` so only `prod` payments change bookings, or keep test bookings apart. In such a preview run only the app's creator or an org admin can create payments.
- Payments themselves never mix between channels: a preview run cannot read or refund a production payment, and `list` only returns the run's own channel.

## 9. Erasure requests

When a payer asks to be forgotten:

1. In your table: clear or anonymise their personal columns (`booked_by`, names, emails). Keep amounts, references and payment ids for your accounts.
2. For each finished payment of theirs (`payments.list({ reference })`): `payments.redact({ paymentId })` clears the description and metadata on Facilio's copy, and the description and reference at Stripe. An open payment is refused with `payment_open`; let it expire first.
3. Facilio's copy keeps the reference, which is why it never holds personal data.

## 10. Set-up checklist

1. `facilio vibe db import --file bookings.csv --table bookings`; `describe` it.
2. Create the function, `facilio vibe function build bookings`.
3. Switch Stripe on: Payments tab, or `facilio vibe payments enable stripe` (CLI 0.18.0+).
4. Set the payment handler: Payments tab → gear **Settings** (**Function** `bookings`, **Handler** `onPayment`), or `facilio vibe payments hook set --function bookings --handler onPayment`.
5. Test on preview (section 11).
6. Publish. Then the owner clicks **Connect with Stripe** in the Payments tab; production refuses payments until it is ready.
7. Schedule the reconcile job (production only, minimum interval 15 minutes): `facilio vibe jobs create` (see `build-jobs`).

## 11. Testing

On preview, with Stripe test mode:

| Case | How | Expect |
|------|-----|--------|
| Card pays | `4242 4242 4242 4242` | booking `paid`; one payment in `payments.list({ reference })` |
| Declined card | `4000 0000 0000 0002` | the form shows the error; the payment stays `OPEN`; pay again with a good card, still one payment |
| 3-D Secure | `4000 0025 0000 3155` | approve in the pop-up; booking `paid` |
| UPI | price in `INR`, UPI on in Stripe (test mode); choose UPI | a stand-in QR: **Simulate scan** → **Authorize payment**; booking `paid` |
| Double click / retry | click Pay twice; call `startPayment` twice | one payment (same `payment_id`), one charge |
| Payer closes the tab after paying | pay, close before the confirmation | the handler marks it `paid` |
| Payment expires, hold still valid | start paying, then wait past the 15-minute payment window (the hold is 30) | payment `EXPIRED`; booking still `awaiting_payment`; `startPayment` makes attempt 2 |
| Hold runs out | wait past `hold_until`; run `reconcile` | booking `cancelled`; slot free |
| Under the minimum | a price under about 0.50 USD (e.g. ₹1) | `create` fails with 422; booking `cancelled`, not stuck |
| Full refund twice | refund, then the same refund again | one refund; booking `refunded` |
| Partial refund retried | the same `requestId` twice | one refund |
| Two partial refunds | two dialogs (two `requestId`s) | two refunds, until `refund_exceeds_paid` |
| Handler args forged | call `onPayment` with a fake `paymentId` or `status` | nothing changes: it re-reads the payment |

## 12. Pitfalls seen in real apps

- **Prices too small**: Stripe refuses anything under about 0.50 USD, and the slot the order held stayed held because nothing would ever expire it. Release on a refused `create`, and give every order a hold deadline.
- **User ids as numbers**: `getCurrentUser().uid` is a number, but a `TEXT` column returns a string, so `row.booked_by === uid` is never true. Store and compare `String(uid)`.
- **Trusting the page**: `submit()` resolving `succeeded` is not proof; only the server's `payments.get` is.
- **Attempt saved before `create`**: a crash then skips an attempt and the retry starts a second payment.
- **Slot freed under a slow payment**: a UPI or bank payment can sit in `PROCESSING` past the order's hold; if the hold isn't extended, the slot is sold again and both orders end up paid.
- **Payment expiry cancelling the order**: the handler, the page and the job race each other and an old attempt cancels an order a newer attempt is paying. Let the order's own hold decide.
- **Hand-made keys**: `"booking-" + id` with no attempt part, reused after the price changed, is a `409 idempotency_conflict`.
- **Storing `checkout` or a copy of the payment**: the secret goes stale and the copy drifts. Ask the platform.
- **No reconcile job**: a payment that succeeded while the handler was failing stays "awaiting payment" until someone notices.
