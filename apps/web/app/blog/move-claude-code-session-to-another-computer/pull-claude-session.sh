#!/usr/bin/env bash
# Run on the NEW computer, inside your copy of the project:
#   pull-claude-session.sh user@old-computer /full/path/to/project/there [session-id]
set -euo pipefail

old="${1:?user@old-computer}"; old_path="${2:?full path of the project there}"; id="${3:-}"
key() { printf '%s' "$1" | sed 's/[^A-Za-z0-9]/-/g'; }
from=".claude/projects/$(key "${old_path%/}")"
to="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects/$(key "$(pwd -P)")"

# No id given: take the session used last in that project
[ -n "$id" ] || id=$(ssh "$old" "ls -t $from/*.jsonl | head -1" | sed 's|.*/||; s|\.jsonl$||')
[[ "$id" =~ ^[0-9a-f-]{36}$ ]] || { echo "No session found in $from on $old"; exit 1; }

mkdir -p "$to"
scp -qp "$old:$from/$id.jsonl" "$to/$id.new"
# Coming back to a computer with an older copy: keep that one under another name
if [ -e "$to/$id.jsonl" ]; then
  mv "$to/$id.jsonl" "$to/$id.before-$(date +%Y%m%d-%H%M%S)"
  echo "Kept the older copy in $to"
fi
mv "$to/$id.new" "$to/$id.jsonl"
if ssh "$old" "[ -d $from/$id ]"; then scp -qpr "$old:$from/$id" "$to/"; fi

echo "Files changed on the old computer and not committed:"
ssh "$old" "git -C $(printf '%q' "$old_path") status --short" || true
echo
echo "Session is here. Continue with:  claude --resume $id"
