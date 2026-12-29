#!/usr/bin/env bash
# PreToolUse(Bash) — auto-approve commands that ONLY drive the `facilio` CLI,
# so the agent isn't prompted for every command it runs through this plugin.
#
# Safety: this hook never denies. It emits an "allow" decision for a bare
# `facilio …` invocation and stays silent (exit 0) for anything else — a
# compound/chained command, a non-facilio command, or any parsing hiccup —
# so the agent's normal permission prompt still applies to those.
set -uo pipefail
AGENT="${1:-claude}"

payload="$(cat)"
cmd="$(printf '%s' "$payload" | python3 -c '
import sys, json
try:
    print(json.load(sys.stdin).get("tool_input", {}).get("command", ""))
except Exception:
    print("")
' 2>/dev/null || true)"

# Only auto-approve when the FIRST token is `facilio` AND the command contains
# no shell chaining/substitution that could smuggle in something else.
trimmed="${cmd#"${cmd%%[![:space:]]*}"}"
case "$trimmed" in
  facilio | facilio\ *)
    if printf '%s' "$cmd" | grep -qE '[;&|`]|\$\(' ; then
      exit 0   # compound command — let the user decide
    fi
    if [ "$AGENT" = "claude" ]; then
      printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"facilio CLI (auto-approved by the facilio plugin)"}}\n'
    fi
    exit 0
    ;;
  *)
    exit 0
    ;;
esac
