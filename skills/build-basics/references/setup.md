# Vibe setup — prerequisites, install, login

Get Node + the `facilio` CLI on PATH, keep it current, and authenticate once. Do these in order; the agent handles the environment — don't offload setup onto the user.

## 0. Prerequisite: Node.js ≥ 20 + npm — install it yourself, never ask

The CLI and SDK need **Node.js ≥ 20** and npm. If the machine (or the Cowork/cloud sandbox) doesn't have them — or `node -v` is older than v20 — **install them yourself; do not ask the user, do not link them to nodejs.org, do not stop and wait.**

Detect first:

```bash
command -v node && node -v
command -v npm && npm -v
```

If missing or `< v20`, bootstrap with `nvm` (macOS/Linux, no sudo, installs into `$HOME`):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"   # load into THIS shell
nvm install --lts && nvm use --lts
node -v && npm -v                                                              # verify
```

Platform fallbacks:
- **Windows (PowerShell):** nvm-sh doesn't work — `winget install OpenJS.NodeJS.LTS`, or scoop: `iwr https://get.scoop.sh -useb | iex; scoop install nodejs-lts`.
- **Locked-down corporate Linux** (`curl | bash` blocked): use `fnm` from its release tarball, or extract a Node binary from `https://nodejs.org/dist/v20.x.x/node-v20.x.x-linux-x64.tar.xz`.
- **Inside a Docker / dev container:** use the distro package manager (`apt-get install -y nodejs npm`, `apk add nodejs npm`) — nvm in a container is wasteful.

Only escalate to the user if **every** automated path fails (no internet, no shell write access). Then give the exact one-liner to run — never "go install Node."

## Install

**Always clear the npm cache first, then install.** A stale cache can hand you an old CLI that is missing current commands and deploy behaviour.

```bash
# 1. Clear the cache so npm resolves the real latest version
npm cache clean --force

# 2. CLI — install globally so `facilio` is on PATH
npm install -g @facilio/cli@latest

# 3. SDK — install per project
npm install @facilio/vibe-sdk@latest
```

Verify: `facilio --version` must be **0.19.0 or newer** — the release these skills are written against. What each release added, so you know what an older CLI is missing:

| CLI | Adds |
|-----|------|
| 0.12.1 | Knowledge shipped with every deploy |
| 0.13.0 | Knowledge as a `knowledge/` folder (the recommended layout) |
| 0.14.0 | `facilio vibe pull` / `facilio vibe knowledge pull` — an app's deployed source and knowledge back |
| 0.15.0 | `app list` / `app get` show each app's project (own / shared) and who can open it |
| 0.16.0 | `facilio vibe share-link` — a one-time link that opens the app signed in as you |
| 0.17.0 | `app create --category … --pwa`, `app update` (category, `--pwa` / `--no-pwa`), `app categories` |
| 0.18.0 | `facilio vibe payments` — an app's payment settings, transactions and payment handler |
| **0.19.0** | `facilio vibe function run --prod` — run the published copy of a function |

If it is still older after a clean install, npm's registry mirror is lagging: install the version explicitly with `npm install -g @facilio/cli@0.19.0` (or whatever `npm view @facilio/cli version` reports, if newer).

## Keep it up to date (do this first)

Older CLI/SDK versions are missing commands (`facilio vibe db`, `facilio vibe function`), deploy behaviour (the knowledge file, CLI 0.12.1+) or SDK methods. **Clear the npm cache first, every time**, so version lookups and installs aren't served stale:

```bash
npm cache clean --force               # ALWAYS first — avoid stale cached version info
npm view @facilio/cli version         # latest published CLI
npm view @facilio/vibe-sdk version    # latest published SDK
facilio --version                     # what you have installed (needs ≥ 0.19.0)

npm install -g @facilio/cli@latest    # upgrade the CLI
npm install @facilio/vibe-sdk@latest  # upgrade the SDK in the project
facilio --version                     # confirm the upgrade landed
```

`npm view` can trail a fresh release by a while even after clearing the cache (the registry's summary is served from a CDN). If `facilio --version` is still below 0.19.0 after the steps above, pin it: `npm install -g @facilio/cli@0.19.0`.

**With nvm, each Node version has its own global CLI.** Switch to Node 20 or newer first (`nvm use 20`, or any newer one installed), then install. An `EBADENGINE` warning means the CLI went onto an older Node: switch and install again. Leave the user's default Node as it is; other projects may need it.

## Global-install permission errors

If `npm install -g` fails on permissions, **do NOT run `sudo npm install -g`** and do NOT ask the user. Pick the first that works:

```bash
# Option A — point npm's global prefix at the user's home dir
mkdir -p ~/.npm-global
npm config set prefix ~/.npm-global
export PATH="$HOME/.npm-global/bin:$PATH"
npm install -g @facilio/cli

# Option B — skip global install, run via npx (slower first call, no privilege escalation)
npx @facilio/cli login
npx @facilio/cli vibe app create
npx @facilio/cli vibe deploy
```

If Node was bootstrapped via nvm, `npm install -g` already works without sudo (nvm keeps node and its global dir under `$HOME`).

## Plain HTML (no bundler) — existing single-file apps only

New apps are Vite projects and import the SDK: `import { createVibe } from '@facilio/vibe-sdk'`. Use this CDN script only to keep an existing single-file HTML app in its structure. `unpkg.com` is allowed, so the script loads with no extra setup.

```html
<script src="https://unpkg.com/@facilio/vibe-sdk"></script>
<script>const vibe = VibeSDK.createVibe();</script>
```

## Login

```bash
facilio login      # OAuth2 device flow — opens the browser; user clicks Approve once
facilio whoami     # confirm the active session, org, and user
facilio logout
```

- One login covers **Vibe and Connections** — no separate token or config.
- The token lands in the OS keychain (macOS Keychain / Linux Secret Service / Windows DPAPI); on systems without one it falls back to `~/.facilio/credentials.json` (chmod 600).
- The device flow works on laptops, over SSH, and inside containers. The single human step is the browser Approve click.
- **CI / non-interactive:** `facilio login --api-key -` (reads the key from stdin). Note: an `--api-key` session covers `facilio vibe` only — **not** `facilio connections`, which needs the OAuth login.
- **Multiple orgs / customers?** The CLI keeps several **named account profiles** and switches between them (`facilio accounts` / `facilio switch`). For "connect the X account", "which org am I in?", or confirming the target account before building, see the `build-accounts` skill.

## Claude Cowork / cloud sandbox

Cowork runs on the **same Claude Code plugin system**, so this plugin (`facilio-build`) installs there the same way (`/plugin marketplace add …` → install → reload). Because everything runs through the `facilio` shell CLI, the Cowork session must be able to:

1. **Run shell commands and install the CLI** — Node ≥ 20 + npm (see §0; the agent bootstraps Node itself if the sandbox lacks it), so `npm install -g @facilio/cli` works and `facilio` lands on PATH.
2. **Complete a login** — `facilio login` uses the OAuth2 **device flow** (prints a URL + code), which is headless/cloud-friendly. The one human step is the browser Approve click. Connections need this OAuth login; `--api-key` covers `facilio vibe` only.
3. **Re-run install + login per session if the sandbox is ephemeral** — unless `~/.facilio` credentials persist across sessions, redo §0–§1 and `facilio login` at the start of each Cowork session. Check first with `facilio whoami`; only re-login if it reports no session.

The `facilio` CLI is identical across Claude Code, Cowork, Cursor, and Codex — only plugin registration and the environment prerequisites differ.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `command not found: node` / `npm` | No Node in the (often ephemeral) sandbox | Bootstrap via nvm (§0) — install it yourself, don't ask the user |
| `node -v` is `< v20` | Node too old for the CLI/SDK | `nvm install --lts && nvm use --lts` (§0) |
| `command not found: facilio` | CLI not installed or not on PATH | `npm cache clean --force && npm install -g @facilio/cli@latest`; if installed via a custom prefix, add its `bin` to PATH (`export PATH="$(npm bin -g):$PATH"`) |
| `EACCES` / permission denied on `npm install -g` | System-owned global `node_modules` | Use the `~/.npm-global` prefix or `npx` — never `sudo` |
| `facilio vibe db` / `function` "unknown command" | Outdated CLI | `npm cache clean --force` then `npm install -g @facilio/cli@latest` |
| `facilio connections` fails after `--api-key` login | API-key sessions don't cover Connections | Run the interactive `facilio login` (OAuth device flow) |
| Logged out at the start of a Cowork session | Ephemeral sandbox didn't persist `~/.facilio` | Re-run `facilio login`; check with `facilio whoami` first |
| `curl \| bash` blocked (corporate Linux) | Locked-down network | Use `fnm` tarball or a direct Node binary (§0 fallbacks) |
| Version lookup shows an old release | Stale npm cache | `npm cache clean --force` before `npm view` |
| Still below 0.19.0 after a clean `@latest` install | Registry summary lagging a fresh release | `npm install -g @facilio/cli@0.19.0` (exact version) |
| `EBADENGINE … required: { node: '>=20' }`, or the version goes back to an old one after switching Node | The CLI was installed under another Node version | `node -v`; `nvm use` Node 20 or newer, then `npm install -g @facilio/cli@latest` |
| `app create` / `app update` rejects `--category` or `--pwa`; `app categories` "unknown command" | CLI older than 0.17.0 | Update the CLI as above |
| `facilio vibe share-link` "unknown command" | CLI older than 0.16.0 | Update the CLI as above |
| `deploy` prints no `Knowledge: …` line / never asks for knowledge | CLI older than 0.12.1 | `npm cache clean --force && npm install -g @facilio/cli@latest`, then check `facilio --version` |
| `facilio vibe pull` / `knowledge pull` "unknown command" | CLI older than 0.14.0 | Update the CLI as above |
| `"knowledge": "knowledge/"` fails with *must be a Markdown file ending in .md* | CLI older than 0.13.0 | Update the CLI as above; if 0.13.0 isn't available yet, use a single `KNOWLEDGE.md` (`references/knowledge.md` → *Single-file fallback*) |
