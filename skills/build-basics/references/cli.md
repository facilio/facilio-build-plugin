# Vibe project config, apps, deploy & the SDK

Everything runs through `facilio vibe …`. Run `facilio vibe <group> --help` for exact, version-accurate options.

## `vibe.json` — project config

At the project root. The CLI reads/writes it.

```json
{
  "name": "my-app",
  "app": "my-app",
  "build": { "publish": "dist" }
}
```

| Field | Required | Notes |
|-------|----------|-------|
| `name` | optional | Human-readable name; shown in `facilio vibe app list`. |
| `app` | yes (after first deploy) | The `linkName` of the app on the server. Written automatically by `facilio vibe app create`. |
| `build.publish` | yes | Folder of built static files. **Must contain `index.html`.** Default `dist`. |
| `knowledge` | optional | The app's knowledge: a folder of `.md` files (`"knowledge/"`, the recommended layout, CLI 0.13.0+), a single `.md` file, or a list of either. Default `KNOWLEDGE.md` at the project root. See *Knowledge* below. |

`facilio vibe app create` scaffolds or patches this file — you don't write it by hand. Most commands accept `--app <linkName>` to override the target for one call.

## Project layout

```
my-app/
├── index.html          ← REQUIRED at the root of the published dir
├── vibe.json           ← CLI config
├── src/                ← front-end: a Vite project, React 19 by default (see build-frontend)
└── functions/          ← @facilio/studio-functions handlers (see build-functions)
```

Static hosting only — no SSR, no Node runtime in the deployed app. Server logic lives in functions (WASM).

## Apps

```bash
facilio vibe app create        # prompts for name (+ optional description, output dir); writes vibe.json
facilio vibe app create --name "Service Request" --description "…" --category field_service --pwa   # 0.17.0+
facilio vibe app categories    # the values --category takes, from the server (0.17.0+; --json → { categories: [{ value, label }] })
facilio vibe app update --category maintenance      # change this app's category (0.17.0+; or `app update <linkName> …`)
facilio vibe app update --pwa                       # list it in the Facilio Builds mobile app (--no-pwa to stop)
facilio vibe app list          # alias: ls — linkName, name, URL, status, last-published, project, access (0.15.0+)
facilio vibe app get          # alias: show — this app (vibe.json) or `app get <linkName>`: URL, status, project, access, category, mobile app (0.15.0+; category/mobile 0.17.0+)
facilio vibe app logo      ./assets/logo.svg        # uploads the app's logo; prints its public URL
facilio vibe app thumbnail ./assets/thumbnail.png   # uploads the app's thumbnail (its listing tile)
facilio vibe share-link [path]                      # one-time link that opens the app already signed in as you (0.16.0+)
```

- Pre-fill create prompts with flags to skip them: `--name`, `--description`. **The output-directory prompt always asks** (Enter takes `dist`), and the logo-URL prompt asks unless `--logo` is passed. Each prompt reads stdin separately, so piping all answers at once (`printf '\ndist\n' | …`) makes the first prompt swallow them and the command exits without creating anything. In a non-interactive shell, feed one answer per prompt with a pause: `(sleep 3; echo; sleep 2; echo dist; sleep 8) | facilio vibe app create --name … --category … --pwa`. Check `vibe.json` afterwards — it's written only when the app was created.

### Category and the Facilio Builds mobile app (CLI 0.17.0+)

Two settings decide **where an app is listed**. Set both at `app create`; change either later with `app update`.

- **Category — what the app is for.** It files the app under that heading (the Facilio Builds launcher filters builds by category). Pick it from the request — an app for technicians in the field is `field_service`, a work-order tool `maintenance`, a tenant helpdesk `helpdesk` — and confirm with the user only when it's genuinely unclear. Never invent a value: run `facilio vibe app categories` first — the list comes from the server and can change. On 0.17.0 it was `maintenance`, `helpdesk`, `field_service`, `assets`, `operations`, `space_management`, `finance`, `procurement`, `vendors`, `compliance`, `safety`, `energy`, `security`, `analytics`, `other`. The value or its label works, ignoring case and spaces (`field_service`, `Field Service`); anything else is rejected before the app is created. Left out, the app has **no category** (`app get` shows `Category: not chosen`) until `app update --category` sets one.
- **`--pwa` — list it in the Facilio Builds mobile app.** Facilio Builds is Facilio's iOS/Android launcher: it lists the builds a user can open and runs each one full screen in a WebView, signed in as that user. Pass `--pwa` when the app is meant for phones — field technicians, site staff, anyone raising or checking things on the move — or when the user says "mobile", "PWA" or "on my phone". `app update --no-pwa` removes it from the launcher; the app itself is unchanged. **The flag only lists the app — build it for phones too:** manifest, icons, safe areas, Back that steps through screens, the shell's theme. See `build-frontend` → `references/pwa-mobile.md`.
- **Both are visible** in `app create` / `app get` output (`Category: Field Service`, `Mobile app: listed in Facilio Builds`).
- **The app shows in Facilio Builds once it's published.** The launcher lists apps that were promoted at least once and that the user can open (Share in the Studio), so a preview-only app isn't there yet.

### Share link (CLI 0.16.0+)

`facilio vibe share-link [path]` mints a link that opens a page of the app **already signed in as you** — for checking a private preview in a browser that isn't signed in, or showing a stakeholder a page without a login. Single-use by default.

```bash
facilio vibe share-link --preview              # preview host, "/" (default is the production host)
facilio vibe share-link /#/new --preview       # a deep link; hash routes are fine
facilio vibe share-link --preview --json       # { url, linkId, expiresAt, … }
facilio vibe share-link --expires 600 --session 1800 --reusable   # link lifetime / session length (seconds) / allow several opens
facilio vibe share-link --title "…" --description "…" --image <url>   # what the link preview shows in chat
```

- **The link acts as you.** Anyone who opens it gets your session for `--session` seconds (default 3600), with your Facilio permissions — writes included. Send it only to people who may act as you, keep `--expires` short, and avoid `--reusable` unless needed. Never put one in a deploy message, the knowledge, or a shared channel.
- Without `--preview` it opens the production host, which shows nothing new until the user publishes.
- **Project** is `own` (separate preview and production databases and agents — Publish copies preview to production) or `shared` (one database and one copy of each agent); see `preview-and-production.md`. **Access** is who can open the app, set in the Studio: `private`, `public`, `org: all <group>` or `org: <group>, N selected`. Both are read-only here.
- **Logo and thumbnail are set only by their own commands.** `app create` does not give the app a logo or a thumbnail — don't pass `--logo` to it or expect a create prompt to set one. After `app create`, run `facilio vibe app logo <file>` and `facilio vibe app thumbnail <file>`; nothing else sets them. Either can be re-run any time to replace the image. png / jpg / jpeg / webp / gif / svg, ≤ 2 MB; `--app <linkName>` targets another app.
- **Never** name an app starting with `preview-` — reserved for each app's auto-generated preview environment; a collision is rejected or shadows another app's preview URL. Push back and suggest a rename.
- Run `app create` **once per app**. Shipping a new version? Skip it and just `deploy`.

## Deploy

```bash
# THE SHAPE OF EVERY DEPLOY — update the knowledge files for what changed, then test,
# build and ship. A failing test stops the chain.
npm test && npm run build && facilio vibe deploy -m "what changed"

facilio vibe deploy --knowledge-unchanged   # only when this deploy doesn't change what the app does

facilio vibe deploy --prod             # records production intent (does NOT bypass preview)
facilio vibe deploy --app <linkName>   # ship the same build to a different app
facilio vibe deploy --no-source        # skip attaching the project source
```

`deploy` reads `vibe.json`, zips `build.publish` (must contain `index.html`), uploads, publishes, polls to `DEPLOYED`/`FAILED`, and prints the live URL + an immutable versioned URL. Since **CLI 0.10.7** it also **attaches the project source** to the deployment by default (`--no-source` opts out) — see *Source attached to the deployment* below.

### Retired step — do NOT run it

A step that older versions of this guide made mandatory is **gone**. Do not run it, do not chain it into a deploy, and do not suggest it:

- **`facilio vibe git push` — RETIRED.** The CLI still lists it, but don't run it. Source export is no longer a separate command. `deploy` attaches the project source itself (see below), so there is nothing to push. If you find it in the CLI's help, an old README or a habit, treat it as stale.

**A deploy is now just: update the knowledge files, test, build, then `facilio vibe deploy -m "…"`.** Hand over the preview URL once that succeeds. Never run `deploy` on its own to get past failing tests. See `references/testing.md`.

- **`-m, --message "<text>"`** — a short description shown next to the version in the Deploys history. Always pass it so each version is self-explanatory ("added file upload", "fix login redirect"). Combines freely with `--prod` / `--app`.
- **`--no-source`** — skip attaching the project source to this deployment. Source is attached **by default** (CLI 0.10.7+); pass this only when you have a reason not to ship it.

### Knowledge — shipped with every deploy (folder: CLI 0.13.0+)

Every app has **knowledge**: Markdown covering the app's **use case, business requirements, the solution implemented, technical details and test cases**. Keep it as a `knowledge/` folder with **one file per topic** — `README.md`, `use-case.md`, `business-requirements.md`, `solution.md`, `technical/<part>.md`, `test-cases.md` — and `"knowledge": "knowledge/"` in `vibe.json`. The layout and what each file must say are in `references/knowledge.md`; load it before writing or updating the knowledge. `deploy` **requires** it and uploads it after the deploy succeeds. It becomes the **preview** knowledge; when the user publishes that version, production points at the same files. Both are shown on the app's **Knowledge** tab in the Studio, as a folder tree that marks files New / Changed / Removed against production.

- **Where:** whatever `vibe.json` → `knowledge` names — a folder (every `.md` under it that the source zip ships: `.gitignore` honoured, `.git` and `node_modules` skipped), a `.md` file, or a list of either. Default `KNOWLEDGE.md` at the project root. `.md`, UTF-8, ≤ 1 MB per file, ≤ 5 MB and ≤ 200 files in total. `facilio vibe app create` writes a starter `KNOWLEDGE.md`; split it into the folder before the first deploy.
- **Required, and always preferred.** Ship updated knowledge with every deploy. Deploy without it only when the knowledge step itself fails (the upload failed after a successful deploy, or the region doesn't store knowledge yet) — tell the user, and the next deploy carries it. See `references/knowledge.md` → *Knowledge is required*.
- **Keep it current — it is part of the change.** Before every deploy, update every file this change touches (a new requirement, screen, table, function, job, webhook, agent, rule, or test). Describe the app as it now is, not a changelog.
- **Unchanged knowledge → the deploy is refused** with `Knowledge (…) is unchanged since vN`. Adding, editing, renaming or deleting any file counts as a change. Pass `--knowledge-unchanged` **only** when the deploy truly doesn't change what the app does (a style tweak, a copy fix) — never just to get past the check.
- **Missing knowledge → the deploy is refused** before anything uploads. Create it; `--knowledge-unchanged` doesn't skip that.
- **Folder on a CLI below 0.13.0** fails with *must be a Markdown file ending in .md* — update the CLI. **`This region's server takes a single knowledge file only`** means the app's region isn't updated yet: fold the files into one `KNOWLEDGE.md` for now (`references/knowledge.md` → *Single-file fallback*).
- On success the CLI prints `Knowledge: 9 knowledge files (12.4 KB) updated on preview with vN` (or the single file's name). If the deploy succeeds but the knowledge upload fails, the command exits non-zero saying so — deploy again.

### Source attached to the deployment (CLI 0.10.7+)

Every `deploy` uploads a zip of the project **source** alongside the built bundle, so a deployed version carries the code that produced it. On success the CLI prints a line like `Attached source (30 files, 501.1 KB)`.

**What gets excluded, in three independent layers:**

1. **Always skipped** — `.git` and `node_modules`, hardcoded, regardless of `.gitignore`.
2. **`.gitignore`** — in a git repo the CLI asks git itself (`git ls-files -co --exclude-standard`), so every ignore source applies (root + nested `.gitignore`, `.git/info/exclude`, the global excludesfile). **Not** a git repo? It walks the tree and applies rules parsed from the project's **root** `.gitignore` only.
3. **The publish dir** — `build.publish` (e.g. `dist/`) is dropped, because the built output already went up as the deployment artifact; including it would ship every file twice.

**A project with no `.gitignore` ships everything except those.** That sweeps up editor and tool droppings — `.claude/`, `.vscode/`, `tsconfig.tsbuildinfo`, `.DS_Store`. Add a `.gitignore` before the first deploy; it's the only lever over layer 2.

**Best-effort, and silent when it fails.** If the bundle exceeds **50 MB**, or the upload errors, the CLI warns and **the deploy still succeeds** — the version simply has no source attached. The only signal is the absence of the `Attached source (…)` line, so check for it rather than assuming.

**This replaces `facilio vibe git push`.** The source now rides along on the *deployment record* in the Studio; there is no separate push step and no separate GitHub destination to keep in sync.

### Preview vs. production — load-bearing

- **Every CLI deploy lands on the preview URL only.** Production cutover is a **user action** (Publish) in the platform.
- `--prod` only records the deployer's intent so the platform's promote UI highlights the version — it does **not** cut over.
- **Never tell the user a change is live in production after `facilio vibe deploy`.** Say it's on preview and they promote from the platform.

## Pull — get back what deploys shipped (CLI 0.14.0+)

For when you **don't have the app's code**, or don't have its latest version — another person built it, it was built on another machine or in an earlier sandbox, or the local copy is behind. Two read-only commands hand back what deploys uploaded. **They only fetch: they print a URL or text and write nothing.** Downloading, unzipping and writing files is your job.

```bash
facilio vibe pull                      # the latest deploy — what preview serves
facilio vibe pull 7                    # a specific version (7 or v7; the Deploys tab lists them)
facilio vibe pull --prod               # the version live in production
facilio vibe pull --app <linkName>     # outside the project folder (no vibe.json here)
facilio vibe pull --json               # { versionNumber, deploymentId, status, live, preview, sizeBytes, fileName, downloadUrl, expiresAt, … }

facilio vibe knowledge pull                    # preview's knowledge files
facilio vibe knowledge pull --prod             # production's
facilio vibe knowledge pull --app <linkName>   # outside the project folder
facilio vibe knowledge pull --json             # { files: [{ path, content, sizeBytes, sha256 }], … }
```

### `facilio vibe pull [version]` — the source zip

- Prints a line naming the version, then (last line) a **signed download URL** for the source zip that deploy attached to that version (*Source attached to the deployment* above). It is **valid for 15 minutes** and needs **no login** — `curl` it directly. If it expires, run `pull` again for a fresh one.
- **The version is positional** (`facilio vibe pull 7`, or `v7`) — not `--version`, which prints the CLI's own version. Pass a version **or** `--prod`, not both. With neither, you get the latest deploy, i.e. what preview serves.
- Download and extract it yourself:

  ```bash
  facilio vibe pull --app <linkName>                           # copy the URL on its last line
  curl -fsSL -o src.zip "<url>" && unzip -q src.zip -d <folder>
  ```

- The zip holds the project as deployed: `vibe.json`, `package.json`, `src/`, `functions/`, its knowledge (`knowledge/` or `KNOWLEDGE.md`), … at its root. It does **not** hold `node_modules`, the publish dir (`dist/`), `.git`, or anything `.gitignore` excluded (such as a local `.env`) — run `npm install` in the extracted folder before building or testing.
- **Extract into an empty folder.** Unzipping over a project with local changes **overwrites** every file the zip has and **deletes nothing**, so local edits are lost and files removed since that version stay behind. If you must update an existing checkout, first check for local changes (`git status`, or ask), extract to a fresh folder and compare, then copy across what you mean to.
- A warning that the version is `FAILED` (or not `DEPLOYED`) means you got the source that version was built from, not what's serving. A version with no attached source (deployed with `--no-source`, before deploys attached source, or its upload failed) is an error that lists the versions that do have source — pull one of those.

### `facilio vibe knowledge pull` — the knowledge files

- Prints every knowledge file, each under a `==> path <==` header (the `head`/`tail` convention), preview's by default, production's with `--prod`. `--json` gives `files: [{ path, content, sizeBytes, sha256 }]` to write them out exactly.
- **Read it before changing an app you didn't build** — it is the app's use case, business requirements, solution, technical details and test cases (`references/knowledge.md`). It's also the quick way to answer "what does this app do?" without the code.
- The source zip already carries the knowledge as of that version; `knowledge pull` is for reading it alone, or for production's copy.

### Errors

| Message | Meaning |
|---|---|
| *No app given. Pass `--app <linkName>`* | Not in a project folder — pass `--app`; `facilio vibe app list` shows the names |
| *App "x" isn't in this account* | Wrong name, or a different account is active — check `facilio vibe app list`, or `facilio switch` (`build-accounts`) |
| *hasn't been deployed yet* / *has nothing live in production yet* | Nothing to pull for that choice — try without `--prod`, or the app has never been deployed |
| *has no knowledge on preview/production yet* | No deploy has shipped knowledge there (or production hasn't been published since) |
| *This region's Vibe server can't pull yet* | The app's region hasn't got the server update — nothing to do but wait; tell the user |
| `unknown command 'pull'` / `'knowledge'` | CLI below 0.14.0 — update it (`references/setup.md`) |

## The `@facilio/vibe-sdk`

```ts
import { createVibe } from '@facilio/vibe-sdk';
const vibe = createVibe();   // serverURL defaults to window.location.origin — no config
```

### Auth — read identity only from `getCurrentUser()`

```ts
const me = await vibe.getCurrentUser();
if (me) {
  // signed-in UI: me.user.email, me.user.name, me.user.uid, me.org.orgId
} else {
  // public app visitor: render the public UI. Do NOT call vibe.login().
}
```

- **Non-public app** (Share is not **Anyone**): `getCurrentUser()` is never `null`. The platform signs the user in before the app loads.
- **Public app** (Share → **Anyone**): `getCurrentUser()` is `null` for every visitor. That is valid. Never redirect to `vibe.login()`.

`getCurrentUser()` shape when signed in:

```json
{ "user": { "uid": 1, "email": "xyz@example.com", "name": "xxxxx", "username": "xyz" },
  "org":  { "orgId": 1 } }
```

Fields are **nested** — read `me.user.email` / `me.org.orgId`, never `me.email`. `vibe.isAuthenticated()` returns a boolean; `vibe.logout()` signs out.

### Data, functions, agents & files

- `vibe.executeFunction(name, handler, args)` — call the app's own server function. **This is how the browser reaches Facilio data and 1000+ connected apps:** the handler calls the connection action (`callAction`). See `build-functions` and `build-connections`.
- `vibe.executeAction(connectionSlug, actionSlug, payload)` — **deprecated.** Calls an action straight from the browser. Existing apps keep working, but write no new calls; move them into a handler when you touch the screen.
- `vibe.executeAgent(linkName, input, { fileIds })` — call one of the app's LLM agents by its `link_name` (not its name) (SDK v0.2.0+; `fileIds` needs v0.2.1+). See `build-ai-agents`.
- `vibe.uploadFile(file, name?)` / `listFiles()` / `downloadFile(fileId)` / `deleteFile(fileId)` — the app's runtime file store (SDK v0.2.1+). See `build-files`.
- `vibe.fetch(path, init)` — raw HTTP escape hatch (same-origin, cookies flow).

**Do NOT** call `vibe.login()` from an `executeFunction` catch block — a 401 there is just an error; surface `err.message`.

```ts
try {
  const assets = await vibe.executeFunction('cmms', 'listAssets', { limit: 20 });
} catch (err) {
  showError(err.message);   // do NOT vibe.login() here
}
```

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| Deploy fails: missing `index.html` | `build.publish` dir has no root `index.html` | Build first; point `build.publish` at the dir that emits `index.html` |
| "App not found" on deploy | `vibe.json` `app` unset or wrong | Run `facilio vibe app create`, or pass `--app <linkName>` |
| `app create` exits after the prompts, no app and no `vibe.json` | All prompt answers piped at once; the first prompt swallowed them | Feed one answer per prompt with a pause (see *Apps*), then check `vibe.json` |
| `Unknown category "x". Use one of: …` | Not a category the server knows | Run `facilio vibe app categories` and pass one of its values (e.g. `field_service`) |
| `unknown option '--category'` / `'--pwa'`, or `unknown command 'update'` / `'categories'` | CLI below 0.17.0 | Update the CLI (`references/setup.md`) |
| `unknown command 'share-link'` | CLI below 0.16.0 | Update the CLI |
| App not in the Facilio Builds mobile app | Not listed (`--pwa`), never published, or the user can't open it | `facilio vibe app get` → `Mobile app:`; `app update --pwa`; Publish in the Studio; check Share |
| User thinks change is live but it isn't | CLI deploy only reaches preview | Tell them to Publish in the platform; `--prod` is intent only |
| `me.email` is `undefined` | Fields are nested under `user`/`org` | Read `me.user.email`, `me.org.orgId` |
| Login redirect loops on every 401 | `vibe.login()` wired into action catch blocks | Remove it and surface `err.message` |
| Public app sends every visitor to a sign-in page | `vibe.login()` called when `getCurrentUser()` is `null` | In a public app `null` is valid. Render the public UI. |
| Deploy uploads stale files | Build not re-run before deploy | `npm test && npm run build && facilio vibe deploy -m "…"` |
| Preview is broken although the deploy succeeded | Deployed without running tests, or tests don't cover the changed flow | Add a test that reproduces it, fix, then deploy through the full gate (`references/testing.md`) |
