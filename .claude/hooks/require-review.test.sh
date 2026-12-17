#!/bin/bash
# Regressionstest für require-review.sh, gegen ein Wegwerf-Repo.
# Aufruf: bash .claude/hooks/require-review.test.sh

HOOK="$(cd "$(dirname "$0")" && pwd)/require-review.sh"
REPO=$(mktemp -d) || exit 1
trap 'rm -rf "$REPO"' EXIT
export CLAUDE_PROJECT_DIR="$REPO"
cd "$REPO" || exit 1

fail=0
count=0
check() {
  local want=$1 label=$2 cmd=${3:-git push origin main} out got=allow
  count=$((count + 1))
  out=$(jq -nc --arg c "$cmd" '{tool_input:{command:$c}}' | "$HOOK")
  [ -n "$out" ] && got=$(jq -r '.hookSpecificOutput.permissionDecision' <<<"$out")
  if [ "$got" != "$want" ]; then
    fail=1
    printf 'FAIL want=%s got=%s : %s\n' "$want" "$got" "$label"
  fi
}
commit() {
  mkdir -p "$(dirname "$1")"
  echo "$RANDOM$RANDOM" >>"$1"
  git add "$1"
  git -c user.name=t -c user.email=t@t -c commit.gpgsign=false commit -q --no-verify -m "$1"
}
pushed() { git update-ref refs/remotes/origin/main HEAD; }
reviewed() { git rev-parse HEAD >.claude/.reviewer-ran; }

git init -q -b main
mkdir .claude
commit README.md
pushed

check allow "nichts ungepusht"
commit docs/a.md
check allow "nur Doku"
echo x >src.txt && mkdir -p f/core && echo x >f/core/a.ts && git add f/core/a.ts
check deny "Commit und Push in einem Aufruf" "git commit -m x && git push"

commit f/core/a.ts
check deny "kein Marker"
for cmd in "git push" "cd /x && git push origin main" "git -C /repo push" \
  'GIT_SSH_COMMAND="ssh -o A=20" git push origin main' \
  "if git push; then echo ok; fi" $'git status\ngit push --no-verify'; do
  check deny "erkannt: $cmd" "$cmd"
done
for cmd in "git commit -m 'block git push without review'" "git stash push" \
  "git push-foo" "git log" "git commit -m x"; do
  check allow "kein Push: $cmd" "$cmd"
done

date +%s >.claude/.reviewer-ran
check deny "alter Zeitstempel-Marker"
reviewed
check allow "Review auf HEAD"
commit f/shell/b.ts
check allow "Fix nach dem Review"
pushed
commit f/core/c.ts
check deny "naechstes Feature, alter Marker"

if [ $fail -eq 0 ]; then
  echo "require-review.sh: $count Faelle ok"
fi
exit $fail
