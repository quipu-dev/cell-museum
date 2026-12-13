#!/bin/sh
# 把 cell 的 git 视图与依赖装进镜像模板，然后构建镜像。
# 依赖只装一次；每个 run 的副本靠 cp -al 硬链接共享，不复制字节。
set -eu

LAB=$(cd "$(dirname "$0")/.." && pwd)
SRC=${1:-<cell-dir>}
TMP="$LAB/.build/template"
FRESH=${FRESH:-0}

test -f "$SRC/agent.json" || { echo "不是 cell 根目录：$SRC" >&2; exit 1; }

# 模板 182 MB，源码没变就复用；FRESH=1 强制重建。
if [ "$FRESH" = "1" ] || [ ! -d "$TMP/node_modules" ]; then
  rm -rf "$TMP"
  mkdir -p "$TMP"

  # git 会带走的文件：已跟踪 + 未跟踪未忽略。data/、.softlet/、config.json 不在其中。
  # docs/research 是实验设计本身：任务文本与判据在里面，被测者不能读到。
  # 它不是被测软件的一部分，副本里也不需要它。
  git -C "$SRC" ls-files -z --cached --others --exclude-standard \
    | grep -zv '^docs/research/' \
    | tar -C "$SRC" --null -T - -cf - \
    | tar -xf - -C "$TMP"

  # 依赖与产物：模板里各一份。工作区的 node_modules 带 workspace 软链，cp -a 保留它们。
  cp -a "$SRC/node_modules" "$TMP/node_modules"
  for pkg in "$SRC"/packages/*/; do
    name=$(basename "$pkg")
    [ -d "$pkg/node_modules" ] && cp -a "$pkg/node_modules" "$TMP/packages/$name/node_modules"
  done
  [ -d "$SRC/dist" ] && cp -a "$SRC/dist" "$TMP/dist"
else
  echo "模板已存在，复用（FRESH=1 可重建）"
fi

echo "模板：$TMP（$(du -sh "$TMP" | cut -f1)）"

# apt 走国内源直连；真需要加速器时 BUILD_PROXY=http://127.0.0.1:7890 显式指定。
PROXY_ARGS=""
if [ -n "${BUILD_PROXY:-}" ]; then
  PROXY_ARGS="--build-arg HTTP_PROXY=$BUILD_PROXY --build-arg HTTPS_PROXY=$BUILD_PROXY --build-arg NO_PROXY=deb.debian.org"
fi

podman build --network=host $PROXY_ARGS -t bearing-cell:1 "$LAB"
