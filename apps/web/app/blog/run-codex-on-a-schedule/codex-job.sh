#!/usr/bin/env bash
# One Codex run with nobody watching: codex-job.sh <project folder> <prompt file>
set -uo pipefail
export PATH="/folder/of/codex:/folder/of/npm:/usr/local/bin:/usr/bin:/bin"

project="$1"
prompt="$2"
job="$(basename "$prompt" .md)"
out="$HOME/codex-reports"
report="$out/$job-$(date +%F).md"
log="$out/$job-$(date +%F).log"
new="$out/$job.new"
lock="${TMPDIR:-/tmp}/codex-$job.lock"
mkdir -p "$out"

fail() { echo "FAILED at $(date +%H:%M): $1. See $log" | tee "$report"; exit 1; }
limit() { if command -v timeout >/dev/null; then timeout 15m "$@"; else "$@"; fi; }

# Skip this start if the last one is still working
if ! mkdir "$lock" 2>/dev/null && kill -0 "$(cat "$lock/pid")" 2>/dev/null; then
  echo "Still running, skipped"
  exit 0
fi
echo $$ > "$lock/pid"
trap 'rm -rf "$lock" "$new"' EXIT

cd "$project" || fail "no folder $project"
limit codex exec --sandbox read-only --ephemeral \
  -c allow_login_shell=false -o "$new" \
  "$(cat "$prompt")" < /dev/null > "$log" 2>&1
code=$?

[ "$code" = 124 ] && fail "stopped after 15 minutes"
[ "$code" = 0 ] || fail "codex ended with code $code"
[ -s "$new" ] || fail "codex wrote no answer"
mv "$new" "$report"

# Codex ends with code 0 here, so tell the scheduler that a step is missing
head -n 1 "$report" | grep -q INCOMPLETE && exit 2
exit 0
