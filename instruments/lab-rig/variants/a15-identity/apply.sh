#!/bin/sh
# a15-identity：去掉系统提示词里那 5 行「名字 / 根目录 / 入口 / 记忆 / 界面」。
# 预测：无效应——它只是自我介绍，不是约束。
set -eu

WORK=$1

python3 - "$WORK/packages/cell-host/src/prompt.ts" <<'PY'
import re
import sys

path = sys.argv[1]
source = open(path, encoding="utf-8").read()
patched, count = re.subn(
    r'  sections\.cell = \[[\s\S]*?\]\.join\("\\n"\);',
    '  sections.cell = "";',
    source,
    count=1,
)
if count == 0:
    raise SystemExit("a15: sections.cell 没匹配")
open(path, "w", encoding="utf-8").write(patched)
PY
