#!/bin/sh
set -eu

log() {
    printf '{"level":"%s","component":"entrypoint","msg":"%s"}\n' "$1" "$2"
}

run_step() {
    step="$1"
    shift
    log info "${step}: starting"
    if ! "$@"; then
        log error "${step}: failed"
        exit 1
    fi
    log info "${step}: done"
}

run_step migrate node_modules/.bin/prisma migrate deploy --schema prisma/schema.prisma
run_step seed node dist/prisma/seed.js

log info "server: starting"
exec node server.js
