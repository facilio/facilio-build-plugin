# Discover the available agents first — `facilio-ai-studio.agent-list`

Every agent a Vibe app uses **must come from the list the `facilio-ai-studio` connection returns**. Do not invent an agent, do not hardcode a `link_name` you have not seen in that list, and do not create a new agent until you have confirmed nothing in the list already does the job. This is the first step of any agent work — before `facilio vibe agent create`, before `vibe.executeAgent`, before designing a schema.

The `facilio-ai-studio` connection is the org's AI Studio: the same registry that `facilio vibe agent create` writes into. So the list is the **complete, authoritative set** of agents you're allowed to wire up — the ones this app created **and** the team's other user-facing agents (system agents are hidden).

---

## 1. Check the connection

```bash
facilio connections search "list ai studio agents"
```

Read two things from the output:

- the primary action slug — `facilio-ai-studio.agent-list`;
- the connection status line — `facilio-ai-studio: ✓ connected`.

If it says `○ not connected`, authorize it before anything else and wait for it to go active:

```bash
facilio connections link facilio-ai-studio
facilio connections wait facilio-ai-studio
```

Ignore the `facilio-ai-studio-dev` / `facilio-flow-ai-dev` twins the search also returns — they point at dev backends and are not the org's agents. Use **`facilio-ai-studio`** only.

## 2. List the agents

```bash
facilio connections schemas facilio-ai-studio.agent-list --with-output   # takes no input; returns { agents: [...] }
facilio connections execute facilio-ai-studio.agent-list --params '{}'
```

Each entry in `agents[]` is an AI Studio agent record. The fields you actually need:

| Field | Meaning | Use it for |
|---|---|---|
| `flowAgentLinkName` | The stable `link_name` (`asset-reviewer_d5efc6e7…`) | **The only identifier you wire into code.** Same value `facilio vibe agent list` shows as `LINKNAME`. |
| `name` | Mutable display name | Reading the list; **never** hardcode it. |
| `description` | What the agent does | Matching an agent to the task. |
| `role`, `roleDescription` | The prompt scaffolding it runs with | Judging whether it fits before reusing it. |
| `modelProvider`, `modelName` | Provider + model | Sanity check (vision task → a vision-capable model). |
| `outputSchema` | Structured-output schema, or `null` | Knowing what `response.content` will look like — parse it if non-null. |
| `isSystem` | `false` for everything the list returns | System agents are hidden; you never target them. |
| `id` / `flowAgentId` | Numeric Flow AI id | Cross-reference with `AGENTID` in `facilio vibe agent list`. |

**Pick from this list.** Match the task to an agent's `description`/`role`/`outputSchema`; take its `flowAgentLinkName`; move on. If a reasonable match exists, **reuse it** — do not create a near-duplicate. When several fit equally, prefer the one with `modelProvider: "openai"` (GPT is the preferred model).

## 3. When the list is truncated

Orgs with many agents blow the CLI's 100 KB response cap and get this instead of the rows:

```json
{ "_truncated": true, "_size_bytes": 359957, "_max_bytes": 100000, "_top_level_keys": ["agents"] }
```

`agent-list` takes no filter, so you cannot page it. Narrow from the other side:

1. **App-scoped candidates:** `facilio vibe agent list --app <appLinkName>` (or in the app dir) prints `NAME / AGENTID / STATEFUL / LINKNAME` for the agents this app owns. These are all in the AI Studio list by construction.
2. **Confirm any single candidate** — your own or one the user named — against the connection:

   ```bash
   facilio connections execute facilio-ai-studio.v2-get-agent-by-link-name \
     --params '{"linkName":"asset-reviewer_d5efc6e7bf974a21ab7d0037809793ae"}'
   ```

   It returns `{ "agent": { …same fields as a list row… } }`. A `link_name` that resolves here **is** an available agent; one that errors is not, and must not be used.
3. If the user asks "what agents do we have?" and the list is truncated, say so plainly and offer the per-app view — don't pretend to have seen the full set.

## 4. Only if nothing fits: create, then re-verify

If no listed agent matches, create one with `facilio vibe agent create <name> --model-provider <provider> --model-name <modelName> …`, with both taken from `facilio-ai-studio.list-available-models` (prefer an `openai` row; see `agents-basics.md` §2). Then **close the loop** — the new agent must appear in the available set before you wire it:

```bash
facilio connections execute facilio-ai-studio.v2-get-agent-by-link-name \
  --params '{"linkName":"<link_name printed by create>"}'
```

Only after this resolves do you hardcode the `link_name` in app code.

## 5. Calling an available agent from the app

Which SDK call depends on whether the agent belongs to **this app**:

| The agent is… | How you know | Call it with |
|---|---|---|
| **This app's own agent** | It appears in `facilio vibe agent list` for this app | `vibe.executeAgent(linkName, input, { fileIds })` — app-scoped, per-user threads handled by the server. See `agents-basics.md` §6. |
| **A team agent from another app / AI Studio** | It's in `agent-list` but not in this app's `facilio vibe agent list` | Through the connection, from a function: `create-chat-thread` once, then `run-agent-chat` per message. `vibe.executeAgent` will 404 — the runtime only resolves the app's own agents. |

Team-agent route — the two actions run in a function (browser `vibe.executeAction` is deprecated), and the browser calls its handlers:

```js
// functions/teamagent.js
import StudioFunctions from "@facilio/studio-functions";

const server = new StudioFunctions({ name: "teamagent" });
const AGENT = "visit-assistant_b3085d91fb824131bbed4e3c58bd1bd5"; // flowAgentLinkName from agent-list — fixed here, never from the browser

// ... callAction() from build-functions → references/functions-basics.md ...
// Unwrap to the action's own result. Confirm the shape once with `facilio vibe function run`.
const unwrap = (res) => res?.response ?? res;

server.addHandler({
  name: "startThread",
  description: "Start a conversation with the visit assistant",
  parameters: {},
  execute: async () => {
    const { thread } = unwrap(await callAction("facilio-ai-studio", "create-chat-thread", {
      agent: AGENT,
      title: "Visit assistant",          // optional; historyLimit?: number, additionalContext?: string
    }));
    return { threadId: thread.id };
  },
});

server.addHandler({
  name: "send",
  description: "Send one message and wait for the full reply",
  parameters: {
    threadId: { description: "Thread id from startThread", type: "number" },
    message:  { description: "The user's message", type: "string" },
  },
  execute: async (args) => {
    const threadId = Number.parseInt(args?.threadId, 10);
    const message = String(args?.message ?? "").trim().slice(0, 4000);
    if (!threadId || !message) throw new Error("threadId and message are required");
    const reply = unwrap(await callAction("facilio-ai-studio", "run-agent-chat", { threadId, agent: AGENT, message }));
    return { content: reply.content, status: reply.status };   // content is a JSON string if the agent has an outputSchema
  },
});

server.execute();
```

```ts
// browser: one thread per conversation (keep the id in state), one call per message
const { threadId } = await vibe.executeFunction('teamagent', 'startThread', {});
const reply = await vibe.executeFunction('teamagent', 'send', { threadId, message: 'What should I check on a rooftop AHU?' });
```

Rehearse it from the CLI first — same two calls, same payloads:

```bash
facilio connections execute facilio-ai-studio.create-chat-thread \
  --params '{"agent":"visit-assistant_b3085d91fb824131bbed4e3c58bd1bd5","title":"smoke test"}'
# → { "thread": { "id": 48742, "link_name": "visit-assistant_b308…", … } }

facilio connections execute facilio-ai-studio.run-agent-chat \
  --params '{"threadId":48742,"agent":"visit-assistant_b3085d91fb824131bbed4e3c58bd1bd5","message":"Reply with the single word: pong"}'
# → { "content": "pong", "status": "completed" }
```

`run-agent-chat` waits for the whole run, including any tool calls the agent makes — put `send` behind a loading state, and for long-running agents start it with `vibe.executeFunctionAsync` and publish the reply over realtime (`build-functions`, `build-websocket`) rather than holding a browser request open.

## 6. Pre-wire checklist

- [ ] `facilio-ai-studio` showed `✓ connected` in `facilio connections search` output.
- [ ] Every `link_name` in app code was read from `agent-list` (or resolved by `v2-get-agent-by-link-name`) in **this** session — not remembered from a doc, a previous app, or a guess.
- [ ] You reused an existing agent when one matched; you created a new one only after checking, and re-verified it afterwards.
- [ ] App-own agents go through `vibe.executeAgent`; team agents go through `create-chat-thread` + `run-agent-chat` inside a function, with the agent's `link_name` fixed in the handler.
- [ ] If `agent-list` was truncated, the user was told and the per-app view was used instead of a partial guess.

## Common Errors

| Error | Cause | Fix |
|---|---|---|
| `facilio-ai-studio: ○ not connected` in `search` output | The org's AI Studio connection isn't authorized for this login | `facilio connections link facilio-ai-studio` then `facilio connections wait facilio-ai-studio` |
| `{"_truncated": true, …, "_top_level_keys": ["agents"]}` | More agents than fit the 100 KB response cap; `agent-list` has no filter | Narrow with `facilio vibe agent list --app <app>` and confirm candidates via `v2-get-agent-by-link-name` (§3) |
| `Couldn't reach the service — it turned the connection away.` | You hit the `-dev` twin (`facilio-ai-studio-dev`), whose backend is not for org use | Use `facilio-ai-studio` |
| `v2-get-agent-by-link-name` errors / returns no agent | The `link_name` is not an available agent (typo, deleted, or a bare display name) | Copy `flowAgentLinkName` from `agent-list` or `LINKNAME` from `facilio vibe agent list`; never pass the display name |
| `executeAgent <linkName> failed: 404` for an agent that *is* in `agent-list` | The agent belongs to another app; the runtime only resolves this app's own agents | Call it through `create-chat-thread` + `run-agent-chat` (§5), or create an app-own agent |
| `run-agent-chat`: `threadId` rejected | Missing, non-integer, or from a thread created for a different agent | Create the thread with the same `agent` link name and pass its integer `thread.id` |
| The agent you picked ignores your expected fields | Its `outputSchema` is `null` or differs from what you assumed | Read `outputSchema` from the list row before wiring UI; if it doesn't fit and it's not yours, create an app-own agent with the schema you need |
