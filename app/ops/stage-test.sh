#!/usr/bin/env bash
# Test only the temporary private overlay and throw away its own volumes.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
export LAB_STAGE_PROJECT=keihan-stage-$(openssl rand -hex 10)
export LAB_ADMIN_PASSWORD=$(openssl rand -hex 32)
export LAB_API_PASSWORD=$(openssl rand -hex 32)
dir=$(mktemp -d)
compose() { docker compose -p "$LAB_STAGE_PROJECT" -f compose.yaml -f ops/stage.yaml "$@"; }
cleanup() {
  compose down --volumes --rmi local
  rm -rf -- "$dir"
}
trap cleanup EXIT
bash ops/stage.sh up
for service in db api; do
  [[ $(docker inspect -f '{{len .HostConfig.PortBindings}}' "$(compose ps -q "$service")") == 0 ]]
done
compose exec -T proxy cat /data/caddy/pki/authorities/local/root.crt > "$dir/root.crt"
NODE_EXTRA_CA_CERTS="$dir/root.crt" node --dns-result-order=ipv4first ops/tls.integration.mjs
expect_failure() {
  local expected=$1 output
  shift
  if output=$(bash ops/stage.sh "$@" 2>&1); then exit 1; fi
  [[ $output == *"$expected"* ]]
}
expect_failure "No verified backup" check "$dir"
summary=$(bash ops/stage.sh backup "$dir")
grep -Fxq '{"rooms":1,"simulations":1,"stopped":1}' <<< "$summary"
echo "Restored exactly one stopped simulation"
bash ops/stage.sh check "$dir"
snapshot=("$dir/$LAB_STAGE_PROJECT."*)
date -d '25 hours ago' +%s > "${snapshot[0]}/verified"
expect_failure "Backup older than 24 hours" check "$dir"
printf 'changed' >> "${snapshot[0]}/lab.dump"
expect_failure "Backup checksum mismatch" verify "${snapshot[0]}"
echo "TLS, isolated restore, missing/stale backup and checksum checks OK"
