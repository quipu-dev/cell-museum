#!/bin/sh
# 跑一批：一个变体 × 若干任务 × 若干重复，并行 JOBS 路。
#
#   JOBS=6 bin/suite.sh baseline 10 t1-1 t2-1
#
# 每个 run 一个容器、一个副本、一份 result.json。失败不中断这一批：
# 一次 run 挂掉本身也是数据（看 result.json 的 exitCode 与 cell.err）。
set -eu

LAB=$(cd "$(dirname "$0")/.." && pwd)
VARIANT=${1:?变体}
REPS=${2:?重复次数}
shift 2
JOBS=${JOBS:-6}
# 从第几号重复开始：补样本时不覆盖已有结果。
FROM=${REP_FROM:-1}

test "$#" -gt 0 || { echo "至少给一个任务" >&2; exit 1; }

LOGS="$LAB/.build/logs"
mkdir -p "$LOGS"

for task in "$@"; do
  for n in $(seq "$FROM" "$((FROM + REPS - 1))"); do
    printf '%s %s %s\n' "$VARIANT" "$task" "$n"
  done
done | xargs -P "$JOBS" -n 3 sh -c "$LAB/bin/run.sh \"\$0\" \"\$1\" \"\$2\" > \"$LOGS/\$0-\$1-\$2.log\" 2>&1 || echo \"失败：\$0 \$1 \$2\""

node "$LAB/bin/summary.mjs"
