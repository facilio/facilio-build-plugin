# Scheduled jobs

An app can schedule one of its **built** functions to run on a recurring schedule (cron or fixed-interval) with no browser open. Each fire executes as the app's dedicated public user — same identity, tokens, and DB access as inside `vibe.executeFunction`. App-scoped and driven entirely from the CLI.

> **If a scheduled job reads/writes Facilio CMMS data**, it runs as the app's **agent user** — so that agent user must be added in the Facilio CMMS with the needed permissions, or the job's CMMS calls fail. Grant least privilege. See `build-connections` and `build-basics` → `vibe-studio.md` (Agent user).

## When to reach for a job (vs. a browser call)

- Recurring server-side work — daily reports, hourly polls, nightly cleanup, cache refresh, sync jobs.
- Anything the browser can't be relied on to trigger (tab closed, nobody signed in).
- **Not** for reacting to a user click — that's `vibe.executeFunction` from the browser.
- **Not** for reacting to an event in another system that can call a URL — that's an incoming webhook (`build-webhooks`). Poll from a job only when the source can't call you.

## Prerequisites

1. The app exists (`facilio vibe app create`).
2. The function is built (`facilio vibe function build <name>`).
3. **The app has been promoted to production.** Jobs always target the **production** copy of the function (on shared-project apps its physical name is `<name>_<uuid>`; own-project apps keep the plain name in their own production project), and read and write **production** data; preview functions are dev-loop artifacts and are deliberately not schedulable. Scheduling on a preview-only app lands the row but every fire fails with "function not found".

## Two hard bounds — enforced on every create/update

1. **Minimum interval between fires: 15 minutes** (`intervalSeconds >= 900`). For cron, the CLI parses the expression and rejects it if two consecutive slots are < 15 min apart.
2. **Maximum timeout per fire: 15 minutes (900 s)** — also the default. A longer fire is cancelled and recorded as failed.

## Lifecycle — create → observe → (pause/resume) → delete

```bash
# Cron — every day at 9 AM (org timezone; falls back to UTC). 6-field Spring cron.
facilio vibe jobs create daily-report \
  --function sendDailyReport \
  --handler default \
  --cron '0 0 9 * * *' \
  --payload '{"recipients":["ops@example.com"]}' \
  --timeout 300

# Interval — every 30 min, minimum viable flags
facilio vibe jobs create healthcheck --function pingUpstream --interval 1800

# Observe
facilio vibe jobs list                        # NAME / FUNCTION / SCHEDULE / STATUS / LASTRUN
facilio vibe jobs get  daily-report           # full detail incl. last-run outcome + error

# Modify (partial PATCH — pass only what changes; --cron and --interval are mutually exclusive)
facilio vibe jobs update daily-report --cron '0 30 9 * * *'
facilio vibe jobs update daily-report --payload '{"recipients":["ops@example.com","cto@example.com"]}'

# Hold / resume without losing config
facilio vibe jobs pause  daily-report         # stops firing; scheduler row cancelled, DB row kept
facilio vibe jobs resume daily-report         # re-schedules; first fire at "now + interval"

# Remove
facilio vibe jobs delete daily-report
```

Aliases: `job` (jobs), `ls` (list), `show` (get), `rm` (delete). Every command accepts `--app <linkName>` (default: `vibe.json`'s `app`). Optional create flags: `--timeout <s>` (≤900), `--paused` (create paused).

## Payload → function args

Whatever JSON you pass as `--payload` is forwarded verbatim as the handler's `args` at every fire — read exactly as from a browser `vibe.executeFunction(fn, handler, args)` call. Use it to distinguish scheduled fires from manual ones: send `{"source":"scheduled"}` from cron, `{"source":"manual"}` from the browser.

## Cron vs interval

- **Cron** — timing matters to the outside world ("9 AM daily", "1st of the month", "Monday 8 AM"). Fires align to wall-clock ticks. 6-field Spring cron (`sec min hour day month weekday`).
- **Interval** — the exact moment doesn't matter ("roughly every N minutes"). Fires spaced by *interval* after the previous one *completes*.

## Failure model — deliberately simple

A failed fire (function threw, timed out, DB down, …) is recorded as `LAST_RUN_STATUS=FAILED` with `LAST_RUN_ERROR=<msg>`, and the job **keeps firing on schedule** — no backoff, no max-retries pause. If a job is broken: `facilio vibe jobs pause <name>`, fix the function or payload, then `resume`. `facilio vibe jobs get <name>` is the fastest way to see the last-run outcome — check it before adding logs.

## Multi-server safety

Each job maps to a row in the platform's `scheduled_tasks` table; multiple vibe-server pods coordinate via `SELECT ... FOR UPDATE SKIP LOCKED` so exactly one pod fires each due row. Nothing to configure — scaling out is automatic and duplicate fires can't happen for a healthy pod.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| Every fire: "function not found" | App not promoted to production (jobs target prod function) | Promote the app in the platform, then the job fires against the prod function |
| Create rejected: interval too small | `--interval` < 900 | Use ≥ 900 s |
| Create rejected: cron too frequent | Consecutive cron fires < 15 min apart | Space the schedule ≥ 15 min |
| Fire cancelled mid-run | Exceeded the 900 s timeout | Shorten the work or split it; `--timeout` max is 900 |
| Fire hits the connections rate limit | Full rescan, or one call per record each fire | Process only records changed since a stored cursor, use list/bulk actions, and cap each fire to a small fixed chunk (`build-connections` → `references/api-efficiency.md` → *When N calls really can't be avoided*) |
| `--cron` and `--interval` both set | They're mutually exclusive per call | Pass exactly one |
| Job silently not firing | It was paused | `facilio vibe jobs get <name>` to check STATUS; `resume` |
