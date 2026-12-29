---
name: build-accounts
description: "Manage WHICH Facilio account a Vibe app is built into — the Facilio CLI keeps multiple named account profiles (e.g. `default`, `northwind`, `contoso-sandbox`), each signed in to one Facilio org/region, with one active at a time. Everything you build and deploy goes into the ACTIVE profile's org. Trigger on 'connect the northwind account', 'disconnect the northwind account', 'log out of X', 'remove/forget an account', 'is contoso sandbox connected?', 'which account am I in', 'switch account', 'log in to another org', 'add a sandbox', `facilio accounts`, `facilio switch`, `facilio whoami`, `facilio login`, `facilio logout`, `--profile`, or any 'which org / which account / which environment' question. Before building or deploying, if more than one profile is saved, CONFIRM the target account with the user; before disconnecting one, confirm too."
metadata:
  version: "0.2.0"
---

## How It Works

The Facilio CLI stores **named account profiles**. Each profile is a saved sign-in to one Facilio org in one region. One profile is **active** at a time (`facilio whoami` shows it, `*` marks it in `facilio accounts`). **Whatever you build, deploy, or query goes into the active profile's org** — so the account is a decision, not a detail.

1. **See what's connected** — `facilio accounts` (alias `ls`) lists saved profiles and marks the active one; `facilio whoami` shows the active profile's user, org region, and URLs. Load `references/accounts.md` for the full surface.
2. **"Connect the X account" → check first, then act.** Run `facilio accounts`. If a profile for X already exists, confirm it's the right org (check the email/region) and `facilio switch <profile>`. If not, pick a clear profile name and sign in under it: `facilio login --profile <name>`.
3. **"Is Y already connected?" → look it up and answer plainly.** Check `facilio accounts` for a matching profile; report yes/no with the email + region, don't just dump the list.
4. **Confirm before building.** If more than one profile is saved, do NOT silently build into whatever is active. Show the active account and ask the user to confirm (or pick) before `app create` / `deploy` / `db import`.
5. **Target one command without switching** — `facilio --profile <name> <command>` (or `FACILIO_PROFILE=<name>`) runs a single command against a profile without changing the active one.
6. **"Disconnect the X account" → confirm, then log it out.** `facilio logout --profile <name>` disconnects a specific account; `facilio logout` the active one; `facilio logout --all` every account. It's reversible only by signing in again, so **confirm first** — name the account and, if it's a production account, double-check.

## Triggers

Use this skill for: "connect the <customer> account", "disconnect the <customer> account", "log out of <customer>", "remove / forget an account", "add a sandbox / another org", "is <customer> sandbox connected?", "which account/org/environment am I in?", "switch account", "log in to a different org", "log out", `facilio accounts`, `facilio switch`, `facilio whoami`, `facilio login`, `facilio logout`, `--profile`, `FACILIO_PROFILE`, or any question about which Facilio org an app will be built into.

## Talking to a business user

- **Say the account, not the profile mechanics.** "You're connected to Northwind (ops@northwind.example, US). Want me to build there, or connect a different account?" — not "the active profile is `northwind`."
- **The only manual step is the browser approval on login.** Say so: *"A browser window opens once so you approve access — that's it."*
- **Name new profiles the obvious way** — the customer and environment: `northwind`, `contoso-sandbox`, `northwind-prod`. Short and human.
- **Never guess the org.** If it's unclear which account they mean, ask — building into the wrong org is a real mistake.

## Security Checklist

- **Confirm the target account before any state-changing command** (`app create`, `deploy`, `db import`, `job create`) whenever more than one profile is saved. Building into the wrong customer's org is worse than a small extra question.
- **Confirm before disconnecting.** `logout` revokes the session and removes stored credentials — reversible only by signing in again. Name the account you're about to disconnect and confirm; never `logout --all` without an explicit ask.
- **Sandbox vs. production are different accounts** — treat "prod" profiles with extra care and confirm explicitly before deploying to one.
- **Never handle passwords.** Sign-in is the browser OAuth flow; the user approves. For CI, `--api-key -` reads the key from stdin (never in shell history) — but that's a Vibe-only session (no connections).

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/accounts.md` | Full `facilio accounts / whoami / switch / login / logout` surface, creating a named profile, `--profile` / `FACILIO_PROFILE` per-command targeting, regions, and the two worked examples (connect a new account; check if one is connected). |
