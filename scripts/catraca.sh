#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib/resolve-env.sh

if [ -z "$(docker compose ps --status running -q app)" ]; then
    echo "[catraca] ERROR: app container is not running; start it with ./scripts/up.sh" >&2
    exit 1
fi

exec docker compose exec -T app node dist/src/cli/catraca.js "$@" < /dev/null
