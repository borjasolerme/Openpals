#!/bin/bash
# Claude Code hook. Tells you when a long answer is ready or Claude needs you.
min_seconds=60   # stay quiet about answers that took less than this
ntfy_topic=""    # a long random name sends it to your phone too; empty means off

input=$(cat)
field() { jq -r "$1 // empty" <<< "$input"; }
project=$(basename "${CLAUDE_PROJECT_DIR:-$PWD}")
started="${TMPDIR:-/tmp}/claude-notify-$(id -u)-$(field .session_id)"

case "$(field .hook_event_name)" in
  UserPromptSubmit)
    # When a subagent reports back, this runs again. Keep the first start time.
    if [ -f "$started.more" ]; then rm "$started.more"; else date +%s > "$started"; fi
    exit 0 ;;
  Stop)
    # A subagent is still working, so Claude will carry on by itself.
    if [ "$(field '[.background_tasks[]? | select(.type == "subagent")] | length')" -gt 0 ]; then
      touch "$started.more"
      exit 0
    fi
    seconds=$(( $(date +%s) - $(cat "$started" 2> /dev/null || date +%s) ))
    [ "$seconds" -lt "$min_seconds" ] && exit 0
    text="Finished after $((seconds / 60)) min $((seconds % 60)) s" ;;
  StopFailure)
    text="Stopped with an error: $(field .error)" ;;
  *)
    text=$(field .message) ;;
esac

[ -n "$ntfy_topic" ] && curl -s -m 5 -H "Title: $project" -d "$text" "https://ntfy.sh/$ntfy_topic" > /dev/null

if [ -n "$SSH_CONNECTION" ]; then
  jq -nc '{terminalSequence: "\u0007"}'   # rings the bell of the terminal you connected from
elif command -v osascript > /dev/null; then
  osascript -e 'on run a' -e 'display notification (item 1 of a) with title (item 2 of a) sound name "Glass"' -e 'end run' "$text" "$project"
elif command -v notify-send > /dev/null; then
  notify-send "$project" "$text"
fi
exit 0
