# Vibe AI agents — the whole flow

Requires `@facilio/cli` **v0.9.0+** (the `facilio vibe agent` group) and `@facilio/vibe-sdk` **v0.2.0+** (`executeAgent`). File attachments additionally need **v0.2.1+**.

---

## 0. The mental model

An agent is a **row in your app**, not a piece of code you deploy. You register a configuration — provider, model, role, instructions, optional output schema, optional memory flag — and Facilio holds it for you. There is nothing to build, nothing to bundle, no cold start to think about.

```
       author time (you, CLI)                    runtime (the browser)
┌──────────────────────────────────┐   ┌────────────────────────────────────────┐
│ facilio vibe agent create <name> │   │ vibe.executeAgent(linkName, input, {..}) │
│   --model-provider / --model-name│   │            │                            │
│   --role / --instructions        │   │            ▼                            │
│   --output-schema[-file]         │   │  POST /api/runtime/agents/<linkName>/run│
│   --stateful                     │   │            │                            │
│ facilio vibe agent run <linkName>│   │  server resolves the app from the HOST, │
│   --input "…"   ← dev harness    │   │  looks up the link_name, & if stateful  │
└──────────────────────────────────┘   │  — resolves/creates this USER's thread  │
                                        └────────────────────────────────────────┘
```

Two properties fall out of that picture and explain most of the rules below:

- **App scope comes from the host, not from a parameter.** A deployed app can only reach its own agents. You never pass an app id at runtime; at author time the app comes from `vibe.json` or `--app <linkName>`.
- **Threads are server-owned at runtime.** The browser never sends a thread id. `--thread-id` exists on the CLI *only* because the CLI has no signed-in end user to key a thread by.

**Name vs `link_name`.** You pick a short name at create time (`sentiment-agent`). The backend registers it with flow-ai under an app-unique `link_name` so two apps can both have a `sentiment-agent` without colliding, and neither can see the other's. On a **shared-project app** that is `sentiment-agent_55bc57345080…` (the app uuid appended); on an **own-project app**, which has a project of its own, it is just `sentiment-agent`. **The name is only ever an argument to `create`.** It is a display label the Studio can rename at any time; the `link_name` is immutable. Every other verb — CLI or SDK — takes the `link_name`.

**Preview copy and production copy (own-project apps).** An own-project app keeps **two copies** of each agent:

| | Own-project app | Shared-project app |
|---|---|---|
| `create / update / get / run` (CLI) | the **preview** copy | the one copy — **live at once** |
| `delete` (CLI) | both copies, at once | the one copy |
| `vibe.executeAgent` on the preview host | the preview copy | the one copy |
| `vibe.executeAgent` on the live host | the **production** copy, created and updated by **Publish** | the one copy |
| Stateful threads | separate on preview and on the live host | one per user, shared by both hosts |

So on an own-project app an agent you just created answers on preview, but the live host returns `agent '<x>' is not published to production yet — promote the app to publish it` until the user publishes. A publish updates the production copy in place: its users keep their conversations. On a shared-project app there is no such gate — treat every `update` as a production change.

---

## 1. Decide the shape before you create

> **Before this step: run the discovery flow in `agent-discovery.md`.** Check the `facilio-ai-studio` connection, execute `agent-list`, and reuse a listed agent if one fits. You only reach `create` when nothing available does the job — and afterwards you confirm the new agent resolves via `v2-get-agent-by-link-name`.

| Question | If yes | Consequence |
|---|---|---|
| Should the conversation persist per signed-in user? | `--stateful` | **Immutable after creation.** Wrong choice = delete + recreate. |
| Will app code read specific fields off the reply? | `--output-schema` / `--output-schema-file` | Reply comes back as a **JSON string** in `response.content` — parse it. |
| Will the user attach photos or documents? | nothing at create time | Attachments are **runtime-only**, via `fileIds`. See §6. |

Getting `--stateful` wrong is the one genuinely annoying mistake, because it can't be patched. Recreating is cheap but **not free for callers**: on a shared-project app the new agent gets a fresh `link_name`, so every `vibe.executeAgent('<link_name>', …)` call site must be updated to the new one. Re-read it from `facilio vibe agent list` after recreating. On every app, recreating loses the users' conversations.

---

## 2. Create

**Pick the model from the live catalog — never from memory or from an example.** Models are retired and renamed often, and `create` accepts any string, so a stale name only fails when the agent first runs. Before every `create` (and before any `update` that sets a model), list what is supported right now:

```bash
facilio connections execute facilio-ai-studio.list-available-models --params '{}'
```

It returns `{ "models": [ { "modelName", "displayName", "provider", "providerLabel" }, … ] }`. Pass a row's `provider` to `--model-provider` and its `modelName` to `--model-name`, **verbatim**. Prefer an `openai` row; pick another provider only when the user explicitly asks for it. A model the user names that isn't in the list is not supported: say so and offer the closest listed one.

The examples below write `<model-name>` for that `modelName`.

```bash
# Free-form chat agent
facilio vibe agent create hello-agent \
  --model-provider openai \
  --model-name <model-name> \
  --role "You are a warm greeter." \
  --instructions "Greet the user by name if given, otherwise say hello. One short sentence."

# Stateful — remembers the signed-in user across calls, reloads, and devices
facilio vibe agent create hello-agent-stateful \
  --model-provider openai \
  --model-name <model-name> \
  --instructions "Greet warmly. If the user told you their name in an earlier turn, use it." \
  --stateful

# Structured output — the reply is enforced against a JSON schema
facilio vibe agent create sentiment-agent \
  --model-provider openai \
  --model-name <model-name> \
  --instructions "Classify the input's sentiment. Reply strictly as JSON matching the schema." \
  --output-schema-file agent-schemas/sentiment.json
```

`create` **fails if the name already exists** in the app (use `update`). Names are unique per app.

### Flags (shared by `create` and `update`)

| Flag | Notes |
|---|---|
| `--model-provider <name>` | The row's `provider` from `list-available-models`. Prefer `openai`. |
| `--model-name <name>` | The row's `modelName` from `list-available-models`, copied exactly. Never hard-code one from memory. |
| `--model-params <json>` | Provider-specific params as a JSON **string** (e.g. `'{"temperature":0.2}'`). |
| `--api-key <key>` | Only when the agent uses a caller-supplied provider key instead of the org's. Pull it from the environment; never hard-code it. |
| `--role <text>` | Short role scaffolding prepended to the system prompt. |
| `--instructions <text>` | System instructions the agent runs with. |
| `--description <text>` | Human-readable description; surfaces in `list` / `get`. |
| `--output-schema <json>` | Structured-output schema, inline JSON. **Mutually exclusive** with `--output-schema-file`. |
| `--output-schema-file <path>` | Same, loaded from a file. Preferred — schemas outgrow a shell quote fast. |
| `--stateful` | Per-user persistent thread on **runtime** runs. Default: stateless. **Create-time only.** |
| `--hidden` | Hide the agent from external agent-catalog listings. |
| `--app <linkName>` | Override the app target from `vibe.json`. Accepted by every `agent` subcommand. |

---

## 3. Structured output

Register a schema whenever app code will read fields rather than render prose.

```json
{
  "title": "SentimentResult",
  "type": "object",
  "properties": {
    "sentiment":  { "type": "string", "enum": ["positive", "negative", "neutral"] },
    "confidence": { "type": "number", "description": "Between 0 and 1." },
    "keywords":   { "type": "array", "items": { "type": "string" } },
    "summary":    { "type": "string" }
  },
  "required": ["sentiment", "confidence", "keywords", "summary"],
  "additionalProperties": false
}
```

Rules that actually bite:

1. **`title` is mandatory** and must match `[A-Za-z0-9_-]{1,64}` — it becomes the provider's response-schema name. Missing → `400 output schema title is mandatory and must match [A-Za-z0-9_-]{1,64}`.
2. **Numeric bounds are not preserved.** `minimum` / `maximum` are dropped on the server round-trip. `type`, `enum`, `items`, `properties`, `required`, `description`, and `additionalProperties` all survive. Need a hard range? Restate it in `--instructions` or in the property's `description` ("confidence between 0 and 1") — the model honors that reliably.
3. **The schema must be a JSON object** — not an array, not a scalar. The CLI rejects anything else before it hits the network.
4. **Verify the round-trip** with `facilio vibe agent get <linkName>` before wiring UI to field names. What comes back is what the runtime enforces.

---

## 4. Inspect, update, retire

```bash
facilio vibe agent list                              # NAME / AGENTID / STATEFUL / LINKNAME
facilio vibe agent get sentiment-agent_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40
                                                     # full flow-ai record, output_schema verbatim
facilio vibe agent update hello-agent_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40 \
  --instructions "Greet warmly, one sentence."     # update: link_name only
facilio vibe agent delete hello-agent_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40
```

Aliases: `agents` (group), `ls` (list), `show` (get), `exec` (run), `rm` (delete).

**Every verb addresses agents by `link_name`** — `get`, `update`, `run`, `delete`.
The only exception is `create`, which takes the name and derives the `link_name`
from it. Copy the value out of `agent list`; pass a name by mistake and the error
names the `link_name` to use instead.

The reason: the name is the one part of an agent the Studio can rename, so
anything resolved on it has a target that can move. (`vibe.executeAgent` still
accepts a name as a deprecated fallback, because browser code already deployed
can't be fixed retroactively — nothing on the CLI has that excuse.)

`update` never touches the agent's display name either. If someone renamed the
agent in the Studio, an `update --instructions …` preserves that rename instead
of reverting it.

`update` **fails if the agent doesn't exist** (use `create`), and takes every `create` flag **except `--stateful`**. Only the fields you pass are sent — but treat it as a replace of those fields, not a merge inside them.

---

## 5. Run it from the CLI (dev harness)

```bash
facilio vibe agent run hello-agent_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40 --input "Say hi to Vishnu"

# Continue a prior CLI conversation
facilio vibe agent run hello-agent-stateful_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40 \
  --input "What's my name?" --thread-id 31541
```

`--input` is required. The full run result is printed as JSON so structured output round-trips visibly.

**`run` is stateless by default, even for a `--stateful` agent.** There's no signed-in end user at the CLI to key a thread by, so each invocation opens a fresh conversation unless you chain `--thread-id <previous thread_id>`. Per-user memory is a *runtime* behaviour — to observe it properly, call from the app.

---

## 6. Call it from the app — `vibe.executeAgent`

**The first argument is ALWAYS the `link_name`. Never the agent name.** This is
not a preference — the name is mutable and the `link_name` is not, so a name is
never a valid thing to hardcode. `facilio vibe agent create` prints the
`link_name`, and `facilio vibe agent list` has it in the `LINK_NAME` column — it
is the agent name with `_<appUuid>` appended:

```ts
import { createVibe } from '@facilio/vibe-sdk';
const vibe = createVibe();

// link_name from `facilio vibe agent create hello-agent`
const res = await vibe.executeAgent(
  'hello-agent_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40',
  'Say hi to Vishnu',
);
console.log(res.response.content);        // "Hello, Vishnu!"
```

Signature: `executeAgent<T>(linkName: string, input: string, opts?: { fileIds?: number[] }): Promise<T>`

Why the long form and not `'hello-agent'`: the short name seeds flow-ai's
**display name**, which anyone with Studio access can rename at any time. Key
your app on it and an unrelated admin's rename 404s every agent call in
production. The `link_name` is assigned once at create and flow-ai refuses to
change it, so it is the **only** identifier safe to hardcode.

A bare name still resolves as a deprecated fallback so that already-deployed
apps keep running. It logs a warning on every hit and will be removed. **Never
write new code against it, and when you touch an existing call site that passes
a name, replace it with the `link_name` from `agent list`.**

Response shape (the flow-ai run result, verbatim):

```jsonc
{
  "status": "completed",
  "response": {
    "content": "Hello, Vishnu!",   // string, OR stringified JSON for schema agents
    "thread_id": 31541,
    "id": 123682,
    "role": "system"
  },
  "run_id": 41788,
  "thread_id": 31541
}
```

The SDK throws `VibeError` if the HTTP call fails **or** if the run itself came back with an error message — so a resolved promise means the run completed.

### Structured output — always parse

```ts
const res = await vibe.executeAgent(
  'sentiment-agent_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40',
  reviewText,
);
const raw = res.response?.content;
const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
// parsed → { sentiment, confidence, keywords, summary }
```

`response.content` is a **JSON string**, not a nested object. Forgetting this is the single most common agent bug in a Vibe app.

### Stateful memory — nothing to manage

```ts
const HELLO = 'hello-agent-stateful_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40';

await vibe.executeAgent(HELLO, 'Hi, my name is Vishnu.');
// …later, after a reload or on another device, same signed-in user:
const res = await vibe.executeAgent(HELLO, "What's my name?");
res.response.content;   // "Your name is Vishnu."
```

The server keys the thread to the signed-in user. Stateless agents get a fresh conversation every call — which is what you want for classification and extraction, where turn N shouldn't be coloured by turn N−1.

### Attachments — images and documents

Upload first, then pass the ids. Files come from the app's own file store (`build-files`).

```ts
const photo = await vibe.uploadFile(file);            // → { fileId, fileName, contentType, size, … }
const res = await vibe.executeAgent(
  'inspector_9f2c4a8b7d1e4f0a9c3b5d8e2f1a6c40',   // link_name, not 'inspector'
  'What is wrong here?',
  { fileIds: [photo.fileId] },
);
```

How the server treats them:

- **`image/*` → the model's vision input.** Everything else is **extracted into the agent's context** as text.
- **Max 10 files per run.**
- **Attachments belong to the run they're sent with.** For a stateful agent the thread already remembers them — **do not re-send the same `fileIds` on the next turn.**
- `fileIds` must belong to **this app's** file store. Omitting the option entirely sends a request byte-identical to a no-attachment call.

Full upload/list/download/delete surface: load `build-files`.

---

## 7. Choosing between an agent, a function, and an action

| The work is… | Use | Why |
|---|---|---|
| Chat, classification, extraction, summarization, reading an image/PDF | **agent** (`vibe.executeAgent`) | It's a model call. Nothing to author or build. |
| Deterministic logic, SQL over the app DB, multi-step workflow, anything needing a secret | **function** (`vibe.executeFunction`) — `build-functions` | Reproducible, testable, cheap. Don't pay an LLM to do arithmetic. |
| Reading or writing Facilio CMMS / an external app | **action**, called from a **function** (`callAction`) — `build-connections`, `build-functions` | Schema-discoverable and exact. Browser `vibe.executeAction` is deprecated. |
| Recurring, no browser open | **job** — `build-jobs` | Jobs schedule *functions*, not agents. |

A common good shape: a **function** gathers the data (connections + SQL), the **agent** interprets it, and app code validates the agent's structured reply before acting on it.

---

## 8. Errors and rejections

| Message | Cause | Fix |
|---|---|---|
| `output schema title is mandatory and must match [A-Za-z0-9_-]{1,64}` (400) | Schema missing `title`, or `title` has disallowed characters | Add `"title": "SomeName"` at the schema root |
| `link_name cannot be updated. It is immutable after creation.` (403) | Tried to change `--stateful` on an existing agent | Delete + recreate with the flag you want; reuse the logical name |
| `Agent "<name>" already exists in "<app>"` | `create` on an existing name | Use `update`, or pick another name |
| `Agent "<name>" not found in "<app>"` | `update` / `get` / `run` / `delete` before `create`, or wrong app | Check `facilio vibe agent list`; confirm `vibe.json`'s `app` or pass `--app` |
| `No app target. Run inside a vibe app directory (vibe.json) or pass --app <linkName>.` | Ran outside the project | `cd` into the app dir, or pass `--app <linkName>` |
| `Pass at most one of --output-schema or --output-schema-file.` | Both supplied | Pick one |
| `outputSchema must be valid JSON.` / `must be a JSON object` | Malformed or non-object schema | Validate the JSON; the root must be an object |
| `An input is required: --input "..."` | `run` without `--input` | Pass it |
| `--thread-id must be an integer.` | Non-integer thread id | Use the `thread_id` from a previous run's output |
| `Not logged in. Run 'facilio login' first.` | No stored credentials | `facilio login` |
| `agent '<x>' is not published to production yet — promote the app to publish it` (404, live host) | Own-project app: the agent was created after the last publish | Ask the user to Publish; it works on the preview host meanwhile |
| `executeAgent <name> failed: 404` (browser) | **Usually: app code passed the agent *name* and someone renamed the agent in the Studio.** Otherwise the agent doesn't exist for **this** app | Copy the `LINK_NAME` from `facilio vibe agent list` against the same app and pass that — never the name |
| `agent <name> errored: …` (browser) | The run completed with a provider/model error | Read the message; usually a bad model id, a missing/invalid provider key, or a schema the model couldn't satisfy |

## 9. Pre-ship checklist

- [ ] **Every agent the app uses appeared in `facilio-ai-studio.agent-list` (or resolved via `v2-get-agent-by-link-name`) this session** — no remembered or guessed `link_name`s. See `agent-discovery.md`.
- [ ] **Every `vibe.executeAgent` call site passes a `link_name` (`<name>_<appUuid>` on a shared-project app, the plain name on an own-project app) copied from `agent list`, not a display name.** Grep the app source and confirm — a name is mutable and will 404 after any Studio rename.
- [ ] `--stateful` matches the intended UX — you will not be able to change it.
- [ ] Own-project app: the user knows the agent reaches the live host only when they Publish.
- [ ] Structured schema verified with `facilio vibe agent get <linkName>`; app code parses `response.content` with `JSON.parse`.
- [ ] Numeric ranges restated in instructions/descriptions (bounds don't survive).
- [ ] Agent output is validated before it drives a write, a connection action, or raw HTML.
- [ ] Attachment flows respect the 10-file cap and don't re-send `fileIds` on later stateful turns.
- [ ] No provider key, secret, or privileged id baked into `--instructions`.
- [ ] The UI tells the user when their upload is being sent to a model.
