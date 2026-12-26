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
check_digest() {
  local actual
  actual=$(sha256sum < "$1/lab.dump")
  [[ ${actual%% *} == "$(cat "$1/sha256")" ]] || fail "Backup checksum mismatch"
}
restore_test() {
  local dir=$1
  check_digest "$dir"
  local image
  image=$(docker inspect -f '{{.Image}}' "$(compose ps -q db)")
  # No network, no exposed port, no shared volume or operator password.
  local password
  password=$(openssl rand -hex 32)
  scratch=$(POSTGRES_PASSWORD="$password" docker run --detach --rm --network none --env POSTGRES_PASSWORD \
    --tmpfs /var/lib/postgresql/data:rw,size=512m "$image")
  trap 'docker stop --time 5 "$scratch" >/dev/null' EXIT
  sql() { docker exec -i "$scratch" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
  for _ in {1..45}; do
    if docker exec "$scratch" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
    sleep 1
  done
  sql -c 'CREATE ROLE lab_api NOLOGIN'
  docker exec -i "$scratch" pg_restore --exit-on-error -U postgres -d postgres < "$dir/lab.dump" 2>/dev/null ||
    fail "Could not restore archive"
  [[ $(sql -c 'SELECT version FROM lab.schema_version WHERE id=1') == 6 ]] || fail "Unexpected DB version"
  sql -c "SELECT row_to_json(r) FROM (
    SELECT simulation, lab.rail_log(id) AS rail_log, state_revision::text, safety_stopped, host_ready, guest_ready, guest_key,
      ((simulation IS NULL AND simulation_checksum IS NULL) OR
       (simulation IS NOT NULL AND simulation_checksum IS NOT NULL AND simulation_checksum =
        lab.journal_checksum(id,plan,host_runs,host_key,guest_key,simulation))) IS TRUE AS journal_ok
    FROM lab.lobby) r" | compose exec -T api node dist/verify-restore.js
  echo "Isolated restore OK"
}
case ${1:-} in
  up)
    compose up -d --build --wait --wait-timeout 120
    health
    ;;
  down) compose down ;;
  health) health ;;
  backup)
    root_dir "${2:-}"
    dir=$(mktemp -d "$root/$project.XXXXXXXXXX")
    compose exec -T db pg_dump -U postgres -Fc lab > "$dir/lab.dump"
    sha256sum < "$dir/lab.dump" | cut -d' ' -f1 > "$dir/sha256"
    restore_test "$dir"
    started=$(stat -c %Y "$dir/lab.dump")
    printf '%s\n' "$started" > "$dir/verified"
    echo "Verified backup $dir"
    ;;
  verify)
    root_dir "${2:-}"
    restore_test "$root"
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
    check_digest "$dir"
    started=$(cat "$latest")
    [[ $started =~ ^[1-9][0-9]{8,10}$ ]] || fail "Invalid backup time"
    age=$(( $(date +%s) - started ))
    (( age >= 0 && age <= 86400 )) || fail "Backup older than 24 hours or clock error"
    echo "Verified backup age in seconds: $age"
    ;;
  *) echo "usage: bash ops/stage.sh up|health|down|backup DIR|verify SNAPSHOT|check DIR" >&2; exit 2 ;;
esac
