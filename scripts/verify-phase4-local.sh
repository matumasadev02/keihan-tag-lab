#!/usr/bin/env bash
# Linux / WSL2; Bash >= 4.4 and GNU coreutils.
set -euo pipefail
if (( BASH_VERSINFO[0] < 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] < 4) )); then
  echo 'Bash 4.4 or later is required (Linux / WSL2).' >&2
  exit 2
fi
if (( $# > 1 )); then
  echo 'Usage: bash scripts/verify-phase4-local.sh [base-ref]' >&2
  exit 2
fi
cd "$(git rev-parse --show-toplevel)"
base="${1:-origin/main}"
log="$(mktemp "${TMPDIR:-/tmp}/keihan-phase4-XXXXXX.log")"
# Run the checks in a subshell piped to tee, so completion of the log
# is guaranteed before returning and a failed check cannot be masked.
run() { printf '\n+ '; printf '%q ' "$@"; printf '\n'; "$@"; }
checks() (
  set -euo pipefail
  trap 'status=$?; printf "\nExit status: %s\nLog: %s\n" "$status" "$log"' EXIT
  printf 'Log: %s\n' "$log"
  run git rev-parse HEAD
  run git status --porcelain
  run node --version
  run git rev-parse --verify "${base}^{commit}"
  run node scripts/validate-graph.mjs
  run node --test tests/*.test.mjs
  run node --check scripts/check-japanese-terms.mjs
  run node scripts/check-japanese-terms.mjs --base "$base"
  # Capture the producer's exit status rather than hiding it in process substitution.
  list="$(mktemp "${TMPDIR:-/tmp}/keihan-phase4-files-XXXXXX")"
  trap 'status=$?; rm -f -- "$list"; printf "\nExit status: %s\nLog: %s\n" "$status" "$log"' EXIT
  find experiments/phase4-baseline engine/phase4-baseline -type f \( -name '*.test.mjs' -o -name 'replay.mjs' \) -print0 | sort -z > "$list"
  mapfile -d '' -t files < "$list"
  (( ${#files[@]} > 0 ))
  for file in "${files[@]}"; do
    run node --check "$file"
    run node "$file"
  done
  printf '\nExecuted %s Phase 4 files successfully\n' "${#files[@]}"
  run git rev-parse HEAD
  run git status --porcelain
)
checks 2>&1 | tee "$log"
