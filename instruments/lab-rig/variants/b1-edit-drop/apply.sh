#!/bin/sh
# b1-edit-drop：只留 write，没有局部替换。测「编辑粒度」值不值一个工具。
set -eu

WORK=$1

python3 - "$WORK/packages/cell-host/src/tools.ts" <<'PY'
import sys

path = sys.argv[1]
source = open(path, encoding="utf-8").read()

with_edit = '["read", "write", "edit", "shell", "job", "apply", "restart"]'
without = '["read", "write", "shell", "job", "apply", "restart"]'
if with_edit not in source:
    raise SystemExit("b1: CELL_TOOL_NAMES 没匹配（可能 b3 先跑过？这里是独立变体，不该出现）")
source = source.replace(with_edit, without, 1)

lines = source.split("\n")
start = next((i for i, line in enumerate(lines) if line.strip() == "edit: {"), None)
if start is None:
    raise SystemExit("b1: TOOL_PROMPTS.edit 没找到")
end = next(i for i in range(start, len(lines)) if lines[i].strip() == "},")
del lines[start : end + 1]

open(path, "w", encoding="utf-8").write("\n".join(lines))
PY
