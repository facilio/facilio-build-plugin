---
name: build-jobs
description: "Automation for a Vibe app — schedule a built server function to run on a recurring schedule (cron or fixed interval) with no browser open, via `facilio vibe jobs create / list / get / update / pause / resume / delete`. Each fire runs as the app's dedicated public user with full DB + connections access. Trigger on 'run this every day/hour', 'schedule a job', 'daily report', 'nightly cleanup', 'poll every N minutes', `facilio vibe jobs`, `--cron`, `--interval`, 'job keeps failing', or any recurring server-side work. Hard bounds: minimum 15-minute interval, maximum 15-minute timeout, and the app must be promoted to production first."
metadata:
  version: "0.2.0"
---

## How It Works

1. **Confirm prerequisites** — the app exists, the target function is **built** (`facilio vibe function build <name>`), and **the app has been promoted to production**. Scheduled jobs target the prod physical function; a preview-only app lands the row but every fire fails with "function not found".
2. **Pick cron or interval** — exactly one. Cron when wall-clock timing matters ("9 AM daily"); interval when "roughly every N minutes" is enough. Load `references/jobs-basics.md` for the command surface.
3. **Respect the hard bounds** — interval ≥ 900 s (15 min); timeout ≤ 900 s (15 min, also the default). The CLI rejects cron expressions whose consecutive fires are < 15 min apart.
4. **Wire the payload** — `--payload '<json>'` is forwarded verbatim as the handler's `args` every fire. Use it to distinguish scheduled from manual runs (e.g. `{"source":"scheduled"}`).
5. **Observe and recover** — `facilio vibe jobs get <name>` shows last-run outcome + error. A failed fire is recorded but the job keeps firing (no backoff). If broken, `pause`, fix, `resume`.

## Triggers

Use this skill for: "schedule a job", "run every day/hour/N minutes", "daily/weekly report", "nightly cleanup", "cache refresh", "polling job", `facilio vibe jobs`, `facilio vibe job`, `--cron`, `--interval`, "job failed", "pause/resume a job", or recurring server-side work with no user present.

## Security Checklist

- **Not for reacting to a user click** — that stays `vibe.executeFunction` from the browser. Jobs are for recurring, browser-independent work.
- **Two hard product bounds, enforced on create/update:** minimum interval 15 min (`intervalSeconds >= 900`), maximum timeout 15 min (900 s). Cron with sub-15-min consecutive fires is rejected.
- **Must be promoted to production** before scheduling, and the function must be built. Confirm the target app before `job create` — it changes live state.

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/jobs-basics.md` | Full `facilio vibe jobs` lifecycle (create/list/get/update/pause/resume/delete), cron vs interval, the 15-min bounds, payload→args mapping, the failure model, and multi-server safety. |
