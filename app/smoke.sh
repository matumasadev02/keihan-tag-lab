#!/usr/bin/env bash
# Only operate on a disposable project, never the developer's database.
set -euo pipefail
cd "$(dirname "$0")"
project=keihan-test-$(openssl rand -hex 10)
export LAB_ADMIN_PASSWORD=$(openssl rand -hex 32)
export LAB_API_PASSWORD=$(openssl rand -hex 32)
export LAB_PORT=0
compose() {
  docker compose --env-file /dev/null -p "$project" -f compose.yaml "$@"
}
backups=$(mktemp -d)
cleanup() {
  rm -rf -- "$backups"
  compose down --volumes --rmi local
}
trap cleanup EXIT

compose up -d --build --wait --wait-timeout 120 || { compose logs api; exit 1; }
check() {
  local code port
  port=$(compose port api 3100)
  [[ $port == 127.0.0.1:* ]]
  for attempt in {1..15}; do
    code=$(curl --noproxy '*' --max-time 4 -s -o /dev/null -w '%{http_code}' "http://$port/health/$1") || code=000
    if [[ $code == "$2" ]]; then
      echo "$1 $code"
      return
    fi
    sleep 1
  done
  echo "Expected $1 $2, received $code" >&2
  return 1
}
sql() {
  compose exec -T db psql -X -v ON_ERROR_STOP=1 -U postgres -d lab -Atc "$1"
}

check live 200
check ready 200
compose run --rm --no-deps migrate
[[ $(sql "SELECT version FROM lab.schema_version") == 6 ]]
[[ $(sql "SELECT has_table_privilege('lab_api','lab.schema_version','UPDATE')") == f ]]
sql "UPDATE lab.schema_version SET version = 7"
check ready 503
status=0
output=$(compose run --rm --no-deps migrate 2>&1) || status=$?
if [[ $status != 3 || $output != *"ERROR:  Unexpected schema version"* ]]; then
  echo "Expected psql to reject schema version 7, got exit status $status" >&2
  exit 1
fi
echo "Unexpected schema version rejected"
[[ $(sql "SELECT version FROM lab.schema_version") == 7 ]]
sql "UPDATE lab.schema_version SET version = 6"
check ready 200
compose stop db
check live 200
check ready 503
compose start db
check ready 200

# A paired clock has ten complete steps plus one private check-in. Confirm
# the extra receipt survives a complete backup without opening its session.
SERIES_FIXTURE=$(compose exec -T api node --input-type=module - before series < test/clock.integration.mjs)
export SERIES_FIXTURE
summary=$(bash ops/recovery.sh save "$backups" "$(compose ps -q db)" "$(compose ps -q api)" keihan-stage-trial)
grep -Fxq '{"rooms":1,"simulations":1,"stopped":0}' <<< "$summary"
grep -Fxq 'Restored commands: 21' <<< "$summary"
echo "Isolated recovery including an unpaired check-in OK"
compose exec -T -e SERIES_FIXTURE api node --input-type=module - after series < test/clock.integration.mjs
unset SERIES_FIXTURE
# Reset the per-process admission budget before the lobby fixtures.
compose restart api
check ready 200

# Transfer only ephemeral test credentials, without printing them in the job log.
EXPIRED_FIXTURE=$(compose exec -T api node --input-type=module - < test/lobby.integration.mjs)
export EXPIRED_FIXTURE
echo "Lobby join race, role separation, readiness, withdrawal and revocation OK"
sql "UPDATE lab.lobby SET expires_at = now() - interval '1 minute'"
compose exec -T -e EXPIRED_FIXTURE api node --input-type=module - expired < test/lobby.integration.mjs
unset EXPIRED_FIXTURE
compose exec -T api node --input-type=module - < test/streams.integration.mjs

# Interrupt just the disposable API, after a private command and a safety stop.
SIMULATION_FIXTURE=$(compose exec -T api node --input-type=module - before < test/simulation.integration.mjs)
export SIMULATION_FIXTURE
compose kill -s SIGKILL api
compose exec -T db createdb -U postgres lab_restore
compose exec -T db pg_dump -U postgres -Fc lab | \
  compose exec -T db pg_restore --exit-on-error -U postgres -d lab_restore
compose start api
check ready 200
compose exec -T -e SIMULATION_FIXTURE api node --input-type=module - after < test/simulation.integration.mjs
# Remove the last completed step in this isolated database, leaving the revision intact.
sql "UPDATE lab.lobby SET simulation = simulation #- '{moves,11}' #- '{moves,10}'
     WHERE jsonb_array_length(simulation->'moves') = 12"
compose exec -T -e SIMULATION_FIXTURE api node --input-type=module - truncated < test/simulation.integration.mjs
unset SIMULATION_FIXTURE
compose exec -T -e PGDATABASE=lab_restore api node --input-type=module - restore < test/simulation.integration.mjs

# Both changes preserve the public clock and pass structural replay alone.
for damage in "simulation #- '{moves,0}'" "jsonb_set(simulation,'{moves,0,to}','\"S3\"')"; do
  SIMULATION_FIXTURE=$(compose exec -T api node --input-type=module - pending < test/simulation.integration.mjs)
  export SIMULATION_FIXTURE
  [[ $(sql "UPDATE lab.lobby SET simulation = $damage
       WHERE NOT safety_stopped AND jsonb_array_length(simulation->'moves') = 1") == "UPDATE 1" ]]
  compose run --rm --no-deps migrate
  compose exec -T -e SIMULATION_FIXTURE api node --input-type=module - damaged < test/simulation.integration.mjs
  unset SIMULATION_FIXTURE
done
echo "Missing and replaced private commands blocked, safety stop available"

# Separate 59-station rehearsal. The restore DB is never served over HTTP.
compose restart api
check ready 200
RAIL_FIXTURE=$(compose exec -T api node --input-type=module - before < test/rail.integration.mjs)
export RAIL_FIXTURE
CLOCK_FIXTURE=$(compose exec -T api node --input-type=module - before < test/clock.integration.mjs)
export CLOCK_FIXTURE
SERIES_FIXTURE=$(compose exec -T api node --input-type=module - before series < test/clock.integration.mjs)
export SERIES_FIXTURE
series_check() {
  compose exec -T -e SERIES_FIXTURE -e PGDATABASE="${2:-lab}" api node --input-type=module - "$1" series < test/clock.integration.mjs
}
clock_check() {
  compose exec -T -e CLOCK_FIXTURE -e PGDATABASE="${2:-lab}" api node --input-type=module - "$1" < test/clock.integration.mjs
}
rail_check() {
  compose exec -T -e RAIL_FIXTURE -e PGDATABASE="${2:-lab}" api node --input-type=module - "$1" < test/rail.integration.mjs
}
compose kill -s SIGKILL api
compose exec -T db createdb -U postgres rail_restore
compose exec -T db pg_dump -U postgres -Fc lab | \
  compose exec -T db pg_restore --exit-on-error -U postgres -d rail_restore
compose start api
check ready 200
rail_check restore rail_restore
rail_check after
clock_check restore rail_restore
clock_check after
unset CLOCK_FIXTURE
series_check restore rail_restore
series_check after
unset SERIES_FIXTURE
[[ $(sql "UPDATE lab.rail_action SET seq=100 WHERE seq=9") == "UPDATE 1" ]]
compose run --rm --no-deps migrate
rail_check damage
unset RAIL_FIXTURE
[[ $(sql "SELECT count(*) FROM lab.rail_action") == 0 ]]
