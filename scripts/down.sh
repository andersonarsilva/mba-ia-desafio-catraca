#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib/resolve-env.sh

down_args=(--remove-orphans)
if [ "${1:-}" = "--clean" ]; then
    down_args+=(--volumes)
fi

docker compose --profile test down "${down_args[@]}"
echo "[down] project=${COMPOSE_PROJECT_NAME} stopped"
