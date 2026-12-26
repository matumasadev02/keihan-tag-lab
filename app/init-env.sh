#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
set -C
admin=$(openssl rand -hex 32)
api=$(openssl rand -hex 32)
printf 'LAB_ADMIN_PASSWORD=%s\nLAB_API_PASSWORD=%s\n' "$admin" "$api" > .env
