# bearing-lab · frozen rig

> 这是 `exhibits/bearing-2026-12` 用过的实验台的冻结副本。路径、上游地址与
> 模型名已脱敏；`runs/`、`.build/`、镜像不在其中。代码不维护，只作参考。
> 原实验已于 2026-12-13 停止。

# bearing-lab

承重实验的试验台。**不属于任何 cell**：任务、判据、调度、记账都在这里，被测的 cell 只是一份可丢弃的副本。

```
tasks/        任务：prompt + 判据（agent 看不到）
bin/          runner、容器内的喂食器、网关、判据
runs/         每次 run 一个目录：work/ + feed.log + result.json
.build/       镜像构建的临时模板（不进版本控制）
```

## 分工

| 谁 | 在哪 | 为什么 |
|---|---|---|
| cell 副本 | 容器内 `/cell` | 可任意破坏 |
| 喂食器 `feed.mjs` | 容器内 `/lab`（只读） | 起 cell、POST 任务、采样 `/health` |
| runner `run.sh` | 宿主 | 准备副本、起容器、超时、收集 |
| 网关 `gateway.mjs` | 宿主 `127.0.0.1:8899` | 唯一持真 key 的地方，换掉容器里的废票 |
| 判据 `judge.mjs` | 宿主 | 容器退出后对 work/ 跑，agent 摸不到 |

## 四个坑（每个都能让七天白费）

1. **Node 的 `fetch` 不读 `HTTP_PROXY`。** 所以别指望环境变量代理。做法是把 cell 的 `config.json` 里 `baseURL` 直接写成网关地址——流量必须经过网关，否则没有 key。
2. **不需要网络白名单。** 模型 API 必须带 key，真 key 只在网关；容器里的 `BEARING_KEY` 是废票。agent 直连上游也只会 401。真正要挡的是「别的 cell 的端口」，所以网络只开 slirp 到宿主。
3. **不要复制 `node_modules`。** 150 个副本 × 218 MB 会把磁盘吃光。副本用 `cp -al`（硬链接），源码是真复制，依赖是硬链接——写入会新建 inode，不会穿透。
4. **判据不能进容器。** 容器里只有 `task.txt`（prompt 一行）和 `feed.mjs`。判据、变体定义、评分逻辑全在宿主。

## 装好 podman 后先验证六件事

```sh
podman info --format '{{.Host.Security.Rootless}}'          # true
podman run --rm alpine true                                  # 基本能跑
podman run --rm --network=slirp4netns:allow_host_loopback=true \
  alpine sh -c 'wget -qO- http://host.containers.internal:8899/health'  # 能回宿主
podman run --rm --pids-limit=8 --memory=256m alpine true     # cgroup 生效
podman run --rm -v /tmp:/x:Z alpine touch /x/z               # SELinux 标签（报错就去掉 :Z/:z）
podman images --format '{{.Repository}}' | grep bearing      # 镜像已构建
```

前三条任一失败就别往下走，先修 podman。

## 一条命令跑通管道

```sh
bin/build-image.sh <cell-dir>     # 构建模板与镜像（首次约 2 分钟）
bin/gateway.sh &                       # 网关常驻
bin/run.sh baseline t1-1 1             # 一个变体、一个任务、一次
cat runs/baseline/t1-1/1/result.json
```

目标：15 分钟内拿到第一份 `result.json`。拿不到就先砍功能，别管实验。
