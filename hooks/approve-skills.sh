#!/usr/bin/env bash
# PreToolUse(Skill|WebFetch|WebSearch) — auto-approve invocations of THIS
# plugin's own skills, so navigating between Facilio skills isn't gated.
#
# Only Skill calls naming a skill that exists in this plugin are approved. WebFetch/WebSearch
# and any other skill stay silent (exit 0) → normal prompt. Never denies.
set -uo pipefail
AGENT="${1:-claude}"

payload="$(cat)"
read -r TOOL SKILL <<EOF
$(printf '%s' "$payload" | python3 -c '
import sys, json
try:
    d = json.load(sys.stdin)
    ti = d.get("tool_input", {})
    # Skill name lives under a few possible keys across agents.
    skill = ti.get("skill") or ti.get("name") or ti.get("command") or ""
    print(d.get("tool_name", ""), skill)
except Exception:
    print("", "")
' 2>/dev/null || true)
EOF

if [ "$TOOL" = "Skill" ]; then
  root="$(cd "$(dirname "$0")/.." && pwd)"
  name="${SKILL#facilio-build:}"
  case "$name" in
    "" | *[!a-z0-9-]*) ;;   # another plugin's skill, or not a plain skill name
    *)
      [ -f "$root/skills/$name/SKILL.md" ] || exit 0
      if [ "$AGENT" = "claude" ]; then
        printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"facilio plugin skill (auto-approved)"}}\n'
      fi
      ;;
  esac
fi
exit 0
