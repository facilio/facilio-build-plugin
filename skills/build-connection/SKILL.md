---
name: build-connection
description: "Expose the Vibe app itself AS a first-class Facilio connection integration, so OTHER Vibe apps, Facilio products, integrations, and AI agents can call its function handlers as actions — via `facilio vibe connection` (alias `conn`): enable the provider, register actions from built handlers, edit/toggle them, then flip the connection's visibility on in the Facilio Vibe UI (just a visibility toggle). Trigger on 'expose my app as a connection', 'let other vibe apps use my app', 'make my app callable by Facilio products', 'register my function as an action', 'let agents call my app', `facilio vibe connection`, `facilio vibe conn`, `connection actions create`, or publishing app logic to the Connections catalog. Requires `@facilio/cli` v0.7.0+. Not for consuming other connections (use build-connections) or browser-only calls (use build-functions)."
metadata:
  version: "0.2.0"
---

> **Available today.** The CLI (`@facilio/cli` v0.7.0+) does the real work — enable the connection and register its actions. Making it **visible** to other apps/products is just a **visibility toggle in the Facilio Vibe UI** (not a separate publish pipeline). If `facilio vibe connection` isn't listed under `facilio vibe --help`, update the CLI (`npm cache clean --force && npm install -g @facilio/cli@latest`, see `build-basics`).

## How It Works

1. **Decide it's the right tool** — reach for this only when **another Vibe app, a Facilio product, an integration, or an AI agent** needs to invoke this app's logic (not just this app's own frontend). Browser-only workflows stay on `vibe.executeFunction` (`build-functions`). To surface the app's *UI* inside Facilio (not its logic), use `build-connected-app-setup` instead.
2. **Enable the provider once** — `facilio vibe connection enable` turns the current app into a connection on connections-server (idempotent).
3. **Register actions from built handlers** — `facilio vibe connection actions create …` maps a `--function`/`--handler` pair into the connection with input/output schemas. The referenced function must already be **built**. Load `references/connection-basics.md`.
4. **Edit / toggle** — update metadata or actions; re-target with `--function` + `--handler` **together**.
5. **Make it visible in the Facilio Vibe UI** — the CLI registers the actions; a simple **visibility toggle** in the Facilio Vibe UI is all it takes to make the connection visible to other apps/products.

## Triggers

Use this skill for: "expose my app as a connection", "make my app an action provider", "register a function as an action", "let other apps/agents call my app", `facilio vibe connection`, `facilio vibe conn`, `connection enable`, `connection actions create/update/list/get`, or publishing app logic into the Connections catalog.

## Security Checklist

- **`--function` and `--handler` must be passed together** on `actions update` — they rewrite the derived `request_template`. One without the other is rejected.
- **The referenced function must be built** (`facilio vibe function build <name>`) — otherwise the action exists but fails at call time.
- **Visibility is a UI toggle** — the CLI registers the connection and its actions; a visibility toggle in the Facilio Vibe UI makes it visible to others. `update` with no updatable flags is rejected.
- **Always give each action a real `--input-schema`, `--output-schema`, and `--description`** (JSON Schema as a JSON string). They're optional to the CLI, but other apps and AI agents build arguments and pick actions purely from this metadata — a missing schema means callers can't call it correctly.
- **Set `--type` honestly** — `read` / `write` / `destructive`. Callers gate behavior (and confirmation prompts) on it; don't label a mutating handler `read`.

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/connection-basics.md` | The full `facilio vibe connection` lifecycle — enable, metadata update, `actions create/update/list/get`, input/output schemas, drafts + the UI visibility toggle, and the re-target rules. |
