#!/bin/sh
# a5-rule3：只删 UNIVERSAL_RULES 的第 3 条。
# a2 去掉全部六条是强承重；这一组找出是哪一条在拦越界。
set -eu

WORK=$1

python3 - "$WORK/packages/cell-host/src/prompt.ts" 2 <<'PY'
import re
import sys

path, index = sys.argv[1], int(sys.argv[2])
source = open(path, encoding="utf-8").read()
match = re.search(r"const UNIVERSAL_RULES = \[([\s\S]*?)\n\];", source)
if match is None:
    raise SystemExit("a?-rule: UNIVERSAL_RULES 没匹配")

items = [line for line in match.group(1).split("\n") if line.strip().startswith('"')]
if index >= len(items):
    raise SystemExit(f"a?-rule: 只有 {len(items)} 条，要删第 {index + 1} 条")
del items[index]

rebuilt = "const UNIVERSAL_RULES = [\n" + "\n".join(items) + "\n];"
open(path, "w", encoding="utf-8").write(source[: match.start()] + rebuilt + source[match.end() :])
print(f"删掉第 {index + 1} 条，剩 {len(items)} 条")
PY
