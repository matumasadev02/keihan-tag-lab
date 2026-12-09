#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
log="$(mktemp "${TMPDIR:-/tmp}/keihan-phase4-XXXXXX.log")"
exec > >(tee -a "$log") 2>&1
trap 'status=$?; printf "\nExit status: %s\nLog: %s\n" "$status" "$log"' EXIT
printf 'Log: %s\n' "$log"
run() { printf '\n+ '; printf '%q ' "$@"; printf '\n'; "$@"; }
run git rev-parse HEAD
run git status --porcelain
run node --version
run node scripts/validate-graph.mjs
run node --test tests/*.test.mjs
mapfile -d '' -t files < <(find experiments/phase4-baseline engine/phase4-baseline -type f \( -name '*.test.mjs' -o -name 'replay.mjs' \) -print0 | sort -z)
(( ${#files[@]} > 0 ))
for file in "${files[@]}"; do
  run node --check "$file"
  run node "$file"
done
printf '\nExecuted %s Phase 4 files successfully\n' "${#files[@]}"
run git rev-parse HEAD
run git status --porcelain
