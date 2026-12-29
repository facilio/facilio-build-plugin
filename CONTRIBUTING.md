# Contributing to Facilio Build skills

How to create, extend, and maintain the Vibe agent skills. Read this before submitting a change.

## Repository layout

```
skills/
  build-app/SKILL.md             ← routing layer (no deep technical content here)
  build-connected-app/           ← places apps on Facilio screens (Vibe apps and other Connected Apps)
  build-{feature}/
    SKILL.md                     ← thin entry point: frontmatter + How It Works + Triggers + References table
    references/
      {topic}.md                 ← detailed technical content, loaded on demand
```

The `build-app` router routes to feature skills; feature skills route to reference files. **Never inline detailed technical content in a SKILL.md** — it loads on every match and bloats context.

## The 3-tier loading model

| Tier | What loads | When |
|------|-----------|------|
| 1 — Metadata | YAML frontmatter (`name`, `description`, `metadata`) | Always, for routing |
| 2 — Body | Full SKILL.md | Only when `description` matches the query |
| 3 — References | A single `references/*.md` | Only when a How-It-Works step loads it |

**The `description` is the only content available at routing time.** Every product name, command, symptom phrase, and error term that should trigger a skill MUST appear in its `description` — the `## Triggers` body section is a fallback, not a routing input.

## SKILL.md format

```markdown
---
name: build-{feature}
description: "1–3 sentences, 250–500 chars. Feature name + every trigger phrase, command, and symptom. Include quoted phrases like 'schedule a job' and code terms like `facilio vibe jobs`."
metadata:
  version: "0.1.0"
---

## How It Works
1.–5. numbered decision steps (what to check, which reference to load, what gotcha to apply).

## Triggers
Exhaustive phrase list — backticks for code terms, quotes for natural language.

## Security Checklist   (when the feature changes live state)
Bullet rules.

## References
| Reference | Load when… |
```

Rules:
- Keep `SKILL.md` under ~150 lines; move detail to references.
- `metadata.version` is semver — patch for fixes, minor for new reference files, major for structural/routing changes.

## Reference file format

Plain Markdown, no frontmatter. End every reference with a `## Common Errors` table (`Error | Cause | Fix`) — not "Troubleshooting" or "Gotchas". Code examples must be complete and runnable.

## Naming

| Thing | Convention | Example |
|-------|-----------|---------|
| Skill dir | `build-{feature}` (the router is `build-app`) | `build-jobs` |
| `name` field | matches dir | `build-jobs` |
| Reference file | `{topic}-basics.md` | `jobs-basics.md` |

## Ground rules

- **CLI-first, no MCP, functions at runtime.** All Facilio data access is discovered with `facilio connections` and called from a function (`callAction`), reached from the browser with `vibe.executeFunction`. Browser `vibe.executeAction` is deprecated: no new examples use it. Never introduce an MCP server or a guessed `/api/...` URL.
- **Rediscover, don't hardcode.** Don't bake action-slug lists into references — they evolve.
- Add a routing-table row in `skills/build-app/SKILL.md` and a README row for every new skill.

## Vendored skill: `build-frontend`

- `skills/build-frontend/` is copied from the Connected App skill in `bitbucket.org/facilio/facilio-connected-app-review-skill`.
- Upstream `main` is version 0.2.1, at `plugins/facilio-connected-app-review/skills/facilio-connected-app-review/`. Its `references/` and `scripts/` match this copy, except that this copy names the Apps SDK `beta` build instead of `beta6`.
- A rename to `facilio-connected-app` (version 0.3.0) is planned but not yet merged. After it merges, the path is `plugins/facilio-connected-app/skills/facilio-connected-app/`.
- `references/` and `scripts/` are unchanged copies. They keep the upstream format and have no `## Common Errors` tables, so they stay easy to sync.
- Only `SKILL.md` differs from upstream: the frontmatter (`name`, `description`, `metadata`), the `#` heading, and the `## Facilio Vibe apps` section.
- To sync: copy upstream `references/` and `scripts/` over these files, then merge upstream `SKILL.md` changes by hand and keep the local differences.

## Source of truth

- Public guide: https://facilio.com/developers/docs/vibe/llms.txt
