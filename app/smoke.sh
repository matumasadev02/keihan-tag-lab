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
cleanup() {
  compose down --volumes --rmi local
}
trap cleanup EXIT

compose up -d --build --wait --wait-timeout 120
port=$(compose port api 3100)
[[ $port == 127.0.0.1:* ]]
check() {
  local code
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
[[ $(sql "SELECT version FROM lab.schema_version") == 3 ]]
[[ $(sql "SELECT has_table_privilege('lab_api','lab.schema_version','UPDATE')") == f ]]
sql "UPDATE lab.schema_version SET version = 4"
check ready 503
status=0
output=$(compose run --rm --no-deps migrate 2>&1) || status=$?
if [[ $status != 3 || $output != *"ERROR:  Unexpected schema version"* ]]; then
  echo "Expected psql to reject schema version 4, got exit status $status" >&2
  exit 1
fi
echo "Unexpected schema version rejected"
[[ $(sql "SELECT version FROM lab.schema_version") == 4 ]]
sql "UPDATE lab.schema_version SET version = 3"
check ready 200
compose stop db
check live 200
check ready 503
compose start db
check ready 200

# Transfer only ephemeral test credentials, without printing them in the job log.
EXPIRED_FIXTURE=$(compose exec -T api node --input-type=module - < test/lobby.integration.mjs)
export EXPIRED_FIXTURE
echo "Lobby join race, role separation, readiness, withdrawal and revocation OK"
sql "UPDATE lab.lobby SET expires_at = now() - interval '1 minute'"
compose exec -T -e EXPIRED_FIXTURE api node --input-type=module - expired < test/lobby.integration.mjs
unset EXPIRED_FIXTURE
compose exec -T api node --input-type=module - < test/streams.integration.mjs
