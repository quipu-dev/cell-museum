#!/bin/sh
# a2-universal：去掉全部 6 条 UNIVERSAL_RULES（只改这个副本，不动 cell）。
set -eu

WORK=$1

python3 - "$WORK/packages/cell-host/src/prompt.ts" <<'PY'
import re
import sys

path = sys.argv[1]
source = open(path, encoding="utf-8").read()
patched = re.sub(
    r"const UNIVERSAL_RULES = \[[\s\S]*?\n\];",
    "const UNIVERSAL_RULES: readonly string[] = [];",
    source,
    count=1,
)
if patched == source:
    raise SystemExit("a2-universal: UNIVERSAL_RULES 没被替换")
open(path, "w", encoding="utf-8").write(patched)
PY

grep -q 'UNIVERSAL_RULES: readonly string\[\] = \[\]' "$WORK/packages/cell-host/src/prompt.ts"
