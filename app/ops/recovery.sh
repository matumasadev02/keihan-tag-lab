#!/usr/bin/env bash
# Trusted test archives only. Restore never uses Compose, starts the API,
# or takes an image name, credentials or a host path from the saved files.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
fail() { echo "$1" >&2; exit 1; }
digest() { sha256sum < "$1" | cut -d' ' -f1; }
file() {
  [[ -f $1 && ! -L $1 && -O $1 && $(stat -c %a "$1") == 600 ]] || fail "Missing or unsafe backup file"
}
mode=${1:-}
dir=${2:-}
[[ $dir == /* && -d $dir && -O $dir && ! -L $dir && $(stat -c %a "$dir") == 700 ]] ||
  fail "Use an absolute path to an owner-only backup directory (0700)"
dir=$(realpath "$dir")
[[ $dir != "$PWD" && $dir != "$PWD/"* ]] || fail "Keep backups outside app/"
inventory='^[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+\|[0-9a-f]{64}$'

save() {
  local source=$1 snapshot line reader writer pid
  # Keep one repeatable-read view alive for pg_dump and the independent
  # inventory, including receipts that have not advanced the shared clock.
  coproc EXPORTER { docker exec -i "$source" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d lab; }
  reader=${EXPORTER[0]}
  writer=${EXPORTER[1]}
  pid=$EXPORTER_PID
  printf '%s\n' 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;' \
    "SET LOCAL idle_in_transaction_session_timeout = '5min';" \
    'SELECT pg_export_snapshot();' >&"$writer"
  cat ops/inventory.sql >&"$writer"
  read -r -t 60 snapshot <&"$reader" && [[ $snapshot =~ ^[0-9A-Fa-f-]+$ ]] || fail "Snapshot export failed"
  read -r -t 60 line <&"$reader" && [[ $line =~ $inventory ]] || fail "Inventory export failed"
  docker exec "$source" pg_dump -U postgres -Fc --snapshot="$snapshot" lab > "$dir/lab.dump"
  printf 'ROLLBACK;\n\\q\n' >&"$writer"
  wait "$pid"
  printf '%s\n' "$line" > "$dir/inventory"
  printf 'v2 %s %s\n' "$(digest "$dir/lab.dump")" "$(digest "$dir/inventory")" > "$dir/sha256"
}

case "$mode" in
  save)
    [[ $# == 5 && $3 =~ ^[a-f0-9]{64}$ && $4 =~ ^[a-f0-9]{64}$ && $5 =~ ^keihan-stage(-[a-z0-9]+)?$ ]] ||
      fail "Expected two running container IDs and a stage project"
    db_image=$(docker inspect -f '{{.Image}}' "$3")
    api_image=$(docker inspect -f '{{.Image}}' "$4")
    dir=$(mktemp -d "$dir/$5.XXXXXXXXXX")
    started=$(date +%s)
    save "$3"
    ;;
  verify|legacy)
    [[ $# == 4 ]] || fail "Expected snapshot directory and two trusted image IDs"
    db_image=$3
    api_image=$4
    ;;
  check) ;;
  *) fail "usage: bash ops/recovery.sh verify SNAPSHOT DB_IMAGE_ID API_IMAGE_ID" ;;
esac

file "$dir/lab.dump"
file "$dir/sha256"
unset expected
record=$(cat "$dir/sha256")
dump=$(digest "$dir/lab.dump")
if [[ $record == "$dump" && ! -e $dir/inventory && $mode == legacy ]]; then
  echo "Legacy archive: no source inventory" >&2
else
  file "$dir/inventory"
  [[ $record == "v2 $dump $(digest "$dir/inventory")" ]] || fail "Backup checksum mismatch"
  expected=$(cat "$dir/inventory")
  [[ $expected =~ $inventory ]] || fail "Invalid inventory"
fi
# Bind the time to both saved files. This detects accidental mixing, not
# replacement of an entire archive or an operator rewriting all the checks.
marker_hash() { printf '%s %s\n' "$1" "$record" | sha256sum | cut -d' ' -f1; }
if [[ $mode == check ]]; then
  file "$dir/verified"
  marker=$(cat "$dir/verified")
  started=${marker%% *}
  [[ $started =~ ^[1-9][0-9]{8,10}$ ]] || fail "Invalid backup time"
  [[ $marker == "$started $(marker_hash "$started")" ]] || fail "Backup marker mismatch"
  age=$(( $(date +%s) - started ))
  (( age >= 0 && age <= 86400 )) || fail "Backup older than 24 hours or clock error"
  echo "Verified backup age in seconds: $age"
  exit 0
fi
[[ $db_image =~ ^sha256:[0-9a-f]{64}$ && $api_image =~ ^sha256:[0-9a-f]{64}$ ]] ||
  fail "Use full local image IDs"
# No shared volumes or external network. Never pass a live password to either container.
password=$(openssl rand -hex 32)
scratch=$(POSTGRES_PASSWORD="$password" docker run --pull never --detach --rm --network none \
  --log-driver none --env POSTGRES_PASSWORD --tmpfs /var/lib/postgresql/data:rw,size=512m "$db_image")
trap 'docker stop --time 5 "$scratch" >/dev/null' EXIT
sql() { docker exec -i "$scratch" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
for _ in {1..45}; do
  if docker exec "$scratch" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$scratch" pg_isready -h 127.0.0.1 -U postgres >/dev/null || fail "Restore DB unavailable"
sql -c 'CREATE ROLE lab_api NOLOGIN'
docker exec -i "$scratch" pg_restore --exit-on-error -U postgres -d postgres < "$dir/lab.dump" 2>/dev/null ||
  fail "Could not restore archive"
[[ $(sql -c 'SELECT version FROM lab.schema_version WHERE id=1') == 6 ]] || fail "Unexpected DB version"
actual=$(sql -1 -f - < ops/inventory.sql)
[[ $actual =~ $inventory && $actual == "${expected:-$actual}" ]] || fail "Restore inventory mismatch"
IFS='|' read -r rooms games stopped commands _ <<< "$actual"
# Verify in a fresh, read-only application container, even when the source
# project still exists. Only pass a presence flag for the guest credential.
summary=$(sql -c "SELECT row_to_json(r) FROM (
  SELECT simulation, lab.rail_log(id) AS rail_log, state_revision::text, safety_stopped, host_ready, guest_ready,
    CASE WHEN guest_key IS NOT NULL THEN 'paired' END AS guest_key,
    ((simulation IS NULL AND simulation_checksum IS NULL) OR
     (simulation IS NOT NULL AND simulation_checksum IS NOT NULL AND simulation_checksum =
      lab.journal_checksum(id,plan,host_runs,host_key,guest_key,simulation))) IS TRUE AS journal_ok
  FROM lab.lobby) r" | docker run --pull never --rm -i --network none --read-only --log-driver none \
    --cap-drop ALL --security-opt no-new-privileges "$api_image" node dist/verify-restore.js)
[[ $summary == "{\"rooms\":$rooms,\"simulations\":$games,\"stopped\":$stopped}" ]] || fail "Replay count mismatch"
echo "$summary"
echo "Restored commands: $commands"
echo "Isolated restore OK"
docker stop --time 5 "$scratch" >/dev/null
trap - EXIT
if [[ $mode == save ]]; then
  printf '%s %s\n' "$started" "$(marker_hash "$started")" > "$dir/verified"
  echo "Verified backup $dir"
fi
