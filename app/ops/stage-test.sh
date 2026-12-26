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
saved=${snapshot[0]}
db_image=$(docker inspect -f '{{.Image}}' "$(compose ps -q db)")
api_image=$(docker inspect -f '{{.Image}}' "$(compose ps -q api)")
cp -a "$saved" "$dir/copy"
grep -Eq '^1[|]1[|]1[|]1[|][0-9a-f]{64}$' "$dir/copy/inventory"
# A fresh timestamp with the fingerprint of another archive is not proof.
marker() {
  local hash
  hash=$(printf '%s %s\n' "$1" "$2" | sha256sum | cut -d' ' -f1)
  printf '%s %s\n' "$1" "$hash" > "$saved/verified"
}
marker "$(date +%s)" "v2 $(printf '%064d %064d' 1 2)"
expect_failure "Backup marker mismatch" check "$dir"
marker "$(date -d '25 hours ago' +%s)" "$(cat "$saved/sha256")"
expect_failure "Backup older than 24 hours" check "$dir"
printf 'changed' >> "$saved/lab.dump"
expect_failure "Backup checksum mismatch" verify "$saved"
echo "TLS, isolated restore, missing/stale backup and checksum checks OK"

# Newer, structurally valid archives with the old inventory and fresh file
# checksums must still fail, including when all four counts are unchanged.
variant() {
  local target=$dir/$1
  cp -a "$dir/copy" "$target"
  compose exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres -d lab -c "$2"
  compose exec -T db pg_dump -U postgres -Fc lab > "$target/lab.dump"
  printf 'v2 %s %s\n' "$(sha256sum < "$target/lab.dump" | cut -d' ' -f1)" \
    "$(sha256sum < "$target/inventory" | cut -d' ' -f1)" > "$target/sha256"
}
variant different "UPDATE lab.lobby SET host_revision=host_revision+1"
variant more "INSERT INTO lab.lobby (id, invitation, expires_at, host_key, host_runs, plan)
  VALUES (gen_random_uuid(), 'SAMPLE01', now()+interval '1 hour', 'fixture', true, gen_random_uuid())"

# Check the version guard even on the explicit legacy path.
mkdir "$dir/old"
compose exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres -d lab -c 'UPDATE lab.schema_version SET version=5'
compose exec -T db pg_dump -U postgres -Fc lab > "$dir/old/lab.dump"
sha256sum < "$dir/old/lab.dump" | cut -d' ' -f1 > "$dir/old/sha256"

# Remove this disposable project, including its source DB. Keep local images.
compose down --volumes
[[ -z $(compose ps -aq) ]]
recover() {
  env -u LAB_ADMIN_PASSWORD -u LAB_API_PASSWORD -u LAB_STAGE_PROJECT \
    bash ops/recovery.sh "$1" "$dir/$2" "$db_image" "$api_image"
}
reject() {
  local output
  if output=$(recover "${3:-verify}" "$1" 2>&1); then exit 1; fi
  [[ $output == *"$2"* ]]
}
start=$(date +%s)
summary=$(recover verify copy)
grep -Fxq '{"rooms":1,"simulations":1,"stopped":1}' <<< "$summary"
grep -Fxq 'Restored commands: 1' <<< "$summary"
echo "Independent recovery after teardown OK in $(( $(date +%s) - start )) seconds"
reject different "Restore inventory mismatch"
reject more "Restore inventory mismatch"
mv "$dir/copy/inventory" "$dir/held"
reject copy "Missing or unsafe backup file"
ln -s "$dir/held" "$dir/copy/inventory"
reject copy "Missing or unsafe backup file"
unlink "$dir/copy/inventory"
sha256sum < "$dir/copy/lab.dump" | cut -d' ' -f1 > "$dir/copy/sha256"
reject copy "Missing or unsafe backup file"
reject old "Unexpected DB version" legacy
summary=$(recover legacy copy)
grep -Fxq 'Restored commands: 1' <<< "$summary"
echo "Inventory differences, missing file, symlink and legacy checks OK"
