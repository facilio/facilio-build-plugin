# FOQL basics — the SELECT dialect

FOQL is a read-only, SQL-like `select` over **one** Facilio module. The server parses it, turns it into a normal record query (org scoping and module read permissions enforced), and returns rows. It never writes. **In Vibe apps, use it for analytics only** — counts, totals, averages, breakdowns, rankings. Lists of records and record details use the CMMS list/get actions.

There are two FOQL shapes in Facilio. This doc is the **full SELECT** passed as `q` to the FOQL query action. Report, chart and card filters (and rule/SLA `criteria`) take a **WHERE-clause only** string such as `status = 'Open' and priority >= 3`. Never put `select … from …` in a WHERE-only filter, and never omit `select`/`from` from `q`.

## Statement shape

```
select <items> from <module> [where <cond>] [group by <f,...>] [order by <item,...>] [limit <int>] [offset <int>]
```

Clauses in this order; only `select` and `from` are required. One statement, one module. With no `limit`, up to 2000 rows come back.

## SELECT items

- **Field path** — `subject`, `vendor.name`, `vendor.moduleState.displayName` (a lookup can be followed up to two hops: `lookup.lookup.field`).
- **Aggregate** — `count(field)`, `sum(field)`, `avg(field)`, `min(field)`, `max(field)`; exactly one field inside.
- **Alias** — `as <name>`: non-empty and unique. The response uses the alias as the key.
- A lookup selected **without** a dot returns only the related record's **id**. `status` is a lookup to a state record, so select `status.displayName` for the label.
- Multi-select picklists come back as label arrays; multi-lookups as `[{ id, name }]`.
- **Following a lookup is an inner join: records whose lookup is empty drop out.** `group by category` keeps a "no category" bucket; `group by category.name` silently loses it, so the buckets no longer add up to the total. When completeness matters, group on the bare lookup (ids, nulls kept) and map ids to names from one reference-data call, or run a separate `count(id) … where category is null`.
- Labels are returned exactly as stored, including stray trailing spaces (`'Assigned '`). Trim for display; match the exact stored value in `where`.

## WHERE — operators by the left field's type

| Field type | Valid operators |
| --- | --- |
| Text | `=`, `!=`, `like`, `not like`, `in`, `not in`, `is null`, `is not null` |
| Number / Decimal / Currency | `=`, `!=`, `>`, `>=`, `<`, `<=`, `between`, `not between`, `in`, `not in`, `is [not] null` |
| Date / DateTime | `=`, `!=`, `>`, `>=`, `<`, `<=`, `between`, `not between`, `in`, `not in`, `is [not] null` |
| Boolean | `=` only (`true` / `false`) |
| Picklist / Enum | `=`, `!=`, `in`, `not in`, `is [not] null` |
| Lookup | `=`, `!=`, `in`, `not in`, `is [not] null` (compares the related **id**) |
| Multi-lookup | `in`, `not in`, `is [not] null` |

- Picklist values are checked against the field's allowed values — a value that doesn't exist fails with `VALIDATION_ERROR` and lists the valid ones. Take values from the metadata action, not from memory.
- String values in single quotes (`'High'`); identifiers never quoted. Escape a quote inside a value by doubling it (`'O''Brien'`).
- `like` wildcards: `'AC%'` starts with, `'%pump'` ends with, `'%filter%'` contains.
- Parenthesise any condition that mixes `and` and `or`.
- Filter on a related label by traversing it: `where status.displayName = 'Closed'`, `where vendor.name like '%Cooling%'`.
- Long free-text fields (Description, Comments, Terms and Conditions) can't be used in `where` at all.

### Dates

Write dates as **quoted ISO-8601 with an explicit zone**: `'2026-10-01T00:00:00+04:00'` (the org's offset) or `'2026-10-01T00:00:00Z'` (UTC).

- Don't hand-compute epoch milliseconds — it's the most common cause of a confident number for the wrong year. Reuse an epoch only when it came from a previous result.
- A bare `'2026-10-01'` means UTC midnight; off UTC it straddles the wrong day.
- `'2026-10-01T00:00:00'` (no zone) and `'2026-10-01 00:00:00'` (space for `T`) are rejected.
- For a period, the end bound is the **first moment of the next period**: `createdTime between '2026-01-01T00:00:00Z' and '2026-04-01T00:00:00Z'`.

In the function, build these strings from real `Date` math in the org's time zone, not by string-pasting a month number.

## `in` and subqueries

Wrap every `in` / `not in` predicate in its own parentheses, and its list or subquery in another pair:

```
(priority in ( 'High', 'Medium' ))
(workorder in ( select id from workorder where priority = 'Medium' ))
```

A subquery is allowed only on the right of `in` / `not in`, selects exactly one type-compatible field, has no aggregate, and is not nested. When you already know the id, prefer `lookup = <id>`.

## Aggregates, group by, order by, paging

- `sum` / `avg` / `min` / `max` on numeric fields only; `count` also works on lookup and picklist fields.
- If an aggregate is mixed with plain columns, **every** plain column must appear in `group by`.
- `group by` accepts traversed paths (`group by status.displayName`, `group by vendor.name`) — group on the label you want to show.
- `order by` takes plain columns (or their aliases), `asc` by default, up to 10. **An aggregate can't be ordered:** its alias errors with `INVALID_SELECT_FIELD`, and writing the aggregate itself (`order by sum(totalCost) desc`) is silently ignored. Sort grouped rows in code.
- With `group by`, a `limit` cuts arbitrary buckets (there's no aggregate ordering), so leave it off unless you're sure the bucket count is small.
- `limit` up to 2000; `offset` skips rows. Don't page raw rows with FOQL — record lists belong to the list actions.

## Hard limits

| Limit | Max |
| --- | --- |
| Rows (`limit`) | 2000 |
| Joins (dot hops across the query) | 5 |
| Conditions in `where` | 25 |
| `order by` fields | 10 |
| `group by` fields | 4 |
| Aggregates | 5 |
| Long free-text fields in `where` | 0 |

## Validate before sending

1. One `select`, clauses in order, `select` + `from` present, one module.
2. Strings single-quoted, identifiers unquoted, dates quoted ISO-8601 with a zone.
3. Each operator valid for its field's type; each value's type matches.
4. Every plain column in `group by` when aggregating; `sum`/`avg`/`min`/`max` only on numbers.
5. No duplicate columns or aliases; every `as` has a name.
6. Parentheses balanced; mixed `and`/`or` parenthesised; every `in` double-parenthesised.
7. Within every limit above; no long free-text field in `where`.
8. Subqueries: one field, right of `in`/`not in`, not nested.
9. Lookups whose labels the UI shows are traversed (`vendor.name`, not `vendor`).
10. No `order by` on an aggregate.

## Examples

```sql
-- KPI: closed work orders
select count(id) as closed from workorder where status.displayName = 'Closed'

-- Breakdown by state, one row per state
select status.displayName as state, count(id) as total from workorder group by status.displayName

-- Spend and count by category and status for low priority
select category.name, status.displayName, sum(totalCost) as spend, count(id) as woCount from workorder where priority = 'Low' group by category.name, status.displayName

-- Spend per vendor (sort by spend in code for a "top 10")
select vendor.name, sum(totalCost) as spend from workorder group by vendor.name

-- Created in Q1 2026 (UTC), by category
select category.name, count(id) as total from workorder where createdTime between '2026-01-01T00:00:00Z' and '2026-04-01T00:00:00Z' group by category.name

-- High and medium priority work orders by state
select status.displayName as state, count(id) as total from workorder where (priority in ( 'High', 'Medium' )) group by status.displayName

-- Items whose parent work order is Medium priority, counted
select count(id) as items from workorderItem where (workorder in ( select id from workorder where priority = 'Medium' ))
```

Module and field names here are typical; always confirm them with the module's metadata action.

**Refuse, don't guess:** writes ("close all completed work orders"), a `from` over more than one module, a filter on a long free-text field ("description contains 'urgent'"), a field or module you can't resolve exactly, an operator the type doesn't allow, or a date range you'd have to guess. Say what's missing instead of sending a near-miss — a plausible wrong number is worse than none.

## Common Errors

Errors come back inside a successful action call as `{ success: false, error: { code, message } }` — check `success`, not only that the call didn't throw.

| Error | Cause | Fix |
| --- | --- | --- |
| `SYNTAX_ERROR` | Missing `select`/`from`, unbalanced parentheses, non-select statement, `as` with no alias | Use the statement shape above; balance and double-parenthesise `in` |
| `INVALID_QUERY` | Unknown field/module, operator not valid for the type, wrong value type, aggregate on a non-number, plain column missing from `group by`, long free-text field in `where` | Read the module metadata; check the operator matrix and validate list |
| `INVALID_SELECT_FIELD` / `Unknown field 'sum(x)'` | Field name typo or wrong case, a dot path through a non-lookup, or `order by` an aggregate alias | Exact names from metadata; sort aggregates in code |
| `VALIDATION_ERROR` — `Invalid value 'X' for field 'priority'. Valid values: …` | A picklist value that doesn't exist in this org | Use a value from the message or the module metadata |
| Group totals don't add up to the overall count | Grouping/selecting through a lookup (`category.name`) drops records with an empty lookup | Group on the bare lookup and map ids to names, or count the `is null` bucket separately |
| `INVALID_MODULE_NAME` | Display name or wrong case in `from` | Use the module's API name (`workorder`, `custom_taxi`) |
| `DUPLICATE_DATA` | Same column selected twice, a repeated alias, or a repeated `group by` field | Remove duplicates; unique aliases |
| `LIMIT_EXCEEDED` | Over 2000 rows, 5 joins, 25 conditions, 10 order-by, 4 group-by or 5 aggregates | Aggregate instead of listing; split into two queries |
| `UNAUTHORIZED` (401) | The caller (or a public app's agent user) can't read a module the query touches | Grant the CMMS role read access; least privilege |
| Rows not sorted as asked | `order by` on an aggregate is ignored | Sort the grouped rows in code |
| Figure is for the wrong period | Hand-computed epoch, a zone-less or bare date, or an end bound on the last moment | Quoted ISO-8601 with zone; end bound = first moment of the next period |
| A bucket or row has no key at all | That's the null bucket (no status/vendor), or a null aggregate omitted from the row | Label it "None"; default missing aggregates to 0 |
