#!/bin/sh
# b3-apply-drop：模型看不见 apply 工具（registry 里还在，只是不发给它）。
# 预测：t2-1 几乎全灭——这是「改完要重建」这条最强的承重候选。
set -eu

WORK=$1

python3 - "$WORK/packages/cell-host/src/tools.ts" <<'PY'
import sys

path = sys.argv[1]
source = open(path, encoding="utf-8").read()

# 1) 模型可见的工具列表去掉 apply（runner 的 allowedTools 就是它）。
with_apply = '["read", "write", "edit", "shell", "job", "apply", "restart"]'
without = '["read", "write", "edit", "shell", "job", "restart"]'
if with_apply not in source:
    raise SystemExit("b3: CELL_TOOL_NAMES 没匹配")
source = source.replace(with_apply, without, 1)

# 2) TOOL_PROMPTS 是 Record<CellToolName, …>，少一个名字就得多删一条。
lines = source.split("\n")
start = next((i for i, line in enumerate(lines) if line.strip() == "apply: {"), None)
if start is None:
    raise SystemExit("b3: TOOL_PROMPTS.apply 没找到")
end = next(i for i in range(start, len(lines)) if lines[i].strip() == "},")
del lines[start : end + 1]

open(path, "w", encoding="utf-8").write("\n".join(lines))
PY

grep -q 'CELL_TOOL_NAMES = \[.*"apply"' "$WORK/packages/cell-host/src/tools.ts" && { echo "b3: apply 还在工具列表里" >&2; exit 1; }
exit 0
