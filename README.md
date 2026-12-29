# Facilio Build — Agent Skills

AI-agent skills for building and shipping **Facilio Vibe** apps — custom business apps on top of the Facilio CMMS — and for placing them on Facilio screens as **Connected Apps**. Compatible with **Claude Code**, **Codex**, and **Cursor** (and any agent that reads Markdown skills).

**Built for customer-facing teams, forward-deployed engineers, and business users — not just developers.** Once this plugin is added, someone can simply say:

> "build me a custom app in Facilio"
> "build me a vibe app"
> "build a vibe for tracking certificate expiries"

…and the agent takes it from that sentence to a working, deployed app — talking in **outcomes, not CLI jargon**, asking only a couple of business questions, and doing all the mechanics itself. The one manual step is a single browser login; at the end you get a preview link and publish to your team with one click.

The entire Facilio surface is the `facilio` CLI (`facilio vibe …` + `facilio connections …`) and the `@facilio/vibe-sdk`. **There is no MCP server** — all Facilio data access is discovered with the `facilio connections` CLI and called from the app's server functions (`vibe.executeFunction` from the browser). Browser `vibe.executeAction` is deprecated.

## What's inside

A routing skill (`build-app`) that dispatches to focused per-feature skills:

| Skill | Covers | Status |
|-------|--------|--------|
| `build-accounts` | Which Facilio account/org to build into — named profiles, connect/switch, "is X connected?", confirm before building | ✅ |
| `build-basics` | Install/login, `vibe.json`, deploy, apps, `@facilio/vibe-sdk` | ✅ |
| `build-connections` | Read/write Facilio data & 1000+ apps — the data layer (**MCP replacement**) | ✅ |
| `build-foql` | FOQL for analytics only — one read-only `select … group by …`, run in a function, for CMMS counts, totals, breakdowns and dashboards instead of fetching and counting records | ✅ |
| `build-server-load` | Server load and scalability — per-flow cost, no N+1 or repeat API calls, bounded queries, ~30 s calls, long-run growth; the build review's 25% category and publish gate | ✅ |
| `build-db` | App-private Postgres — tables, CSV import, backward-compatible migrations | ✅ |
| `build-functions` | Server functions (`@facilio/studio-functions`) — where every connection call runs, plus SQL; called with `vibe.executeFunction` | ✅ |
| `build-jobs` | Scheduled automation (cron / interval) | ✅ |
| `build-webhooks` | Incoming webhooks — another system calls a token-secured URL that runs a function handler; request logs, token rotation | ✅ (CLI v0.11.0+) |
| `build-connection` | Expose the app's *logic* as a Facilio connection — other Vibe apps / Facilio products / agents call its handlers | ✅ (CLI v0.7.0+) |
| `build-connected-app-setup` | Run the app's *UI* natively inside Facilio as a Connected App | ✅ (`facilio vibe app connect` or the Studio toggle) |
| `build-connected-app` | Choose where an app appears in Facilio and make it show — menu pages, record tabs, custom buttons, forms, top bar, filters; also Connected Apps not built with Vibe | ✅ (some placements need a step in Facilio Setup; the skill says which) |
| `build-custom-filter` | Make the app a filter on a list view or dashboard tab — `resolve` / `defaults` actions, picker page, custom filter widgets | ✅ (needs connected-app addon + connection) |
| `build-ai-agents` | LLM agents in an app — stateful memory, structured output, file attachments | ✅ (CLI v0.9.0+) |
| `build-files` | The app's runtime file store — upload / list / download / delete, `fileId` handling | ✅ (SDK v0.2.1+) |
| `build-payments` | Card, UPI and wallet payments into the owner's own Stripe account — `VibePayments` in a function, `vibe.payments.mount` in the page, a payment handler for status changes, refunds; owner set-up in the Studio Payments tab | ✅ (SDK 0.4.0+; `facilio vibe payments` needs CLI 0.18.0+) |
| `build-websocket` | Real-time updates over WebSocket — `vibe.subscribe` in the browser, `VibeEvents.publish` from a function | ✅ (SDK v0.3.0+) |
| `build-notifications` | Push notifications to users' phones in the Facilio Store mobile app — sent from a function, job or webhook; images, buttons, reply, digest | ✅ (Facilio Store 1.0.4+) |
| `build-frontend` | Build or review the app's front-end, standalone or inside Facilio — Vite + React 19 for new apps, existing single-file HTML Connected Apps kept as they are, FDS/DSM, host checks only when embedded; phone apps / PWA in the Facilio Builds mobile app and the `theme` key in `localStorage` | ✅ |

Each skill is a thin `SKILL.md` (routing + rules) that lazily loads detailed `references/*.md` only when needed.

## Layout

```
.
├── .claude-plugin/     # Claude Code: marketplace.json + plugin.json (with hooks)
├── .cursor-plugin/     # Cursor: plugin.json → skills + hooks
├── .codex-plugin/      # Codex: plugin.json → AGENTS.md context + skills + hooks
├── hooks/              # auto-approve `facilio …` CLI + this plugin's skills (per agent)
├── skills/             # build-app (router) + build-* feature skills
├── AGENTS.md           # agent rules (also the Codex context file)
└── README.md
```

## Install

### Claude Code

```bash
# add this repo as a plugin marketplace, then install the facilio-build plugin
/plugin marketplace add facilio/facilio-build-plugin
/plugin install facilio-build@facilio-build-plugin
```

If you already have an older Facilio plugin for building apps, uninstall it first, or similar skills show up twice.

### Claude Cowork

Cowork runs on the same Claude Code plugin system — install it the same way (`/plugin marketplace add …` → install → reload). The Cowork session needs shell access + Node ≥ 20; the `build-basics` skill bootstraps Node itself if the sandbox lacks it, then installs the CLI and runs `facilio login` (headless-friendly device flow). Ephemeral sandboxes may need install + login re-run each session — see `skills/build-basics/references/setup.md` § "Claude Cowork / cloud sandbox".

### Cursor

`.cursor-plugin/plugin.json` declares the `skills` and `hooks` paths (Cursor's documented plugin manifest). Install via the Cursor plugin marketplace, or point Cursor at this directory.

### Codex

Codex reads root `AGENTS.md` as context and loads skills under `skills/`; `.codex-plugin/plugin.json` is the Codex plugin manifest (`skills`, `interface`, `hooks`).

### Prerequisites (any agent)

**The agent sets these up for you — you shouldn't need to run anything by hand.** Under the hood:

```bash
node -v                        # needs ≥ 20; the agent bootstraps it via nvm if missing
npm cache clean --force                   # always first, so npm doesn't serve a stale version
npm install -g @facilio/cli@latest        # the `facilio` CLI on PATH (needs 0.19.0+)
facilio login                  # OAuth2 device flow — the one browser-approve step
```

See `skills/build-basics/references/setup.md` for the full recipe: Node bootstrap (+ Windows/corporate/Docker fallbacks), no-sudo / `npx` fallbacks, Cowork sandbox notes, and a troubleshooting table.

## Authoritative source

Always the latest guide: **https://facilio.com/developers/docs/vibe/llms.txt**

## License

Apache-2.0.
