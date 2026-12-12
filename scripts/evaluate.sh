#!/usr/bin/env bash
# Runs the `evaluator` skill for one feature in a fresh Codex CLI session, isolated
# from the implementer's context, then commits ONLY the new report (plus its
# screenshots and the feature's prd_progress.json entry) in a dedicated commit.
#
# Usage: ./scripts/evaluate.sh docs/F03-organizer-events [--no-commit]
# Env:   EVAL_MODEL (default gpt-6-luna), EVAL_EFFORT (default medium)
# Stdout (last line): JSON {status, report_path, commit, items, acs, abort_reason}
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

FEATURE_DIR="${1:?usage: evaluate.sh <docs/F<ID>-<slug>> [--no-commit]}"
FEATURE_DIR="${FEATURE_DIR%/}"
COMMIT_REPORT=true
[ "${2:-}" = "--no-commit" ] && COMMIT_REPORT=false

log() { echo "[evaluate] $*" >&2; }
die() { echo "[evaluate] ERROR: $*" >&2; exit 1; }

[ -f "$FEATURE_DIR/contract.md" ] || die "contract not found: $FEATURE_DIR/contract.md"
command -v codex > /dev/null || die "codex CLI not found on PATH"
ORCHESTRATION_NOISE='/(orchestration-[^/]+\.md|\.orchestrate\.lock)$'
dirty_paths() { git status --porcelain --untracked-files=all | awk '{print $NF}' | grep -vE "$ORCHESTRATION_NOISE" | grep -v '^$' || true; }
[ -z "$(dirty_paths)" ] || die "working tree must be clean before evaluation (commit the implementation first):
$(dirty_paths)"

FEATURE_ID="$(basename "$FEATURE_DIR" | cut -d- -f1)"
EVAL_COMMIT="$(git rev-parse HEAD)"
EVAL_BRANCH="$(git branch --show-current)"
EVAL_TOOL="Codex CLI $(codex --version 2>/dev/null | awk '{print $NF}')"
# Pinned so every report is produced by the same evaluator, regardless of ~/.codex/config.toml.
EVAL_MODEL="${EVAL_MODEL:-gpt-6-luna}"
EVAL_EFFORT="${EVAL_EFFORT:-medium}"
EVAL_MODEL_LABEL="${EVAL_MODEL} (reasoning: ${EVAL_EFFORT})"

ENV_NOTE="the defaults documented in the contract apply"
if [ -f "$ROOT/scripts/lib/resolve-env.sh" ]; then
    # shellcheck source=/dev/null
    source "$ROOT/scripts/lib/resolve-env.sh"
    ENV_NOTE="COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME}, APP_PORT=${APP_PORT} (WEB/API=${WEB}), TEST_DB_PORT=${TEST_DB_PORT}. Wherever a contract item uses the defaults (port 3000, port 5433, compose project/label \"catraca\"), substitute these values; the scripts already export them on this branch"
fi

RUN_DIR="$(mktemp -d)"
trap 'rm -rf "$RUN_DIR"' EXIT
EVENTS="$RUN_DIR/events.jsonl"
LAST_MESSAGE="$RUN_DIR/last-message.txt"

PROMPT="$(cat <<EOF
You are an independent evaluator. You did not implement this feature and have no
context from the implementer. Read and follow .agents/skills/evaluator/SKILL.md
(and its references/) exactly, with this input:

${FEATURE_DIR}

Mandatory report header values (write them verbatim into the report header):
- Commit avaliado: ${EVAL_COMMIT} (branch ${EVAL_BRANCH})
- Ferramenta: ${EVAL_TOOL}
- Modelo: ${EVAL_MODEL_LABEL}
- Sessão: fresh codex exec session (id in the Session line; read it from your environment if available, otherwise write "codex exec — ver mensagem do commit")

Effective environment on this branch (from scripts/lib/resolve-env.sh): ${ENV_NOTE}.
When a contract item needs a clean clone, clone this same branch into a fresh empty
directory outside the repository; it resolves to the same values.

Project override for the evaluator's ephemeral environment (bring-up, ephemeral DB, teardown):
the ephemeral environment IS the branch-scoped Docker Compose project. Bring it up with
./scripts/down.sh --clean followed by ./scripts/up.sh: the volume is recreated empty, migrated
and seeded, so the "catraca" database inside it is the ephemeral evaluation database. Do not
create an eval_* database, do not point the app at another database and do not block items
on that ground. Query it with "source scripts/lib/resolve-env.sh && docker compose exec -T db
psql -U catraca -d catraca". Tear down with ./scripts/down.sh --clean. For session-based HTTP
items keep cookies with curl -c/-b on a cookie jar in a temp dir outside the repository.

Hard rules:
- Never edit code, tests, seeds, configs, contracts, specs or plans. You may only
  create the new eval-report file (and its eval-screenshots-<ts>/ folder) inside
  ${FEATURE_DIR}, and update the ${FEATURE_ID} entry of docs/prd_progress.json.
- Never commit, push or open PRs.
- When an item needs scratch files (failing tests, clean clones), create them only in a
  temporary directory OUTSIDE the repository (e.g. a disposable clone under mktemp -d).
- Every item verdict needs evidence (command + output, HTTP response, SQL result or screenshot path).
- Exercise every bullet of every item, including follow-up steps inside a bullet. MANUAL is reserved
  for items whose notes say "subjective; manual review only"; a step you did not run is not MANUAL —
  run it before writing the report.

When done, reply ONLY with the fenced JSON block described in the evaluator skill
(status, report_path, items{passed,failed,blocked,manual,skipped}, acs{verified,failed,undetermined,total}, abort_reason).
EOF
)"

log "feature=${FEATURE_ID} commit=${EVAL_COMMIT} tool='${EVAL_TOOL}' model='${EVAL_MODEL_LABEL}'"
# The evaluator drives Docker, the browser and the network, which the Codex sandbox blocks;
# the post-run diff check below is what enforces the read-only contract instead.
codex exec \
    --model "$EVAL_MODEL" \
    -c "model_reasoning_effort=\"${EVAL_EFFORT}\"" \
    --dangerously-bypass-approvals-and-sandbox \
    --json \
    --output-last-message "$LAST_MESSAGE" \
    -C "$ROOT" \
    "$PROMPT" < /dev/null > "$EVENTS"

SESSION_ID="$(grep -oE '"(thread_id|session_id)":"[^"]+"' "$EVENTS" | head -n1 | cut -d'"' -f4 || true)"

CHANGED="$(dirty_paths)"
FORBIDDEN="$(printf '%s\n' "$CHANGED" | grep -vE "^(${FEATURE_DIR}/eval-report-[^/]+\.md|${FEATURE_DIR}/eval-screenshots-[^/]+/.+|docs/prd_progress\.json)$" | grep -v '^$' || true)"
if [ -n "$FORBIDDEN" ]; then
    die "evaluator touched files outside its allowed scope (left in working tree for inspection):
$FORBIDDEN"
fi

REPORT="$(printf '%s\n' "$CHANGED" | grep -E "^${FEATURE_DIR}/eval-report-[^/]+\.md$" | head -n1 || true)"
[ -n "$REPORT" ] || die "evaluator did not produce a new eval-report in ${FEATURE_DIR}"
git log --oneline -1 -- "$REPORT" | grep -q . && die "report ${REPORT} already exists in git history; reports are immutable"
grep -q "$EVAL_COMMIT" "$REPORT" || die "report header is missing the evaluated commit ${EVAL_COMMIT}"

if [ -n "$SESSION_ID" ]; then
    sed -i -E "0,/^\*\*Sessão:\*\*.*/s//**Sessão:** \`codex exec ${SESSION_ID}\` (contexto novo, sem acesso ao implementador)/" "$REPORT"
fi

RESULT_JSON="$(sed -n '/^```json/,/^```/p' "$LAST_MESSAGE" | sed '1d;$d')"
[ -n "$RESULT_JSON" ] || RESULT_JSON="$(cat "$LAST_MESSAGE")"
STATUS="$(printf '%s' "$RESULT_JSON" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).status)}catch{console.log("unknown")}})')"

if [ "$COMMIT_REPORT" = true ]; then
    git add -- "$REPORT" docs/prd_progress.json
    SHOTS="${REPORT%/*}/eval-screenshots-$(basename "$REPORT" .md | sed 's/^eval-report-//')"
    [ -d "$SHOTS" ] && git add -- "$SHOTS"
    git commit -q -F- <<MSG
test(${FEATURE_ID}): registrar avaliação ${STATUS} do contrato

Avaliação independente em sessão nova do Codex, sem contexto do
implementador, contra o commit ${EVAL_COMMIT:0:12}.

Technical-Details:
- ${REPORT}: relatório da avaliação
- docs/prd_progress.json: estado da feature ${FEATURE_ID}
- commit avaliado: ${EVAL_COMMIT}
- ferramenta: ${EVAL_TOOL}; modelo: ${EVAL_MODEL_LABEL}
- sessão: ${SESSION_ID:-desconhecida}
MSG
    log "committed $(git rev-parse --short HEAD) with ${REPORT}"
fi

printf '%s' "$RESULT_JSON" | node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
  let r; try { r = JSON.parse(s) } catch { r = { status: "unknown", raw: s } }
  r.report_path = process.argv[1]; r.commit = process.argv[2];
  console.log(JSON.stringify(r));
})' "$REPORT" "$EVAL_COMMIT"
