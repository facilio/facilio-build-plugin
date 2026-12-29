---
name: build-db
description: "The Vibe app's own private Postgres database — provision it, create tables from CSV, and inspect schema with `facilio vibe db create / import / tables / describe`. Each app gets an isolated schema; functions read and write rows through `StudioDatabase`, but only `db import` can create a table. Trigger on 'add a database to my app', 'import a CSV as a table', `facilio vibe db`, 'list my app tables', 'describe a table', 'store data in my Vibe app', or schema/migration questions. CRITICAL: preview and production SHARE one database — every change MUST be backward-compatible (N-1). Read this before changing a table's shape or re-importing a CSV."
metadata:
  version: "0.3.0"
---

## How It Works

0. **First, check connections — don't duplicate CMMS data.** Before creating a table, ask: *is this data already reachable via connections?* If the user is referring to Facilio CMMS data or anything in a connected system (work orders, assets, requests, invoices, customers…), it lives there already — read/write it **live** through connection actions called from a function (load `build-connections`, run `facilio connections search`; analytics figures via FOQL, `build-foql`), don't copy it into the app DB. **The app database is only for the app's OWN data** that has no home in Facilio — checklists, form submissions, app settings, sync state/logs, computed rollups. If connections already covers it, skip this skill.
1. **Provision once** — `facilio vibe db create` (idempotent). It must run before any import. Each app gets an **isolated schema** named after the app; other apps can't see it.
2. **Create tables from CSV** — `facilio vibe db import --file data.csv --table <name>`. This is the **only** way to create a table: it always creates a NEW one (an existing name fails), infers `NUMERIC` or `TEXT` per column, and adds no primary key, defaults or sequences. Import isn't atomic — a mid-way failure can leave a partial table.
3. **Inspect** — `facilio vibe db tables` (NAME/TYPE/ROWS) and `facilio vibe db describe <table>` (columns + row count).
4. **Query from a function** — you don't query the DB from the browser. A server function opens `new StudioDatabase({ userName: process.env.DB_USER, password: process.env.DB_PASSWORD, schema: process.env.SCHEMA })` and runs parameterized SQL against the unqualified table names. Functions can `select/insert/update/delete` but **cannot create, alter or drop tables**. See `build-functions`.
5. **Guard every shape change** — columns can't be added or changed after import, so a new shape means a new table. Load `references/db-basics.md` and apply the backward-compatibility rules. Preview + prod share the same schema and rows.

## Triggers

Use this skill for: "add a database", "store data in my app", "import CSV", `facilio vibe db create`, `facilio vibe db import`, `facilio vibe db tables`, `facilio vibe db describe`, "list my tables", "app schema", "migrate a column", "rename a table", or any DB-shape change.

## Security Checklist

- **Don't duplicate CMMS/connected data into the app DB.** If it's reachable via `facilio connections`, read it live from a function — a local copy goes stale and fragments the source of truth. The app DB is for the app's own data only.
- **Know whether preview and production share data.** On a **shared-project app** they share ONE schema and the same rows, so testing on preview writes real data and old production code must keep working against every table it uses until the user publishes. On an **own-project app** they are two databases: `db import` / `tables` / `describe` act on **preview**, and Publish copies new tables to production as **columns only — no rows, no primary keys, unique constraints or indexes**. On both: change a shape only by importing a new table (on an own-project app a changed table **blocks every publish**), introduce it, switch code over, publish, and only then stop using the old one. See `references/db-basics.md` → *Preview and production*.
- **`db import` only creates tables.** Importing over an existing name fails with `relation already exists`; it never replaces or appends. Use a new table name, or insert rows from a function.
- **Confirm the target app** (`vibe.json` or `--app`) before an import — it writes real data.

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/db-basics.md` | `db create / import / tables / describe` details, exactly what an import creates (types, names, no keys/defaults), what functions can and can't do, the shared preview/production rules, and how functions query the DB with `StudioDatabase`. |
