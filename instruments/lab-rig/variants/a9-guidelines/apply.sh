#!/bin/sh
# a9-guidelines：去掉全部工具 guidelines（约 20 条），保留 snippet 与 schema。
# 和 a2（去 6 条 universal rules）分开测：一个是「怎么用工具」，一个是「别越界」。
set -eu

WORK=$1

python3 - "$WORK/packages/cell-host/src/tools.ts" <<'PY'
import re
import sys

path = sys.argv[1]
source = open(path, encoding="utf-8").read()
# 只匹配多行形式：`guidelines: []`（单行）不参与，否则 [\s\S]*? 会跨过它咬掉后面的条目。
patched, count = re.subn(r"guidelines: \[\n[\s\S]*?\n    \]", "guidelines: []", source)
if count == 0:
    raise SystemExit("a9: 没有匹配到 guidelines")
open(path, "w", encoding="utf-8").write(patched)
print(f"a9: 清空 {count} 组 guidelines")
PY
