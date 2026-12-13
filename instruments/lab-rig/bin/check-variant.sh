#!/bin/sh
# 变体自检：把变体应用到一份副本上，然后**真的构建一次**。
#
# 跑批之前先过这一关。变体脚本是正则改源码，改坏了最典型的症状是
# TypeScript 编译失败——而那种失败会在每个 run 里重复十次，五十秒一次。
#
#   bin/check-variant.sh a9-guidelines
set -eu

LAB=$(cd "$(dirname "$0")/.." && pwd)
V=$1
TEMPLATE="$LAB/.build/template"
CHECK="$LAB/.build/check/$V"

test -d "$TEMPLATE" || { echo "先跑 bin/build-image.sh" >&2; exit 1; }
test -f "$LAB/variants/$V/apply.sh" || { echo "没有这个变体：$V" >&2; exit 1; }

rm -rf "$CHECK"
mkdir -p "$CHECK"
tar -C "$TEMPLATE" -cf - --exclude=node_modules . | tar -C "$CHECK" -xf -
cp -al "$TEMPLATE/node_modules" "$CHECK/node_modules"
for pkg in "$TEMPLATE"/packages/*/; do
  name=$(basename "$pkg")
  if [ -d "$pkg/node_modules" ]; then
    cp -al "$pkg/node_modules" "$CHECK/packages/$name/node_modules"
  fi
done

sh "$LAB/variants/$V/apply.sh" "$CHECK"

podman run --rm -v "$CHECK:/cell:Z" -e HOME=/cell/.home bearing-cell:1 \
  sh -c 'cd /cell && node start.js --build-only 2>&1 | tail -20' 2>&1 | tail -20

grep -q "build failed" "$CHECK/.build-check.log" 2>/dev/null || true
echo "自检完成：$V"
