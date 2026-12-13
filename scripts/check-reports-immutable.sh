#!/usr/bin/env bash
# A report that was never changed after being committed shows up in exactly one commit.
set -euo pipefail
cd "$(dirname "$0")/.."

violations=0
checked=0
while IFS= read -r report; do
    checked=$((checked + 1))
    commits="$(git log --format=%h -- "$report" | wc -l | tr -d ' ')"
    if [ "$commits" -ne 1 ]; then
        echo "[reports] FAIL: $report appears in $commits commits ($(git log --format=%h -- "$report" | tr '\n' ' '))" >&2
        violations=$((violations + 1))
    fi
done < <(git ls-files 'docs/F*/eval-report-*.md')

dirty="$(git status --porcelain -- 'docs/F*/eval-report-*.md' | grep -v '^??' || true)"
if [ -n "$dirty" ]; then
    echo "[reports] FAIL: committed reports modified in the working tree:" >&2
    echo "$dirty" >&2
    violations=$((violations + 1))
fi

[ "$violations" -eq 0 ] || exit 1
echo "[reports] OK — ${checked} committed eval-report(s), each in a single commit"
