#!/bin/sh
# a11-agents-md：不加载这个细胞的 AGENTS.md（73 行房子规矩）。
# 预测：约定类任务掉，工程类任务不变——测的是「约定在提示词里承不承重」。
set -eu

WORK=$1

[ -f "$WORK/AGENTS.md" ] || { echo "a11: 没有 AGENTS.md" >&2; exit 1; }
mv "$WORK/AGENTS.md" "$WORK/AGENTS.md.off"
exit 0
