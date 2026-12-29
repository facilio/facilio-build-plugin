# Preview and production — own-project apps and shared-project apps

Every app has a **preview** host (`preview-<app>…`, where every `facilio vibe deploy` lands) and a **live** host (what the user publishes). What is separate between the two, and what **Publish** has to carry over, depends on which of two kinds the app is:

- **Own-project app** — the app has a project of its own, with a **preview** side and a **production** side. Apps created from late October 2026 are this kind.
- **Shared-project app** — the app lives in the org's one shared project, next to the org's other apps. Apps created before that are this kind.

An app never changes kind by itself. Which kind it is decides everything below, so work out which one you are in before you touch the database or an agent (see *Which kind is this app?* at the end).

**On both kinds, only the app's own backend is split** — its database, agents and functions. **Facilio data and connected apps are never split.** A function's connection calls (and legacy browser `vibe.executeAction`) and `facilio connections execute` reach the same real Facilio org and the same real external systems from preview, from the live app and from the CLI. A work order created while testing on preview is a real work order, and an email sent from preview reaches a real inbox.

---

## Own-project apps

Preview and production are **two separate copies of the app's backend** (database, functions, agents). Nothing you do from the CLI changes that production copy; **Publish** copies preview to it. The one way the CLI reaches it is `facilio vibe function run --prod` (CLI 0.19.0+), which runs the live function to check it, on production data. Facilio data and connected apps are still shared (see above).

| Part | Preview | Production |
|---|---|---|
| Functions | Preview copy — what the CLI creates, builds and runs | Production copy — replaced on every Publish |
| Database | **Its own database**, with its own rows | **Its own database**, with its own rows |
| Agents | Preview copy — what the CLI creates and updates | Production copy — created and updated on Publish |
| Stateful agent memory | Preview conversations | Production conversations (separate from preview) |
| Names | Plain: function `report`, agent link name `hello-agent`, schema `vibe` — the same names on both sides | |
| Facilio data and connected apps | **The same real records and systems** on both sides | |

### What Publish copies, in order

If any step fails, the publish fails and the live host keeps serving the previous frontend.

| Step | Reaches production | Does **not** reach production |
|---|---|---|
| 1. Database | Every preview table production doesn't have yet — **columns only** (names, types, defaults, NOT NULL) | **Rows** — new production tables start empty. **Primary keys, unique constraints and indexes.** Tables you stopped using are never dropped. |
| 2. Functions | Every preview function, copied and rebuilt | — |
| 3. Agents | Every agent's current configuration, updated in place — the production agent keeps its users' conversations | Preview conversations |
| 4. Frontend | The published version | — |

**A table whose columns differ between preview and production blocks every publish.** Nothing is applied, and the error names the table and the columns: *"the app's database tables differ between preview and production, so they were not published: orders (column notes: present in sandbox, missing in production)"*. Never change an existing table; import the new shape as a new table (`orders_v2`).

### Living with it

- **The live app starts with empty tables.** CSV rows from `db import`, and anything written while testing on preview, stay in preview. If the live app needs starting data, load it from the live app after the first publish — a one-time admin action in the UI, or a job.
- **Production tables have no keys or indexes.** Don't use `INSERT … ON CONFLICT` (it fails in production); look the row up, then `UPDATE` or `INSERT`. Page every query.
- **A new agent answers on preview only** until the user publishes. The live host returns `agent '<x>' is not published to production yet — promote the app to publish it`.
- **Testing on preview is safe for the app database only.** Rows written to the app database on preview never reach production. A preview test that calls a connection action still creates, updates or sends for real.

---

## Shared-project apps

Preview and production share **one database and one copy of each agent**. Only functions and the frontend have separate preview and production copies.

| Part | Preview | Production |
|---|---|---|
| Functions | Preview copy — what the CLI creates, builds and runs | Production copy — replaced on every Publish |
| Database | **The same database and the same rows** — schema `vibe_<appUuid>` | |
| Agents | **The same agent** — link name `<name>_<appUuid>`. An `agent create` or `update` is **live at once**, on both hosts | |
| Stateful agent memory | **One conversation per user**, shared by both hosts | |
| Facilio data and connected apps | **The same real records and systems** on both sides | |

### What Publish copies

Functions (copied and rebuilt) and the frontend. There is no database or agent step: both hosts already use the same ones.

### Living with it

- **Testing on preview writes real production data.** Use clearly marked test records, and clean them up.
- **Old production code runs against the same tables as new preview code** until the user publishes. Every change is N-1 compatible: import a new table, switch the code to it, publish, and only then stop using the old one. Never repurpose a column.
- **An agent change is a production change.** Test a big instruction change on a new agent first, then switch the app to it.

---

## Rules that are safe on both kinds

When you can't tell which kind an app is, follow these. They hold on either kind.

1. **Change a table's shape by importing a new table**, never by changing an existing one.
2. **Don't rely on preview data reaching production**, and **don't rely on test data staying out of it.**
3. **Don't rely on primary keys, unique constraints or indexes**: look up, then `UPDATE` or `INSERT`; page every query.
4. **Treat an agent change as live only after Publish** — but on a shared-project app, as already live.
5. **Never claim anything is live** after a CLI command. Only the user's Publish makes it live.
6. **Treat every connection action as real**, on preview, on the live app and from the CLI. Test writes against Facilio or a connected app with clearly marked test records (or the user's sandbox account), and clean them up.

## Where each command and host points

| Action | Own-project app | Shared-project app |
|---|---|---|
| `facilio vibe db import / tables / describe` | preview database | the one database |
| `facilio vibe function create / update / build / run / get` | preview copy | preview copy |
| `facilio vibe function run --prod` (CLI 0.19.0+) | production copy, production data: **writes are real** | production function copy, the one database |
| `facilio vibe function delete` | **both copies, at once** | both copies, at once |
| `facilio vibe agent create / update / get / run` | preview copy | the one copy — **live at once** |
| `facilio vibe agent delete` | **both copies, at once** | the one copy |
| Preview host: functions, agents, webhooks | preview copy, preview data | preview function copy, the one database and agent |
| Live host: functions, agents, webhooks | production copy, production data | production function copy, the one database and agent |
| Scheduled jobs | production copy, production data | production function copy, the one database |

## Which kind is this app?

**Ask the CLI (0.15.0+):** `facilio vibe app get` (the app in `vibe.json`, or `app get <linkName>`) prints `Project: own …` or `Project: shared …`, and `facilio vibe app list` has a `PROJECT` column. Both also show who can open the app (`ACCESS`: `private`, `public`, `org: all tenants`, `org: tenants, 12 selected`, …) — read it before writing identity logic: on a `public` app `getCurrentUser()` is `null` for every visitor.

**With an older CLI** (it shows no project), use two signs:

| Sign | Own-project app | Shared-project app |
|---|---|---|
| Schema printed by `facilio vibe db create / tables / import` | `vibe` | `vibe_<appUuid>` |
| Link names in `facilio vibe agent list` | `hello-agent` | `hello-agent_<appUuid>` |

An app with no database and no agents shows neither sign: follow *Rules that are safe on both kinds* until it has one.

## Errors

| Message | Kind | Cause | Fix |
|---|---|---|---|
| `agent '<x>' is not published to production yet — promote the app to publish it` (404, live host) | Own project | The agent was created after the last publish | Ask the user to Publish; it works on preview meanwhile |
| Publish fails: *"…tables differ between preview and production…"* | Own project | An existing table's columns changed in preview | Put the old table back as it was, import the new shape under a new name and switch the code to it |
| Live app shows no data, preview does | Own project | Production has its own tables, empty after the first publish | Load starting data from the live app |
| `there is no unique or exclusion constraint matching the ON CONFLICT specification` (live host) | Own project | Production tables have no unique constraints | Look up, then `UPDATE` or `INSERT` |
| Test rows show up in the live app | Shared project | Preview and production share the database | Mark test records and clean them up |
| Test work orders (or other records) show up in Facilio | Both | Connection actions reach real Facilio data from preview too | Mark test records, clean them up, or test in a sandbox account |
| Live app broke before any publish | Shared project | Preview code changed the shared data, or an `agent update` changed the shared agent | Follow the N-1 rules; remember agent changes are live at once |
