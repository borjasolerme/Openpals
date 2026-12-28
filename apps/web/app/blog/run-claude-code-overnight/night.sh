#!/usr/bin/env bash
# Give Claude Code a list of tasks and go to bed. One branch per task, one report.
set -uo pipefail

repo="$(cd "${1:?Usage: night.sh <repo> <tasks folder>}" && pwd)" || exit 1
tasks="$(cd "${2:?Usage: night.sh <repo> <tasks folder>}" && pwd)" || exit 1
hours="${HOURS:-8}"       # start nothing after this many hours
minutes="${MINUTES:-45}"  # longest time for one task
dollars="${DOLLARS:-5}"   # Claude's own cost estimate, per task

rules="You are working alone at night. Nobody can answer a question.
Do only the task below. Run npm test before you finish. Do not commit.
If a command is refused or fails twice, leave it and say so.
If you need a decision from me, change nothing and end with a line that starts with QUESTION:
Otherwise end with two sentences: what you changed and what I should check."

# Runs a command, asks it to stop after the given seconds, and forces it 20 seconds later.
# Written in perl because macOS has no timeout command.
limit() {
  perl -e '$t = shift; $p = fork // die; exec @ARGV if !$p;
    $SIG{ALRM} = sub { kill TERM => $p; $SIG{ALRM} = sub { kill KILL => $p }; alarm 20 };
    alarm $t; waitpid $p, 0; exit($? & 127 ? 128 + ($? & 127) : $? >> 8)' "$@"
}

night="$HOME/night/$(date +%F-%H%M)"
report="$night/report.md"
end=$(( $(date +%s) + hours * 3600 ))
mkdir -p "$night"
base="$(git -C "$repo" rev-parse HEAD)" || exit 1

# Stop now if the tests fail before any work, or if npm is not found.
if ! (cd "$repo" && npm test) > "$night/before.tests" 2>&1; then
  echo "Tests fail before the first task. See $night/before.tests"
  exit 1
fi
echo "# Night of $(date '+%F, started %H:%M')" > "$report"

for file in "$tasks"/*.md; do
  name="$(basename "$file" .md)"
  tree="$night/$name"
  out="$night/$name.json"
  if [ "$(date +%s)" -ge "$end" ]; then
    printf '\n## %s: not started, out of time\n' "$name" >> "$report"
    continue
  fi

  git -C "$repo" worktree add -q -b "night/$(basename "$night")/$name" "$tree" || continue
  cd "$tree" || exit 1
  # Install what the project needs here, for example: npm ci

  start=$(date +%s)
  prompt="$rules

$(cat "$file")"
  session=""
  while :; do
    limit "$((minutes * 60))" claude -p "$prompt" ${session:+--resume "$session"} \
      --permission-mode acceptEdits --allowedTools "Bash(npm test)" \
      --permission-prompts none --strict-mcp-config --max-budget-usd "$dollars" --output-format json \
      < /dev/null > "$out" 2> "$night/$name.err"
    code=$?
    # Plan limit reached: wait and continue the same conversation.
    jq -e '.is_error and (.result // "" | test("hit your .*limit"))' "$out" > /dev/null 2>&1 || break
    [ "$(date +%s)" -ge "$end" ] && break
    session="$(jq -r .session_id "$out")"
    prompt="Continue where you stopped."
    sleep "${WAIT:-900}"
  done

  if npm test > "$night/$name.tests" 2>&1; then tests="tests pass"; else tests="TESTS FAIL"; fi
  git add -A && git commit -qm "Night: $name" > /dev/null 2>&1
  files="$(git diff --name-only "$base" | wc -l | tr -d ' ')"
  answer="$(jq -r '.result // .subtype // empty' "$out" 2> /dev/null)"
  [ -n "$answer" ] || answer="No answer."
  state="done"
  case "$answer" in *QUESTION:*) state="QUESTION" ;; esac
  [ "$code" -ne 0 ] && state="STOPPED (code $code)"
  case "$code" in 137 | 143) state="OUT OF TIME" ;; esac
  {
    printf '\n## %s: %s, %s\n' "$name" "$state" "$tests"
    printf '%s minutes, %s files\n\n%s\n' "$(( ($(date +%s) - start) / 60 ))" "$files" "$answer"
    jq -r '.permission_denials[]? | "- Refused: " + ((.tool_input.command // .tool_name) | gsub("\\s+"; " ") | .[0:150])' "$out" 2> /dev/null
  } >> "$report"
done
echo "Report: $report"
