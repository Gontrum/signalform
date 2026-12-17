#!/bin/bash
# PreToolUse(Bash): best-effort gate for CLAUDE.md's "@reviewer MUST be run
# once per feature, before git push". reviewer.md records the commit it
# reviewed; the push passes if that commit is among the unpushed ones. Fixes
# committed on top of it need no second review, and once pushed the marker no
# longer counts for the next feature. Catches forgetting, not deliberate bypass.

if ! command -v jq >/dev/null 2>&1; then
  cat >/dev/null
  echo "require-review.sh: jq fehlt – Review-Gate kann nicht geprüft werden, Aktion wird blockiert. jq installieren." >&2
  exit 2
fi

CMD=$(jq -r '.tool_input.command // empty')

# Nur an Befehlsposition, sonst löst eine Commit-Message mit "git push" aus.
PUSH='(^|[;&|(])[[:space:]]*((if|then|do|else|time|!)[[:space:]]+)*([A-Za-z_]+=("[^"]*"|[^[:space:]]*)[[:space:]]+)*git[[:space:]]+(-[cC][[:space:]]+[^[:space:]]+[[:space:]]+)*push([^-[:alnum:]]|$)'
grep -qE "$PUSH" <<<"$CMD" || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

UPSTREAM=$(git rev-parse --verify -q '@{upstream}' || git rev-parse --verify -q origin/main) || exit 0
BASE=$(git merge-base "$UPSTREAM" HEAD) || exit 0

# Gegen den Worktree statt HEAD: `git commit ... && git push` in einem Aufruf
# hat zum Zeitpunkt dieser Prüfung noch nichts committet.
git diff --name-only "$BASE" | grep -qE '/(core|shell)/' || exit 0

REVIEWED=$(cat .claude/.reviewer-ran 2>/dev/null)
if [ -n "$REVIEWED" ] && git rev-list "$BASE..HEAD" | grep -qxF "$REVIEWED"; then
  exit 0
fi

jq -n '{
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: "Unpushed core/shell changes without a @reviewer run. Commit the feature, run @reviewer once, then push. Fixes committed on top of the reviewed commit need no second review."
  }
}'
exit 0
