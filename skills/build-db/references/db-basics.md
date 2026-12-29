# The Vibe app database

Each Vibe app gets an **isolated Postgres schema** (`vibe_<app uuid>` on a shared-project app, `vibe` on an own-project app) with its own login — other apps can't see it. All commands accept `--app <linkName>` (default: `vibe.json`'s `app`).

## Commands

```bash
facilio vibe db create                                            # provision this app's schema + role + login (idempotent)
facilio vibe db import --file workorders.csv --table workorders   # create a NEW table from a CSV (columns inferred)
facilio vibe db tables                                            # list tables (NAME / TYPE / ROWS) — alias: ls
facilio vibe db describe workorders                               # columns (name / type / nullable) + row count — alias: desc
```

- **`db create` must run before `db import`**, and before any function can reach the database (the `process.env.SCHEMA / DB_USER / DB_PASSWORD` keys appear only after it). Safe to re-run.
- These four commands are the whole CLI surface. There is no SQL console, append, alter or drop command.

## What `db import` creates

`db import` turns a CSV into a **new** table. It always issues a plain `CREATE TABLE`:

- **The table must not exist yet.** Importing into an existing name fails with `relation "…" already exists` — it neither replaces nor appends. To load more rows into an existing table, insert them from a function.
- **Table name** = `--table`, else the file name; lowercased and must match `^[a-z_][a-z0-9_]{0,62}$`.
- **Columns** come from the header row, sanitised into Postgres identifiers (lowercase, `_` for other characters; duplicates get suffixes). Check the result with `describe` before writing SQL against it.
- **Only two column types**: `NUMERIC` when every non-empty value is a plain number (`-12`, `3.5`), otherwise `TEXT`. Dates and booleans become `TEXT`. **Codes with leading zeros (`007`, zip codes) become `NUMERIC` and lose the zeros** — if they must stay text, give at least one value a letter (e.g. `C007`).
- **No primary key, no defaults, no sequences, no `NOT NULL`.** Generate ids and timestamps in the handler — the sandbox has no `crypto`, so use e.g. `Date.now().toString(36) + Math.random().toString(36).slice(2, 8)` — and include an `id` column in the CSV if the app needs one.
- **Every data row must have exactly as many cells as the header**, or the whole import is rejected.
- **Not atomic**: `CREATE TABLE` and the chunked `INSERT`s run as separate statements. A failure mid-way leaves a partial table — check with `describe`.
- Every row is real data. A header-only CSV is rejected; to create an empty table, import one placeholder row and delete it from a function.

## Functions can read and write rows, but not change the schema

The app's login has data rights only: `select`, `insert`, `update`, `delete`. `create`, `alter` and `drop` fail with `permission denied for schema …`. So:

- **New tables come only from `db import`.** Design the CSV with every column the app will need, including ones that start empty (give them a sample value of the right shape so the type infers correctly).
- **Columns can't be added, renamed or retyped later.** A shape change means importing a new table and moving the app over to it.

## Preview and production — shared or separate, depending on the app

How preview and production relate depends on whether the app has a project of its own (the full picture, for every resource, is in `build-basics` → `references/preview-and-production.md`):

| | **Shared-project apps** | **Own-project apps** |
|---|---|---|
| Databases | **One**: preview and production read and write the same rows | **Two**: preview rows and production rows are separate |
| `db import / tables / describe` | the one database | the **preview** database |
| Schema name (`process.env.SCHEMA`) | `vibe_<appUuid>` | `vibe` (the same name in both databases) |
| Reaching production | nothing to do: there is one database | **Publish** creates every preview table production doesn't have yet |

### What Publish copies on an own-project app

- **Columns only.** Each new table is created in production with its columns, types, defaults and NOT NULL.
- **No rows.** Production tables start empty. CSV rows from `db import`, and anything written to the app database while testing on preview, stay in preview. (Records written to Facilio or a connected app through a connection action are real, from preview too.)
- **No primary keys, unique constraints or indexes.** `INSERT … ON CONFLICT` fails in production; queries on big tables scan.
- **A table whose columns differ between preview and production blocks the whole publish** and nothing is applied. The publish error names the table and the columns.
- **Tables are never dropped.** A table you stopped using in preview stays in production.

### Rules — safe on both kinds of app

At any moment two versions of the app are running — the **preview** version you just deployed, and the **production** version the user last published. The user may sit on that split for days, or never publish. So:

1. **Schema changes are new tables, introduced additively.** Import `workorders_v2`, ship code that reads/writes it (and, if needed, still reads the old one), publish, and only then stop using the old table. On a shared-project app this keeps production working against the shared tables; on an own-project app it is also the only shape change Publish accepts.
2. **Don't rely on test data staying out of production.** On a shared-project app, testing on preview writes real production data. Use clearly marked test records, and clean them up.
3. **Don't rely on preview data reaching production.** On an own-project app the live app starts with empty tables. If it needs starting data, load it from the live app after the first publish — a one-time admin action in the UI, or a job.
4. **Don't rely on keys or indexes.** Look a row up, then `UPDATE` or `INSERT`; don't use `ON CONFLICT`. Page every query.
5. **New code must tolerate rows written by old code**, and old code must tolerate rows written by new code — e.g. a column that new code fills but old code leaves empty.
6. **Never repurpose a column's meaning in place.** Old production code will keep writing the old meaning until the user publishes.

Bottom line: think **N-1 compatible**. If old-code + current-data doesn't work, or new-code + current-data doesn't work, the change isn't safe yet — split it into a compatible step now and a cleanup step later.

## Querying the DB from a function

You do NOT query the database from the browser, and you do NOT hardcode or ask for the schema or login. Inside a server function (see `build-functions`):

```js
import StudioFunctions, { StudioDatabase } from "@facilio/studio-functions";

const db = new StudioDatabase({            // inside execute(), never at module top level
  userName: process.env.DB_USER,           // NOT DB_USERNAME
  password: process.env.DB_PASSWORD,
  schema: process.env.SCHEMA,              // vibe_<uuid> or vibe — pass as-is
});
const { rows, truncated } = db.query(
  "select id, title from workorders where status = $1 limit $2",
  [args.status, 50],
);
```

- Write **unqualified** table names — exactly the `--table` you imported. Never put the schema into SQL.
- Parameterize every caller value (`$1, $2, …`).
- `db.query()` is synchronous; statement timeout is about 10 s and big results are capped (`truncated: true`), so page through large tables.

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| Import fails: "database not provisioned … run `vibe db create` first" | `db create` never ran | Run `facilio vibe db create` first |
| Import fails: `relation "…" already exists` | The table name is taken; import only creates tables | Pick a new name (e.g. `…_v2`), or insert the rows from a function |
| `table must match ^[a-z_][a-z0-9_]{0,62}$` | Name has spaces, dashes, capitals or starts with a digit | Rename with `--table` |
| A column is `TEXT` but should be a number | One non-numeric value (blank-looking `-`, `1,000`, `N/A`) in the CSV | Clean the CSV and import under a new name |
| Partial table after import | Import isn't atomic and failed mid-way | Check with `describe`; import a clean CSV under a new name |
| `permission denied for schema …` from a function | The function ran `create` / `alter` / `drop` | Functions can't run DDL; create tables with `db import` |
| `userName must be a non-empty string` in a function | DB not provisioned, or the code reads `DB_USERNAME` | `facilio vibe db create`; read `process.env.DB_USER` |
| `relation "…" does not exist` in a function | Wrong table name, or schema written into SQL | Use the exact imported name, unqualified; schema only via the constructor |
| Production breaks after a deploy | New code changed how a shared table is used | Follow the N-1 rules above; publish before retiring anything |
| Test rows show up in production | Shared-project app: preview and production share data | Mark and clean up test records |
| Live app shows no data, preview does | Own-project app: production has its own tables, empty after the first publish | Load starting data from the live app (rule 3) |
| Publish fails: *"the app's database tables differ between preview and production…"* | Own-project app: an existing table's columns changed in preview | Import the new shape under a new table name and move the code to it; leave the old table as it was |
| `there is no unique or exclusion constraint matching the ON CONFLICT specification` on the live host | Own-project app: production tables have no keys | Look up, then `UPDATE` or `INSERT` (rule 4) |
