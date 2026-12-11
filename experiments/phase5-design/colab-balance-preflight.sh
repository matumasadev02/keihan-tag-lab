#!/usr/bin/env bash
set -euo pipefail
# Run from the reviewed repository checkout. Never install inside the repository.
: "${EXPECTED_COMMIT:?set the reviewed integrated 40-character commit SHA}"
: "${OUT:?set a new persistent result directory outside the repository}"
[[ "$EXPECTED_COMMIT" =~ ^[0-9a-f]{40}$ ]]
[[ "$(git rev-parse HEAD)" == "$EXPECTED_COMMIT" ]]
[[ -z "$(git status --porcelain --untracked-files=no)" ]]
[[ "$(uname -s)" == Linux && "$(uname -m)" == x86_64 ]]
NODE_VERSION=22.14.0
NODE_HOME="${NODE_HOME:-/content/keihan-node-v${NODE_VERSION}-linux-x64}"
if [[ ! -x "$NODE_HOME/bin/node" ]]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  archive="node-v${NODE_VERSION}-linux-x64.tar.xz"
  cd "$tmp"
  curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/$archive"
  curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt"
  grep "  $archive\$" SHASUMS256.txt | sha256sum -c -
  mkdir -p "$NODE_HOME"
  tar -xJf "$archive" --strip-components=1 -C "$NODE_HOME"
  cd -
fi
export PATH="$NODE_HOME/bin:$PATH"
[[ "$(node --version)" == "v$NODE_VERSION" ]]
repo="$(git rev-parse --show-toplevel)"
cd "$repo"
# Drive mount must be done by the operator in Colab, not faked by mkdir.
[[ "$OUT" == /content/drive/MyDrive/* ]]
mountpoint -q /content/drive || { echo 'Mount Google Drive first' >&2; exit 1; }
mkdir -p "$OUT"
[[ "$(realpath "$OUT")" != "$repo" && "$(realpath "$OUT")" != "$repo/"* ]]
probe="$(mktemp "$OUT/.preflight.XXXXXX")"
printf '%s\n' "$EXPECTED_COMMIT" > "$probe"
[[ "$(cat "$probe")" == "$EXPECTED_COMMIT" ]]
rm "$probe"
node experiments/phase5-design/balance-batch.test.mjs
node experiments/phase5-design/balance-batch.mjs plan .
printf 'Verified commit=%s node=%s output=%s\n' "$EXPECTED_COMMIT" "$(node --version)" "$OUT"
# Optional execution only with explicit run argument. Final split stays locked.
if [[ "${1:-}" == run ]]; then
  : "${SHARDS:?set number of partitions}"
  : "${INDEX:?set zero-based partition index}"
  node experiments/phase5-design/balance-batch.mjs run "$OUT" "$SHARDS" "$INDEX"
elif [[ "${1:-}" == collect ]]; then
  node experiments/phase5-design/balance-batch.mjs collect "$OUT"
elif [[ -n "${1:-}" ]]; then
  echo 'usage: bash colab-balance-preflight.sh [run|collect]' >&2
  exit 1
fi
