---
name: build-server-load
description: "Server load and scalability for a Vibe app: what each screen, click, batch and job fire costs Facilio's shared servers and database, today and after a year of data. Load it in the design pass and before every deploy. The build review scores it at 25% and blocks publishing below 75. Trigger on 'server load', 'will it scale', 'SQL load', 'DB time', 'N+1', 'too many calls', 'gateway timeout', 'batch size', 'build review score'."
metadata:
  version: "0.2.0"
---

# Server load and scalability

Every Vibe app shares Facilio's servers and database with every other org on them. One function call can make the server read thousands of records, and that cost grows as the data grows. The build review scores this as its own category, worth 25% of the score, and an app below 75 there is not published. Plan it before you build; fixing it after review costs a full round.

## How It Works

1. **Write the cost of each flow** in the design pass (`build-app` → `references/build-playbook.md`, step 2): app open, filter or page click, each write batch, each job fire. One line each: Facilio calls, queries, records read and time, for today and after 12 months. Load `references/server-load-basics.md`.
2. **Read related data once per call.** Collect the ids, fetch each module once by id list, and look the rows up in a map. Never one call or query per record: not in the browser, not in a function (`callAction`, `db.query`), not in a Facilio script (`fetch` / `fetchFirst` inside `for each`).
3. **Load only what changed.** Totals and counts reload when the month or filter changes; rows reload on page and tab. Count with a count, never by fetching rows. One read per batch.
4. **Bound every query** by the page, the batch or a date, and filter by id, number or lookup. Never `contains` / `LIKE '%…%'` on a module that keeps growing.
5. **Size every call to finish in about 30 s**: items per call × time per item. Longer work goes to a job (≤ 15 min per fire, `build-jobs`) that resumes from a cursor.
6. **Keep server scripts in the app.** A Facilio script the app runs through a connection lives in the project (for example `scripts/<namespace>/*.fs`) and is pushed in the same release as `facilio vibe deploy`.
7. **Check before every deploy** with the reference's checklist, and record the busiest flow's numbers in the app's knowledge (`knowledge/technical/`).

## Triggers

"server load", "scalability", "will it scale", "SQL load", "DB time", "database load", "N+1", "too many calls", "same API called again", "slow function", "function timeout", "gateway timeout", "the screen says Stopped", "batch size", "how many rows per call", "re-reads the whole month", "count rows", "LIKE", "contains filter", "index", "job takes too long", "job backlog", "data keeps growing", "clean-up", "retention", "wall screen", "TV dashboard left open", "memory keeps growing", "build review score", "Server Load & Scalability", "publish gate".

## How the review scores it

| Review rule | What it means for you |
|---|---|
| Category 🏗 Server Load & Scalability, 25% of the score | It weighs more than any other category |
| Below 75 in that category | ⛔ Not published, whatever the overall score |
| Required Change (−20, caps the category at 49) | On a page load, click, batch or job fire: an N+1 read, a read that grows with history and has no page, batch or date bound, or the same API called again for data the code already holds |
| Important (−7) | Cost that grows with records, batches × records or months of history |
| Small (−2) | A fixed extra cost that does not grow |

## References

| Reference | Load when… |
|-----------|------------|
| `references/server-load-basics.md` | Designing a screen, batch or job; before a deploy; a call is slow, hits a gateway timeout or a 429; the review flags server load |
| `build-app` → `references/best-practices.md` | The wider performance and security rules this skill builds on |
| `build-connections` → `references/api-efficiency.md` | Bulk and list actions, paging, caching, rate limits and backoff |
