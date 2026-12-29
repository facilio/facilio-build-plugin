# Facilio account profiles

The Facilio CLI keeps **named account profiles** — each a saved sign-in to one Facilio org in one region. One profile is **active** at a time, and every `facilio vibe …` / `facilio connections …` command runs against the active profile's org. Managing accounts is one login per org, then a quick switch between them — no re-entering credentials.

## Commands

```bash
facilio accounts                 # alias: ls — list saved profiles; * marks the active one
facilio whoami                   # active profile: user, region, and resolved Vibe/MCP URLs
facilio switch [profile]         # make a profile active (interactive picker if omitted)
facilio login --profile <name>   # sign in and SAVE under a chosen profile name (creates it if new)
facilio logout --profile <name>  # DISCONNECT a specific account (targets it via the global --profile flag)
facilio logout                   # disconnect the active account
facilio logout --all             # disconnect every saved account
```

Per-command targeting (run one command against a profile **without** changing the active one):

```bash
facilio --profile northwind vibe deploy      # global --profile flag, before the command
FACILIO_PROFILE=northwind facilio vibe deploy # or the env var
```

### `facilio accounts` output

```
→ Saved profiles (2):
    default — me@example.com
      region US · browser sign-in (OAuth device flow)
  * northwind — ops@northwind.example
      region US · browser sign-in (OAuth device flow)
  Switch with `facilio switch <profile>`.
```

The `*` is the active profile. Each row is `<profile-name> — <email>`, then region + auth type.

## Login options (for a new profile)

```bash
facilio login --profile <name>                  # browser OAuth device flow (default; one approval click)
facilio login --profile <name> --region UK      # pick the region (US, UK, AE, AU, …); defaults to US
facilio login --profile <name> --server <url>   # pin the vibe-server URL (overrides the region table)
facilio login --profile <name> --api-key -      # CI: read an API key from stdin (Vibe-only session, no connections)
```

- **Region matters** — a profile is bound to a Facilio region. If the customer's org is in the UK/AE/AU DC, pass `--region` on login. Confirm the region with `facilio whoami` afterward.
- The browser approval is the **only** manual step; everything else is automated.

## Naming profiles

Pick short, obvious names — the customer and (if relevant) the environment:

| Intent | Good profile name |
|--------|-------------------|
| Northwind's org | `northwind` |
| Northwind's sandbox | `northwind-sandbox` |
| Contoso sandbox | `contoso-sandbox` |
| Contoso production | `contoso-prod` |

Keep sandbox and production as **separate profiles** so a deploy can never hit the wrong environment by accident.

## Worked example 1 — "Connect the Northwind account to develop a Vibe app"

Check before creating anything:

```bash
facilio accounts            # is there already a `northwind` profile?
```

- **If it exists** — confirm it's the right org (does the email/region match Northwind?), then make it active:
  ```bash
  facilio switch northwind
  facilio whoami            # confirm: Northwind, correct region
  ```
  Tell the user in plain terms: *"You're already connected to Northwind (ops@northwind.example, US) — I'll build there."*
- **If it doesn't exist** — pick a clear name and sign in under it:
  ```bash
  facilio login --profile northwind
  ```
  Tell the user: *"I'll connect the Northwind account — a browser window will open once so you can approve access."* After login, `facilio whoami` to confirm the org/region, then proceed with `build-basics`.

## Worked example 2 — "Did Contoso sandbox already get connected?"

```bash
facilio accounts            # look for a contoso-sandbox (or similar) profile
```

Answer in plain language, not a raw list:

- **Yes:** *"Yes — Contoso sandbox is connected (ops@contoso.example, AU region). Want me to switch to it?"*
- **No:** *"No, I don't see a Contoso sandbox account connected yet. Want me to connect it? I'll sign you in under a `contoso-sandbox` profile — one browser approval."*

## Worked example 3 — "Disconnect the Northwind account"

`logout` targets a profile via the global `--profile` flag; without it, it disconnects the **active** account. It revokes the session and removes stored credentials — reversible only by signing in again — so confirm first.

```bash
facilio accounts                     # confirm the exact profile name (e.g. `northwind`)
# confirm with the user, then:
facilio logout --profile northwind     # disconnect just Northwind (works whether or not it's active)
```

Tell the user plainly: *"That disconnects the Northwind account — you'd sign in again to use it later. Go ahead?"* Then run it. If Northwind is the active account, the CLI falls back to another saved profile (or none) — check with `facilio whoami` afterward and tell them which account is now active. Never run `facilio logout --all` unless they explicitly ask to disconnect everything.

## Confirm before building

Before any state-changing command (`facilio vibe app create` / `deploy` / `db import` / `job create`), if **more than one profile is saved**:

1. Show the active account: *"I'm about to build into **Northwind** (ops@northwind.example, US)."*
2. Ask the user to confirm or pick another: *"Is that the right account, or should I switch?"*
3. Only then run the command. Never silently deploy into whatever happened to be active.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| Built/deployed into the wrong org | Active profile wasn't the intended account | `facilio switch <profile>`; confirm with `facilio whoami` before building |
| `facilio whoami` says not logged in | No active session for this profile | `facilio login --profile <name>` |
| New profile lands in the wrong region | Region defaults to US | Re-login with `--region <key>`; verify via `facilio whoami` |
| `connections` fails but `vibe` works | Signed in with `--api-key` (Vibe-only) | Use the browser `facilio login` (OAuth device flow) |
| Can't tell which profile a command used | Relied on the active profile implicitly | Pass `facilio --profile <name> …` or set `FACILIO_PROFILE` to be explicit |
| Disconnected the wrong account | `logout` hit the active profile instead of the intended one | Target explicitly: `facilio logout --profile <name>`; re-connect with `facilio login --profile <name>` |
| Accidentally logged out of everything | Ran `facilio logout --all` | Sign back in per account (`facilio login --profile <name>`); only use `--all` when you mean all |
