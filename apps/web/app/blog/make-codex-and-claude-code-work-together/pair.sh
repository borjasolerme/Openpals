#!/usr/bin/env bash
# Codex reviews the branch, Claude Code fixes what it finds, the tests decide.
set -euo pipefail
base="${1:-main}"
rounds="${2:-3}"
mkdir -p .review
rm -f .review/round-*

ask="Review the changes in this folder against the git branch $base, including uncommitted ones.
Report only bugs that give a wrong result, each with an input that shows it."

for round in $(seq 1 "$rounds"); do
  review=".review/round-$round.json"
  codex exec --sandbox read-only --ephemeral \
    --output-schema review.schema.json -o "$review" \
    "$ask
Use the verdict approve when there is nothing to report." \
    < /dev/null > ".review/round-$round.log" 2>&1

  verdict="$(jq -er .verdict "$review")"
  echo "Round $round: $verdict, $(jq '.findings | length' "$review") finding(s)"
  [ "$verdict" = approve ] && exit 0
  [ "$round" = "$rounds" ] && break

  claude -p "Another agent reviewed this branch. Its findings are on stdin as JSON.
Check each one against the code. Fix the real ones and add a test for each.
Skip the wrong ones and say why. Do not commit." \
    --permission-mode acceptEdits --allowedTools "Bash(npm test)" \
    < "$review" | tee ".review/round-$round-fix.md"

  npm test > ".review/round-$round-tests.log" 2>&1 || { echo "Tests fail after round $round"; exit 1; }

  ask="You reviewed this branch against $base and reported these findings:
$(jq -c .findings "$review")
Check that the code in this folder now fixes each one, for the input you gave.
Report only findings that are still open, or a finding the fix made worse. Leave anything new out."
done

echo "Still open after $rounds rounds. Read $review"
exit 2
