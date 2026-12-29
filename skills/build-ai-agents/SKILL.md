---
name: build-ai-agents
description: "LLM agents inside a Vibe app — model-backed handlers the app calls with plain text (and optional file attachments) and gets a reply, optionally shaped by a JSON output schema. Authored with `facilio vibe agent create / update / list / get / run / delete` (alias `agents`), invoked from the browser with `vibe.executeAgent(linkName, input, { fileIds })`. Covers stateful per-user memory, structured output, image + document attachments, and model/provider config. Trigger on 'add an AI agent to my app', 'call an LLM from my app', 'summarize/classify/extract with AI', 'AI chat in my Vibe app', 'chatbot', 'analyze this photo/PDF in my app', `facilio vibe agent`, `vibe.executeAgent`, '--stateful', '--output-schema', or agent/LLM behaviour inside a Vibe app. ALWAYS start by checking the `facilio-ai-studio` connection and running its `agent-list` action — the app may only use agents from that list; also trigger on 'which agents are available', 'reuse an existing agent', 'list our AI agents', `facilio-ai-studio`, `agent-list`, `run-agent-chat`, `list-available-models`, 'which model should the agent use'. Requires `@facilio/cli` v0.9.0+."
metadata:
  version: "0.5.0"
---

An **agent** is an LLM-backed handler registered against one Vibe app and addressed by a **logical name** you pick (`hello-agent`, `invoice-classifier`). You configure it once from the CLI — provider, model, role, instructions, optional output schema, optional per-user memory — and the app calls it from the browser with one SDK method.

Two things it is *not*: it is not deterministic business logic (that's `build-functions`), and it is not a data call (that's `build-connections`). Reach for an agent when the work is genuinely a **model call** — chat, classification, extraction, summarization, reading an image or a document.

## How It Works

1. **Check the surface exists** — agents need `@facilio/cli` **v0.9.0+**. `facilio vibe agent --help` is the version-accurate reference; run it if a flag doesn't behave as described here.
2. **Discover the available agents FIRST — this is mandatory.** Run `facilio connections search "list ai studio agents"`, confirm `facilio-ai-studio: ✓ connected` (else `facilio connections link facilio-ai-studio`), then `facilio connections execute facilio-ai-studio.agent-list --params '{}'`. **The app may only use agents that appear in that list**, addressed by each row's `flowAgentLinkName`. Reuse a listed agent that fits before creating anything; if the payload is `_truncated`, narrow with `facilio vibe agent list --app <app>` and confirm candidates with `facilio-ai-studio.v2-get-agent-by-link-name`. Load `references/agent-discovery.md` — it has the record fields, the truncation fallback, and how to call a team agent that isn't this app's own.
3. **Decide the three shape questions before creating anything** (only reached when no listed agent fits) — they're the whole design:
   - **Stateless or `--stateful`?** Stateful gives the signed-in user a persistent conversation across calls, reloads, and devices. **It is fixed at creation** — changing your mind means delete + recreate.
   - **Free-form or structured output?** If the app is going to read specific fields (`parsed.sentiment`), register an `--output-schema` — don't parse prose.
   - **Will it receive files?** Images and documents are attached at **runtime only**, via `fileIds` — see step 6.
4. **Create it and sanity-check from the CLI** — `facilio vibe agent create <name> --model-provider <provider> --model-name <modelName> …`, taking both from a row of `facilio connections execute facilio-ai-studio.list-available-models --params '{}'` (**never a model name from memory** — retired models are accepted by `create` and fail at run time; prefer an `openai` row, switch provider only if the user asks), re-verify it now resolves via `facilio-ai-studio.v2-get-agent-by-link-name`, then address it by the `link_name` that `create` prints: `facilio vibe agent run <linkName> --input "…"`. Verify a structured schema round-tripped exactly with `facilio vibe agent get <linkName>` **before** wiring UI to specific fields. **`create` is the only verb that takes the name** — `get`, `update`, `run` and `delete` all take the `link_name`.
5. **Call it from the app** — `await vibe.executeAgent(linkName, input)` for this app's own agents; a team agent from `agent-list` that isn't in this app's `facilio vibe agent list` is called through the connection instead (`create-chat-thread` → `run-agent-chat`, see `references/agent-discovery.md` §5). **The first argument is ALWAYS the `link_name`, never the agent name.** Take it from `agent create`'s output or the `LINK_NAME` column of `agent list` (`hello-agent_9f2c4a8b…`), and hardcode only that. The name is a **mutable** display label — anyone with Studio access can rename the agent, and every call site keyed on the name 404s the moment they do. The `link_name` is immutable for the life of the agent. The server resolves the app from the browser's host and, for stateful agents, resolves or mints the per-user thread itself. **The client never passes a thread id.**
6. **Know when a change is live.** On an **own-project app** every CLI verb works on the **preview** copy; the live host gets the agent, and every later change, only when the user **Publishes** — until then it answers `agent '<x>' is not published to production yet`. Preview and live keep separate conversations. On a **shared-project app** there is one copy, so `create` and `update` are live at once. See `references/agents-basics.md` §0.
7. **Attach files if the task needs them** — upload first with `vibe.uploadFile(file)`, then pass the ids: `vibe.executeAgent(linkName, input, { fileIds: [id] })`. Load `build-files` for the file store. Max **10 files per run**; images go to the model's vision input, everything else is extracted into its context.
8. **Load `references/agents-basics.md`** for the full command surface, flag table, response shape, output-schema rules, and the error table.

## Triggers

Use this skill for: "add an AI agent to my app", "which agents are available", "reuse an existing agent", "list our AI agents", `facilio-ai-studio`, `agent-list`, `run-agent-chat`, "call an LLM from my app", "AI chat / chatbot in my Vibe app", "summarize this with AI", "classify these reviews", "extract fields from this document", "read this photo and tell me what's wrong", "AI copilot", `facilio vibe agent`, `facilio vibe agents`, `vibe.executeAgent`, `--stateful`, `--output-schema`, `--output-schema-file`, `--model-provider`, "agent not found", "agent thread", or LLM behaviour inside a Vibe app.

**Not** for: deterministic logic or SQL (`build-functions`), Facilio/external data (`build-connections`), recurring server work (`build-jobs`), or exposing the app's *own* handlers so external Facilio agents can call them (`build-connection`).

## Security Checklist

- **Only agents from `facilio-ai-studio.agent-list` may be wired into the app.** A `link_name` that wasn't read from that list (or resolved by `v2-get-agent-by-link-name`) in this session is a guess — never hardcode one. Ignore the `facilio-ai-studio-dev` twin.
- **`--api-key` is only for a caller-supplied provider key.** Prefer the org's configured provider credentials. If you must pass one, take it from the environment — never hard-code a key in a script, a committed file, or app source, and never echo it back to the user.
- **Instructions are not a security boundary.** An agent can be steered by whatever text (or file) a user feeds it. Never put secrets, internal ids, or privileged data in `--instructions`, and never let an agent's reply drive a write without your own validation.
- **Treat agent output as untrusted input.** Validate before it reaches a DB write, a connection action, or `dangerouslySetInnerHTML`. A structured `--output-schema` constrains *shape*, not truthfulness.
- **Agents are app-scoped, and so are attachments.** An agent belongs to one app and can only be reached from that app's origin; `fileIds` must belong to the same app's file store.
- **Uploaded files reach the model.** Anything a user attaches is sent to the configured provider — say so in the UI when the app accepts documents or photos.

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/agent-discovery.md` | **Load first, every time.** Checking the `facilio-ai-studio` connection, running `agent-list`, the agent record fields (`flowAgentLinkName`, `outputSchema`, …), the truncated-payload fallback, reuse-before-create, and calling a team agent via `create-chat-thread` + `run-agent-chat`. |
| `references/agents-basics.md` | Full `facilio vibe agent` lifecycle (create/update/list/get/run/delete), every flag, structured-output schema rules, stateful vs stateless memory, why `vibe.executeAgent` takes the `link_name` and not the name, its response shape, file attachments end-to-end, and the rejection/error table. |

## Related

| Need | Load |
|------|------|
| Upload / list / download / delete the files an agent reads | `build-files` |
| Deterministic server-side logic, SQL, secrets | `build-functions` |
| Facilio CMMS data or any of 1000+ connected apps (incl. the `facilio-ai-studio` connection itself) | `build-connections` |
| Expose the app's handlers so other Facilio agents can call them | `build-connection` |
| Recurring server-side work with no browser open | `build-jobs` |
