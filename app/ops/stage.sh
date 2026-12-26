#!/usr/bin/env bash
# Private rehearsal only. Never connect a restored database to the live app.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
project=${LAB_STAGE_PROJECT:-keihan-stage}
[[ $project =~ ^keihan-stage(-[a-z0-9]+)?$ ]] || exit 2
compose() { docker compose -p "$project" -f compose.yaml -f ops/stage.yaml "$@"; }
fail() { echo "$1" >&2; exit 1; }
root_dir() {
  [[ ${1:-} == /* && -d $1 && -O $1 && ! -L $1 && $(stat -c %a "$1") == 700 ]] ||
    fail "Use an absolute path to an owner-only backup directory (0700)"
  root=$(realpath "$1")
  [[ $root != "$PWD" && $root != "$PWD/"* ]] || fail "Keep backups outside app/"
}
health() {
  [[ $(compose port proxy 8443) == 127.0.0.1:8443 ]] || fail "Unexpected proxy binding"
  local ca code
  ca=$(compose exec -T proxy cat /data/caddy/pki/authorities/local/root.crt)
  for endpoint in live ready; do
    code=$(curl -q --noproxy '*' --silent --show-error --fail --max-time 5 --retry 3 --retry-connrefused \
      --cacert <(printf '%s\n' "$ca") --resolve localhost:8443:127.0.0.1 \
      -o /dev/null -w '%{http_code}' "https://localhost:8443/health/$endpoint")
    [[ $code == 200 ]] || fail "Unexpected health response"
  done
  echo "HTTPS live and ready OK"
}
case ${1:-} in
  up)
    compose up -d --build --wait --wait-timeout 120
    health
    ;;
  down) compose down ;;
  health) health ;;
  backup)
    bash ops/recovery.sh save "${2:-}" "$(compose ps -q db)" "$(compose ps -q api)" "$project"
    ;;
  verify)
    bash ops/recovery.sh verify "${2:-}" "$(docker inspect -f '{{.Image}}' "$(compose ps -q db)")" \
      "$(docker inspect -f '{{.Image}}' "$(compose ps -q api)")"
    ;;
  check)
    health
    root_dir "${2:-}"
    latest=
    for marker in "$root/$project."*/verified; do
      [[ -f $marker ]] || continue
      if [[ -z $latest || $marker -nt $latest ]]; then latest=$marker; fi
    done
    [[ -n $latest ]] || fail "No verified backup"
    dir=${latest%/*}
    bash ops/recovery.sh check "$dir"
    [[ ! -L $latest && -O $latest && $(stat -c %a "$latest") == 600 ]] || fail "Unsafe backup marker"
    started=$(cat "$latest")
    [[ $started =~ ^[1-9][0-9]{8,10}$ ]] || fail "Invalid backup time"
    age=$(( $(date +%s) - started ))
    (( age >= 0 && age <= 86400 )) || fail "Backup older than 24 hours or clock error"
    echo "Verified backup age in seconds: $age"
    ;;
  *) echo "usage: bash ops/stage.sh up|health|down|backup DIR|verify SNAPSHOT|check DIR" >&2; exit 2 ;;
esac
