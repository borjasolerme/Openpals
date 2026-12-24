#!/bin/bash
# Start Claude Code only when a GitHub repository publishes a new release.
set -euo pipefail

REPO="anthropics/claude-code"
DIR="$HOME/claude-watch"

# cron starts with an almost empty environment.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
export USER="${USER:-$(id -un)}"

mkdir -p "$DIR"
cd "$DIR"

# 1. The cheap check. A failed request ends the script with an error.
curl -fsS --max-time 20 \
  "https://api.github.com/repos/$REPO/releases?per_page=10" > releases.json
tag=$(jq -er '.[0].tag_name' releases.json)

# 2. First run: remember where we are and stop.
if [ ! -f last-tag ]; then
  echo "$tag" > last-tag
  echo "$(date '+%F %T') first run, saved $tag"
  exit 0
fi

# 3. Nothing new: stop before Claude starts.
last=$(cat last-tag)
if [ "$tag" = "$last" ]; then
  echo "$(date '+%F %T') no change, still $tag"
  exit 0
fi

# 4. Something new: collect every release since the last one we handled.
echo "$(date '+%F %T') $last -> $tag, starting Claude"
jq -r --arg last "$last" \
  '.[0:(map(.tag_name) | index($last))][] | "# " + .tag_name, .body' \
  releases.json > new-notes.md

claude -p "These are the new release notes of $REPO.
I run Claude Code from scheduled scripts with claude -p.
List only the changes that could affect that, one line each.
If none do, say so in one sentence." \
  --tools "" --strict-mcp-config --no-session-persistence \
  < new-notes.md > "$tag.md"

# 5. Save the new tag only after Claude finished.
echo "$tag" > last-tag
