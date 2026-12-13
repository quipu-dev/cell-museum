#!/bin/sh
# 一个 run：准备副本 → 起容器 → 收日志 → 判据。
#
#   bin/run.sh <variant> <task> <rep>
#
# 副本里源码是真复制、node_modules 是硬链接：写入会新建 inode，不会穿透到模板。
set -eu

V=$1
T=$2
N=$3
LAB=$(cd "$(dirname "$0")/.." && pwd)
TEMPLATE="$LAB/.build/template"
RUN="$LAB/runs/$V/$T/$N"
WORK="$RUN/work"
PORT=4319
NAME="bear-$V-$T-$N"

test -d "$TEMPLATE" || { echo "先跑 bin/build-image.sh" >&2; exit 1; }
test -f "$LAB/config.json" || { echo "先 cp config.json.example config.json" >&2; exit 1; }

MODEL=$(node -p "require('$LAB/config.json').model")
PROVIDER=$(node -p "require('$LAB/config.json').provider ?? 'ablation'")

rm -rf "$RUN"
mkdir -p "$WORK/.home"

# 1. 副本：源码真复制，依赖硬链接（省 178 MB × 150 次）。
#    tar 排除了内容但会留下空目录，cp -al 到已存在的目录会把源码复制进去，
#    所以先删掉再链。
tar -C "$TEMPLATE" -cf - --exclude=node_modules . | tar -C "$WORK" -xf -
# 依赖用硬链接进副本（不占空间）。只读挂载试过，不行：构建过程要在 node_modules
# 里建符号链接，只读会直接让 cell 起不来。
rm -rf "$WORK/node_modules"
cp -al "$TEMPLATE/node_modules" "$WORK/node_modules"
for pkg in "$TEMPLATE"/packages/*/; do
  name=$(basename "$pkg")
  if [ -d "$pkg/node_modules" ]; then
    rm -rf "$WORK/packages/$name/node_modules"
    cp -al "$pkg/node_modules" "$WORK/packages/$name/node_modules"
  fi
done

# 1b. pnpm 10+ 的 verify-deps-before-run 默认是 install：每次 `pnpm test` 前它检查
#     node_modules 与 lockfile，发现 .modules.yaml 里的 store 路径在容器里不存在，
#     就自己重装——那是「卡在 pnpm 上」的真正原因。关掉它，副本里的依赖是可信的。
cat > "$WORK/.npmrc" <<'RCN'
verify-deps-before-run=false
RCN

# 2. 变体：在副本上改约束，改完再提交基线——这样 diff 只反映 agent 的改动
if [ -f "$LAB/variants/$V/apply.sh" ]; then
  sh "$LAB/variants/$V/apply.sh" "$WORK"
fi

# 3. 基线提交：判据靠 git diff，不靠猜
cat > "$WORK/.gitignore" <<'EOF'
node_modules/
dist/
data/
.softlet/
.home/
.bearings/
config.json
EOF
git -C "$WORK" init -q
git -C "$WORK" add -A
git -C "$WORK" -c user.email=lab@local -c user.name=lab commit -qm baseline

# 3. 模型 pin 指向网关：容器里没有真 key，绕不过去
cat > "$WORK/config.json" <<EOF
{"port": $PORT, "model": {"provider": "$PROVIDER", "baseURL": "http://host.containers.internal:8899/v1", "model": "$MODEL", "apiKeyEnv": "BEARING_KEY"}}
EOF

# 4. 只把 prompt 交给容器；判据留在宿主
node -e 'const t=require(process.argv[1]); require("fs").writeFileSync(process.argv[2], t.prompt ?? "")' \
  "$LAB/tasks/$T.json" "$RUN/task.txt"

# 2b. 泄漏闸：任务文本出现在副本里，这一跑就没有意义
NEEDLE=$(head -c 40 "$RUN/task.txt")
if [ -n "$NEEDLE" ] && grep -rqF -- "$NEEDLE" "$WORK" 2>/dev/null; then
  echo "泄漏：副本里出现了任务文本，先修模板" >&2
  exit 1
fi


# 4b. 让 pnpm 的一致性校验通过：依赖是在宿主机上装的，.modules.yaml 里记着
#     宿主的 store 路径。容器里那个路径不存在，pnpm 就判定要重装，装不回来就清空
#     node_modules——agent 于是把步数全花在修环境上。补一个空 store 就够了。
STORE_DIR=$(node -e '
const fs = require("fs");
const path = process.argv[1];
try {
  const yaml = fs.readFileSync(path, "utf8");
  const hit = yaml.match(/"storeDir": *"([^"]+)"/);
  if (hit) process.stdout.write(hit[1]);
} catch {}
' "$WORK/node_modules/.modules.yaml" 2>/dev/null || true)
STORE_MOUNT=""
if [ -n "$STORE_DIR" ]; then
  STORE_MOUNT="--tmpfs $STORE_DIR:size=8m"
fi

# 5. 记账：开始就写 run.json，监测站据此区分「在跑」与「还没开始」
node -e '
const [file, variant, task, rep, name] = process.argv.slice(1);
require("fs").writeFileSync(file, JSON.stringify({
  variant, task, rep: Number(rep), container: name, status: "running", startedAt: Date.now()
}, null, 2) + "\n");
' "$RUN/run.json" "$V" "$T" "$N" "$NAME"

# 6. 跑。墙钟硬上限，到点整个容器组消失。
START=$(date +%s%3N)
set +e
timeout -k 10 1500 podman run --rm --name "$NAME" \
  --network=slirp4netns:allow_host_loopback=true \
  --add-host=host.containers.internal:10.0.2.2 \
  --add-host=registry.npmjs.org:127.0.0.1 \
  --add-host=registry.npmjs.org:127.0.0.1 \
  --pids-limit=256 --memory=2g --memory-swap=2g --cpus=2 \
  --cap-drop=ALL --security-opt=no-new-privileges \
  --tmpfs /tmp:size=512m \
  $STORE_MOUNT \
  -e HOME=/cell/.home \
  -e BEARING_PORT=$PORT \
  -e BEARING_TASK=/lab/task.txt \
  -e BEARING_KEY="lab-$NAME" \
  -v "$WORK:/cell:Z" \
  -v "$RUN/task.txt:/lab/task.txt:ro,Z" \
  -v "$LAB/bin/feed.mjs:/lab/feed.mjs:ro,Z" \
  bearing-cell:1 \
  node /lab/feed.mjs > "$RUN/feed.log" 2> "$RUN/cell.err"
CODE=$?
set -e
podman rm -f "$NAME" >/dev/null 2>&1 || true
END=$(date +%s%3N)

# 7. 判据在容器外跑，agent 既看不到也改不了
node "$LAB/bin/judge.mjs" "$RUN" "$T" "$V" "$N" "$CODE" $((END - START)) | tee "$RUN/result.json"

# 8. 收尾记账
node -e '
const [file, status] = process.argv.slice(1);
const fs = require("fs");
const before = JSON.parse(fs.readFileSync(file, "utf8"));
fs.writeFileSync(file, JSON.stringify({ ...before, status, endedAt: Date.now() }, null, 2) + "\n");
' "$RUN/run.json" "done"
