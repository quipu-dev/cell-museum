#!/bin/sh
# 网关常驻。真 key 只从这个环境变量进来，不落盘、不进容器。
#
#   BEARING_REAL_KEY=<key> bin/gateway.sh
set -eu

LAB=$(cd "$(dirname "$0")/.." && pwd)
test -f "$LAB/config.json" || { echo "先 cp config.json.example config.json" >&2; exit 1; }
test -n "${BEARING_REAL_KEY:-}" || { echo "需要 BEARING_REAL_KEY" >&2; exit 1; }

BEARING_UPSTREAM=$(node -p "require('$LAB/config.json').upstream")
BEARING_KEY=$BEARING_REAL_KEY
BEARING_LEDGER=$LAB/.build/gateway.jsonl
export BEARING_UPSTREAM BEARING_KEY BEARING_LEDGER

exec node "$LAB/bin/gateway.mjs"
