#!/usr/bin/env bash
# Right pane of a team's tmux window: follows the Docker Compose logs of the team's worktree.
set -uo pipefail
worktree="${1:?missing worktree path}"
cd "$worktree" || exit 1
while true; do
    docker compose logs -f --tail=50 2>/dev/null || true
    sleep 3
done
