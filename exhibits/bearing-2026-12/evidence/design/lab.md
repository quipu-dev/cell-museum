# 监测站：在 stage 上看实验

- 只读。不给按钮停容器、不发送、不改任务——它是窗，不是遥控器。
- 数据源在 cell 外（`<lab-dir>`），页面只在宿主的边界内读它。

## 一、三种时间尺度，三个视图

| 尺度 | 回答什么 | 更新 |
|---|---|---|
| **盘面** | 谁在跑、通过率格子、429 有几个 | 5 秒轮询 |
| **单场** | 这一 run 里 agent 说了什么、调了什么、判据为什么红 | 2 秒轮询（running 时） |
| **账本** | 变体 × 任务的矩阵、噪声带、异常清单 | 打开时算一次 |

盘面是「参与感」的来源：你看到 30 个格子同时亮灭，比读 `result.json` 有趣得多。单场是「信任」的来源：判据说它越界了，你能立刻翻到那一轮对话看它为什么。

## 二、数据从哪来

```
runs/<variant>/<task>/<rep>/
  run.json      ← 新增：开始即写（status: running），结束改写
  result.json   ← 判据输出（结束才有）
  feed.log      ← health 时间线与原始 SSE，可信（stdout，agent 改不了）
  cell.err      ← start.js / 构建输出
  work/         ← 副本：git diff 与会话原文
.build/gateway.jsonl  ← 新增：网关每请求一行
.build/logs/*.log     ← runner 的 stdout
```

## 三、两处必须倒逼的数据面改造

监测站不能靠猜，所以先改两处「记账」——不是 UI 的活，是数据面的活。

### 1. 网关落盘，并且用废票 key 当 run 标识

容器里的 key 是 `lab-bear-<variant>-<task>-<rep>`。网关从 `Authorization` 里解析它，每个请求写一行：

```jsonc
{"at":1797136920,"run":"bear-a2-universal-t1-1-3","status":200,"ms":1840,"path":"/chat/completions"}
```

于是：**429 归因到具体哪一次 run**，不用猜。这是本设计最省事的一处——安全上的假 key，顺手就是观测上的 run id。

429 有三个来源，都要看得见：网关（上游限流）、`feed.log` 的 `error` 事件、`cell.err` 的构建/启动失败。盘面上按 run 汇总成一个小红点。

### 2. runner 写 `run.json`

`result.json` 只在结束时出现，所以「在跑」和「还没开始」分不开。开始就写一份带 `startedAt` 与容器名的 `run.json`，结束改写 `status`。列表据此排序：running 置顶。

## 四、接口

```
GET /api/lab/overview            盘面：每个 run 的一行摘要 + 计数 + 告警
GET /api/lab/run?v&t&n           单场：meta、result、health 时间线、stderr、diff
GET /api/lab/chat?v&t&n          只取消息（直播时用这个，payload 小）
GET /api/lab/matrix              账本：变体 × 任务
```

全部 `GET`，全部在 `/api/lab/` 下，全部走同一条边界（见 §六）。没有写接口，这是刻意的：**能停容器的面板会被误用成调度器**。

## 五、页面

顶层两个入口，用 hash 区分，共用同一个 `.stage`：

```
#doc=research/bearing.md     文档阅读器（已有）
#lab                          监测站
#lab/<variant>/<task>/<rep>   单场
```

- **左列**：run 列表，按变体分组。每行：状态点（绿=过、红=违规、黄=跑、灰=未完成）、`task/rep`、墙钟、步数。running 置顶并带一个跳动的秒数。
- **右列**：单场三段，纵向排。
  1. **头**：任务原文、变体、rep、通过/违规（违规项直接给 `outside` 文件列表）、墙钟、步数。
  2. **时间线**：`feed.log` 的 health 变化（revision 0→1、bootId 变了）+ 429 标记 + `cell.err` 的最后一行。这一条是「它是怎么走到这个结局的」。
  3. **对话**：`work/data/sessions/*/session.jsonl` 投影成消息——用户、思考、工具调用（折叠，复用 shell 的 `Row`）、回复（复用 shell 的 `Markdown`）。running 时随轮询增长，像直播。
- **底部**（可选）：`git diff`，被修改的文件用颜色分「允许」与「越界」。

## 六、边界：只读不等于没有边界

- **只允许一个根**：`BEARING_LAB`（缺省 `<lab-dir>`）。不是这个根的路径一律 404——不做「任意目录浏览器」。
- **白名单形状**：`runs/<v>/<t>/<n>/<file>`，`<file>` 只能是 `run.json|result.json|feed.log|cell.err|task.txt`，外加 `work/data/sessions/*/session.jsonl` 与 `work` 的 `git diff`。其余一律拒绝。
- **上限**：单个文件 2 MB 截断；会话最多回 400 条消息（先给尾部，往上翻再要）。
- **读不到就说**：lab 不存在、某个 run 没有 `result.json`、会话还没写——每种情况各给一行说明，不留白。
- 不读 `work/packages/**` 的源码（那是 agent 的产物，不是实验数据）。

## 七、为什么这里可以比 session-checker 简单

session-checker 面对的是「任意细胞的任意布局」，所以它需要扫描、推导、哈希、比对。监测站面对的是**我们自己定义的一种形状**，所以可以硬编码——但要把形状写死在一个文件里（`lab-shape.ts`），否则半年后改目录结构会散落一堆正则。

## 八、分三步

| 步 | 内容 | 交付 |
|---|---|---|
| M1 | 盘面 + 单场（meta/result/health/stderr） | 不用会话也能知道谁红谁绿、429 在哪 |
| M2 | 对话直播 + diff | 「参与感」在这里 |
| M3 | 矩阵 + 噪声带提示 + 异常清单 | 取代 `summary.mjs` 的表格 |

M1 一天内能到；M2 是主要工作量（消息投影要按 `tool/call` 与 `message/*` 分开处理）；M3 可以继续用脚本，页面只读它的产物。

## 九、风险

- **轮询打宿主**：30 个 running × 2 秒 = 15 次/秒的读盘。用 `visibilitychange` 停，running 只拉增量（按 `seq` 取尾部）。
- **会话很大**：一个 run 的 `session.jsonl` 可能几 MB。只读尾部 + 上限。
- **别让它变成调度器**：一旦有了「停止」按钮，人就会用它代替超时。**停止归 runner 的时间盒**，页面不提供。
