#!/usr/bin/env bash
# Always use a disposable loopback-only project, with no operator-supplied target.
set -euo pipefail
cd "$(dirname "$0")/.."
rooms=${1:-1}
mode=${2:-short}
[[ $rooms =~ ^(1|10|30)$ && $mode =~ ^(short|full|clock|series)$ ]] || {
  echo 'usage: bash ops/load.sh [1|10|30] [short|full|clock|series]' >&2
  exit 2
}
project=keihan-load-$(openssl rand -hex 10)
export LAB_ADMIN_PASSWORD=$(openssl rand -hex 32)
export LAB_API_PASSWORD=$(openssl rand -hex 32)
export LAB_PORT=0
compose() { docker compose --env-file /dev/null -p "$project" -f compose.yaml "$@"; }
trap 'compose down --volumes --rmi local' EXIT
compose up -d --build --wait --wait-timeout 120
compose exec -T -e LAB_DISPOSABLE="$project" api node --input-type=module - "$rooms" "$mode" < ops/load.mjs
