#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib/resolve-env.sh

final=false
[ "${1:-}" = "--final" ] && final=true

log() { echo "[gates] $*"; }

stop_test_db() {
    docker compose --profile test rm --force --stop --volumes db-test > /dev/null 2>&1 || true
    if [ -z "$(docker compose ps --all -q 2> /dev/null)" ]; then
        docker compose down --remove-orphans > /dev/null 2>&1 || true
    fi
}

if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    log "installing dependencies (npm ci)"
    npm ci
fi

log "lint"
npm run --silent lint

log "typecheck"
npm run --silent typecheck

trap stop_test_db EXIT
log "starting db-test on port ${TEST_DB_PORT}"
docker compose --profile test up -d --wait db-test
export DATABASE_URL="postgresql://catraca:catraca@localhost:${TEST_DB_PORT}/catraca_test"

log "migrating the test database"
PRISMA_HIDE_UPDATE_MESSAGE=1 npx prisma migrate deploy

jest_cmd=(npx jest --coverage --maxWorkers=1)
log "tests: ${jest_cmd[*]}"
"${jest_cmd[@]}"

stop_test_db
trap - EXIT

if [ "$final" = true ]; then
    log "artifact checks (final mode)"
    node scripts/check-traceability.mjs --strict
    node scripts/check-state.mjs --final
else
    log "artifact checks"
    node scripts/check-traceability.mjs
    node scripts/check-state.mjs
fi
./scripts/check-reports-immutable.sh

log "OK"
