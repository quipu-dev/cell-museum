#!/bin/sh
# 容器里的 pnpm 垫片。
#
# 背景：副本的 node_modules 是从模板链进来的，`.modules.yaml` 里记着宿主机的
# pnpm store 路径；容器里没有那个路径，pnpm 就在每个 `pnpm <script>` 前判定
# 「依赖不完整」，自动重装，联网失败后把 node_modules 清空。这一次 agent 花了
# 几十步去修环境，而那些步数会全部计入「这个任务花了多少」。
#
# 所以：**任何 script 命令都直接执行脚本本身**，不经过 pnpm 的依赖校验。
# 装包类命令一律拒绝（依赖是预置的、只读的）；其余命令强制 --offline，
# 让失败立刻发生而不是挂着联网。
set -eu

case "${1:-}" in
  "")
    exec pnpm.real --offline
    ;;
  install|i|add|a|remove|rm|uninstall|update|up|upgrade|prune|link|unlink|import)
    echo "pnpm $1 is disabled in this sandbox: dependencies are preinstalled and read-only." >&2
    exit 1
    ;;
  run|run-script)
    shift
    ;;
esac

name=${1:-}
[ -n "$name" ] || exec pnpm.real --offline

# 脚本名去掉标志位后再查（`pnpm test -- --foo`）。
case "$name" in
  -*) exec pnpm.real --offline "$@" ;;
esac
shift

script=$(node -e '
try {
  const pkg = require("/cell/package.json");
  process.stdout.write(pkg.scripts?.[process.argv[1]] ?? "");
} catch {}
' "$name")

if [ -z "$script" ]; then
  # 不是脚本：交给真 pnpm，但只许离线。
  exec pnpm.real --offline "$name" "$@"
fi

# 脚本里会直接调 `vitest`、`tsc`、`tsx`，所以要带上本地的 bin 目录。
export PATH="/cell/node_modules/.bin:$PATH"
exec sh -c "$script"' "$@"' sh "$@"
