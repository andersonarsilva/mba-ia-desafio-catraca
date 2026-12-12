#!/usr/bin/env bash
# Sourced by the harness scripts. Feature branches (feat/F<NN>-*) get their own compose
# project and ports so parallel worktrees can run side by side; values already exported win.

catraca_branch="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"

if [[ "$catraca_branch" =~ ^feat/F([0-9]+)- ]]; then
    catraca_feature_number=$((10#${BASH_REMATCH[1]}))
    catraca_default_project="$(printf 'catraca-f%02d' "$catraca_feature_number")"
    catraca_default_app_port=$((3000 + 10 * catraca_feature_number))
    catraca_default_test_db_port=$((5433 + 10 * catraca_feature_number))
else
    catraca_default_project="catraca"
    catraca_default_app_port=3000
    catraca_default_test_db_port=5433
fi

export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-$catraca_default_project}"
export APP_PORT="${APP_PORT:-$catraca_default_app_port}"
export TEST_DB_PORT="${TEST_DB_PORT:-$catraca_default_test_db_port}"
export WEB="http://localhost:${APP_PORT}"
export API="$WEB"

unset catraca_branch catraca_feature_number catraca_default_project catraca_default_app_port catraca_default_test_db_port
