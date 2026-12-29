# The app's knowledge — a `knowledge/` folder, one file per topic

Every Vibe app carries Markdown that explains it completely: **why it exists, what it must do, what was built, how it works, and how it is tested.** `facilio vibe deploy` ships it with every deployment; the Studio shows it on the app's **Knowledge** tab (preview and production) as a folder tree. It is how a person, or another agent, who has never seen the code understands and safely changes the app.

Write it for that reader. If someone could not maintain the app from these files plus the source, the knowledge is incomplete.

## Knowledge is required — always ship it

Treat the knowledge as part of the app, not paperwork: **every deploy ships it, updated for what the deploy changes.** Never skip it, thin it out, or put off updating it to finish faster.

Deploy **without** knowledge only when the knowledge step itself fails and can't be fixed in this change — and then say so:

- **The deploy succeeded but the knowledge upload failed** (the CLI exits non-zero with *Deployed vN, but uploading … failed*). The new version is live on preview; don't redeploy in a loop. Tell the user the knowledge wasn't attached, fix the cause, and the next deploy carries it.
- **The region's server doesn't store knowledge yet** (the CLI warns *This server doesn't store knowledge yet*). The deploy goes ahead without it; keep the files current so they ship once the region is updated.
- **The folder isn't accepted** (CLI below 0.13.0, or *This region's server takes a single knowledge file only*). That is not a reason to drop the knowledge: use the single-file fallback below.

In every other case — including "it's a small change" — update the files and ship them. `--knowledge-unchanged` is not a way to skip knowledge: it is only for a deploy that truly changes nothing the knowledge describes (a style tweak, a copy fix).

**Put each topic in its own file**, in a `knowledge/` folder (CLI **0.13.0+**). One file per topic keeps each one detailed without the whole thing becoming one long page, lets a change touch only the files it affects, and lets the Studio mark exactly which files a new version changed. Only fall back to a single `KNOWLEDGE.md` when the CLI or the region can't take a folder yet — see *Single-file fallback* below.

## Layout

```
my-app/
├── vibe.json                     "knowledge": "knowledge/"
└── knowledge/
    ├── README.md                 overview — opens first in the Studio
    ├── use-case.md               1. Use case
    ├── business-requirements.md  2. Business requirements
    ├── solution.md               3. Solution implemented
    ├── technical/                4. Technical details — one file per part the app uses
    │   ├── README.md             index: which parts exist, which are "None"
    │   ├── frontend.md
    │   ├── data-and-connections.md
    │   ├── database.md
    │   ├── functions.md
    │   ├── jobs.md
    │   ├── webhooks.md
    │   ├── ai-agents.md
    │   ├── realtime.md
    │   ├── files.md
    │   ├── access-and-config.md
    │   └── data-flow.md
    └── test-cases.md             5. Test cases
```

Point `vibe.json` at the folder — `"knowledge": "knowledge/"`. The CLI takes every `.md` file under it, in any subfolder.

| File | Required | Holds |
|------|----------|-------|
| `README.md` | yes | App name, a 3–5 line summary, and a list of the other files with one line each on what they cover. The Studio opens it first. |
| `use-case.md` | yes | Section 1 below |
| `business-requirements.md` | yes | Section 2 below |
| `solution.md` | yes | Section 3 below |
| `technical/README.md` | yes | Which technical parts the app has (each links to its file by path) and which it doesn't — `Jobs: None.` |
| `technical/<part>.md` | one per part the app **uses** | Section 4 below, one part per file. Don't create files for parts the app doesn't use; list them as "None" in `technical/README.md` instead. |
| `test-cases.md` | yes | Section 5 below |

Use these file names exactly, lowercase with hyphens, so every app reads the same way. When one part grows large, split it further — `technical/functions/workorders.md`, `technical/functions/notifications.md` — and keep `technical/functions.md` as the index for that folder. Refer to another file by its path (`see technical/database.md`), and to requirements by number (`R3`).

## What each file must say

### `README.md` — overview

```markdown
# <App name>

<3–5 lines: who uses it and what it lets them do.>

## Files
- use-case.md — who uses the app and why
- business-requirements.md — R1–R7, the rules the app must follow
- solution.md — screens, flows, how each requirement is met
- technical/ — how it works (frontend, database, functions, …)
- test-cases.md — how each requirement is verified
```

### 1. `use-case.md` — Use case

The problem and the people. Who uses the app (roles, internal vs portal users), the situation they are in, what they did before this app, and what the app lets them do now. Two or three short paragraphs per role if there are several; no implementation detail.

### 2. `business-requirements.md` — Business requirements

What the app **must** do, as a numbered list the user would sign off on. Each requirement is one testable statement in business language — the rule, not the code.

```markdown
# Business requirements

R1. A technician sees only work orders assigned to them.
R2. Closing a work order requires a resolution note of at least 20 characters.
R3. A work order overdue by more than 24 h is flagged red and the supervisor is notified once.
```

Number them `R1`, `R2` … — `solution.md` and `test-cases.md` refer back to these numbers. Include the rules, calculations, limits, permissions and edge cases the user stated or confirmed. When a requirement changes, edit it in place; don't append a contradicting one. Never renumber: a removed requirement keeps its number, marked `(removed)`.

### 3. `solution.md` — Solution implemented

What was built to meet the requirements, from the user's point of view:

- the screens/pages and the main flows through them, one heading per screen;
- for each requirement, how the app meets it (`R2 → the Close dialog disables Save until the note has 20+ characters, and the close function re-checks it`);
- anything deliberately **not** done, simplified, or left to a later version, and why.

Every requirement in `business-requirements.md` appears here.

### 4. `technical/` — Technical details

How it works, precisely enough to change it safely. One file per part the app uses:

| File | What to record |
|------|----------------|
| `frontend.md` | Framework, routing, main components, state/caching, how the user is identified |
| `data-and-connections.md` | Each connection slug and action used, read or write, its payload shape, and which screen/function uses it |
| `database.md` | Each table: columns and types, what a row means, who writes it, how ids/timestamps are generated, indexes |
| `functions.md` | Each function → handlers → args and return shape → what it reads/writes; which are called async |
| `jobs.md` | Schedule, the handler it runs, what it does, how it pages/resumes |
| `webhooks.md` | Name, who calls it, payload, the handler behind it, how the sender is verified |
| `ai-agents.md` | Each agent, its purpose, input/output schema, and the tools/actions it uses |
| `realtime.md` | Topics published, by whom, and who subscribes |
| `files.md` | What is uploaded/stored and how it is read back |
| `access-and-config.md` | Sharing audience, roles, allowed domains, connected app, anything set in the Studio |
| `data-flow.md` | A short walk-through of each main path end to end (screen → function → DB/connection → response) |

Name things exactly as they are in code (`functions/workorders.js` → `slaStatus`, table `wo_notes`). Note the non-obvious: limits and caps, pagination, error handling, preview/production differences, anything that bit you during the build.

### 5. `test-cases.md` — Test cases

How the app is verified — the cases, not just "has tests":

```markdown
# Test cases

| Requirement | Test | Type | Expected |
|-------------|------|------|----------|
| R1 | workorders.test.js "lists only my work orders" | unit | other technicians' rows absent |
| R2 | workorders.test.js "rejects a short resolution note" | unit | 400, note not saved |
| R3 | `facilio vibe function run sla check --args '{…}'` | live | WO-17 flagged, one notification |

## Manual checks
- …

## Known gaps
- …
```

- the automated tests and what each group covers, mapped to requirements;
- live checks run before deploy (`facilio vibe function run …`, `--dry-run` writes) and their expected results;
- manual checks for anything not automated: steps and expected outcome;
- known gaps — what is not tested yet.

Every business requirement maps to at least one test case. A requirement with no test is listed under *Known gaps*.

## Setting it up

- **New app.** `facilio vibe app create` writes a starter `KNOWLEDGE.md` with the five sections. Turn it into the folder before the first deploy: create the files above, move each section's content into its file, **delete `KNOWLEDGE.md`**, and set `"knowledge": "knowledge/"` in `vibe.json`.
- **Existing app with a `KNOWLEDGE.md`.** Same move on your next change. Split each section into its file and expand it — the point of the split is room for detail — then delete `KNOWLEDGE.md` and set `vibe.json`. On that deploy the Studio's preview shows every file as *New* and `KNOWLEDGE.md` as *Removed*; that is expected, and production follows when the version is published.
- **Don't keep both.** With `"knowledge": "knowledge/"`, a leftover root `KNOWLEDGE.md` is not shipped and only misleads the next reader.
- **Don't gitignore it.** A folder is read the way the source zip is (`.gitignore` honoured, `.git` and `node_modules` skipped), so an ignored file is silently left out.

## Keeping it current

- **Update it as part of every change, before `npm test && npm run build && facilio vibe deploy`.** Touch only the files the change affects:

  | The change adds or changes… | Update |
  |---|---|
  | a rule, limit, permission or edge case | `business-requirements.md`, `solution.md`, `test-cases.md` |
  | a screen or flow | `solution.md`, `technical/frontend.md`, `technical/data-flow.md` |
  | a table or column | `technical/database.md` |
  | a function, handler or its args | `technical/functions.md` (and `data-flow.md` if the path changed) |
  | a connection action | `technical/data-and-connections.md` |
  | a job, webhook, agent, realtime topic, file use | its `technical/` file — create it, and update `technical/README.md` |
  | a test | `test-cases.md` |
  | who uses the app or why | `use-case.md`, `README.md` |

- **Describe the app as it is now**, not a changelog. Edit the affected files; delete a file whose part no longer exists (and mark it "None" in `technical/README.md`).
- Keep requirements, solution and tests consistent: a new requirement gets a solution line and a test case in the same edit.
- `deploy` compares the whole set and refuses it unchanged. Adding, editing, renaming or deleting any file counts as a change. Pass `--knowledge-unchanged` **only** when the deploy truly changes nothing above (a style tweak, a copy fix).
- A file you delete disappears from preview's knowledge on the next deploy, and from production's when that version is published.
- **Never put secrets in it** — no tokens, passwords, keys, or personal data. It is shown in the Studio and travels inside gallery templates.

## Limits

- `.md` files only, UTF-8 text. Other files in the folder (images, notes) are ignored.
- ≤ 1 MB per file, ≤ 5 MB in total, ≤ 200 files.
- Paths inside the project only: no `..`, no hidden folders (`.notes/`), and no two paths that differ only in case.
- Aim for complete, not long: tables and lists over prose.

## Single-file fallback — `KNOWLEDGE.md`

Use one `KNOWLEDGE.md` at the project root, with all five sections in order, only when:

- `facilio --version` is below **0.13.0** (then `"knowledge": "knowledge/"` fails with *must be a Markdown file ending in .md*) — update the CLI first (`references/setup.md`); fall back only if you can't; or
- `deploy` stops with *This region's server takes a single knowledge file only* — the app's region hasn't been updated yet.

To fall back: fold the files into one `KNOWLEDGE.md` (`# <App name>`, then `## Use case`, `## Business requirements`, `## Solution implemented`, `## Technical details`, `## Test cases`, each with the content described above), remove `"knowledge"` from `vibe.json` (or point it at `KNOWLEDGE.md`), and deploy. The same rules apply: every section present, kept current, ≤ 1 MB. Move back to the folder once the CLI or region allows it.

## Reading an app's knowledge — `facilio vibe knowledge pull` (CLI 0.14.0+)

The knowledge an app's deploys shipped can be read back without its code:

```bash
facilio vibe knowledge pull                    # preview's files, each under a `==> path <==` header
facilio vibe knowledge pull --prod             # production's
facilio vibe knowledge pull --app <linkName>   # outside the project folder
facilio vibe knowledge pull --json             # files: [{ path, content, sizeBytes, sha256 }]
```

- **Read it before changing an app you didn't build, or whose code you don't have** — it says what the app is for, what it must do and how it's built, so the change fits. Pull the code with `facilio vibe pull` (`references/cli.md` → *Pull*); that zip already carries the `knowledge/` folder as of that version.
- It only prints. To recreate the files, use `--json` and write each `path` with its `content`.
- `--prod` shows what the published version says — compare it with preview's to see what an unpublished deploy changed.

## Existing apps with thin knowledge

Apps created before this guide have a starter file with **Purpose / Users / Data / Server logic / Business rules**, or less. On your next change to such an app, rebuild it as the folder above: read the source to fill `technical/` and `test-cases.md`, and confirm the **business requirements** with the user rather than inventing them.
