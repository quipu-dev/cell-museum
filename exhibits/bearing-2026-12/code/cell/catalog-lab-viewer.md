---
description: 正文的第二个面：只读地看 <lab-dir> 里的实验——盘面、单场对话与时间线、变体矩阵
---

# 实验监测站

入口：`packages/cell-host/ui/Lab.tsx`（页面）、`ui/lab.css`；宿主侧 `src/lab.ts`（纯读）+ `GET /api/lab/overview|run|chat|matrix`。正文顶部的「文档 / 监测」用 hash 切换：`#doc=…` 与 `#lab`、`#lab/<variant>/<task>/<rep>`。

- **只读，且刻意没有写接口**。能停容器的面板迟早会被当成调度器；停止归 runner 的时间盒，页面不提供。
- **数据在 cell 之外**：`BEARING_LAB`（缺省 `<lab-dir>`）。不是这个根的路径一律 404，不做任意目录浏览器。lab 不存在时页面说一句，不留白。
- **白名单是形状，不是路径**：`runs/<variant>/<task>/<rep>/` 下只认 `run.json`、`result.json`、`feed.log`、`cell.err`、`task.txt`，外加 `work/data/sessions/<id>/session.jsonl` 与 work 的 `git diff`。名字过 `/^[A-Za-z0-9][A-Za-z0-9._-]*$/`，`..` 在这一步就被挡掉。
- **三个视图**：盘面（运行列表，running 置顶且带跳动点）、单场（任务原文、health 时间线、对话、diff、宿主日志）、矩阵（变体 × 任务的通过率格子）。轮询：overview 5 秒，单场 running 时 2 秒，页面隐藏时停。
- **会话复用 `historyItems`**：和浮层里那份对话是同一个投影，所以同一份记录在两边长得一样。工具行折叠，回复走 `@softlet/shell` 的 `Markdown`。
- **两处倒逼出来的数据面**（在 `<lab-dir>`，不在这个仓库里）：
  - `bin/gateway.mjs` 把每个请求写进 `.build/gateway.jsonl`，run 从 `Authorization` 里的假 key `lab-bear-<variant>-<task>-<rep>` 解析——安全上的废票顺手就是观测上的 run id，429 因此能归因到具体哪一次 run；
  - `bin/run.sh` 开始就写 `runs/<...>/run.json`（`status: "running"`），结束改写 `done`。没有它，页面分不开「在跑」和「还没开始」。
- 上限：单文件 2 MB、消息最多 400 条（取尾部）、矩阵一次算完。读不到就一行说明，不静默。

验证：`pnpm test -- lab`（列表、详情、矩阵、路径拒绝、429 归因）；手看：跑一次 `bin/run.sh`，页面上能看到它从「跑」变成「红/过」，点进去有对话与 health 时间线。
