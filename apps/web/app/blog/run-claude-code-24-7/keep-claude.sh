#!/bin/bash
# Starts Claude Code in tmux when it isn't running. Cron or launchd calls this every minute.
project="$HOME/code/shop"
name="claude"
starts="$HOME/.keep-claude"
prompt="Claude Code was restarted. Check git status, then carry on where you stopped. If everything is done, just say so."
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

mkdir -p "$starts"
[ -e "$starts/pause" ] && exit 0
tmux has-session -t "=$name" 2>/dev/null && exit 0

# Give up after 5 starts in an hour, so a broken setup doesn't use up your plan.
[ "$(find "$starts" -name 'start-*' -mmin -60 | wc -l)" -ge 5 ] && exit 1

cd "$project" || exit 1
touch "$starts/start-$(date +%F-%H%M%S)"
tmux new-session -d -s "$name" "claude --permission-mode auto --continue '$prompt'"
