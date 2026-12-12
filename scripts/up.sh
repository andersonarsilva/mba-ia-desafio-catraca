#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib/resolve-env.sh

HEALTH_TIMEOUT_SECONDS=180

log() { echo "[up] $*"; }

fail() {
    echo "[up] ERROR: $*" >&2
    docker compose logs --tail 50 app >&2 || true
    exit 1
}

command -v docker > /dev/null || fail "docker not found on PATH"

log "project=${COMPOSE_PROJECT_NAME} app_port=${APP_PORT}"
docker compose up -d --build --wait --wait-timeout 600 db app || fail "docker compose up failed"

deadline=$((SECONDS + HEALTH_TIMEOUT_SECONDS))
until [ "$(curl -s -o /dev/null -w '%{http_code}' "${API}/api/health" || true)" = "200" ]; do
    [ "$SECONDS" -lt "$deadline" ] || fail "${API}/api/health did not return 200 within ${HEALTH_TIMEOUT_SECONDS}s"
    sleep 2
done

log "ready"
echo "WEB=${WEB}"
echo "API=${API}"
