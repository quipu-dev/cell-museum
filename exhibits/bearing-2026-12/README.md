# bearing · 2026-12

一个从 softlet 主干复制出来的 cell，用作“提示词承重”实验的被试。实验台在
cell 外面；cell 本身是一次性的副本。实验停止后，cell 与实验台都被删除，
只剩这里的标本、仪器与证据。

## 它是什么

- **问题**：拆掉一条提示词约束，看哪种失败回来。回来的算“墙”，不回来的算
  “装饰”。不是性能消融，是失败消融。
- **装置**：每个 run 一个容器 + 一份 cell 副本；判据在容器外，agent 看不到；
  容器里的模型 key 是假票，真 key 只在宿主网关；观测靠 `/health` 与追加式
  会话记录。
- **规模**：设计 31 个变体 × 24 个任务 × N；实际执行 13 个变体 × 9 个任务，
  一天内 340 次有效运行。
- **结局**：实验停止，结论只保留四条；两个目录被删除，原始 `runs/` 工作树
  不再保留。见 `evidence/README.md`。

## 规模

| 项 | 值 |
|---|---|
| 运行日 | 2026-12-13（UTC） |
| 有效运行 | 340 |
| 变体 | 13（设计 31） |
| 任务 | 9（设计 24） |
| 通过 | 189 |
| 模型 | `deepseek-v4.1-flash-1017`（单一模型） |
| 并发 | 6 个容器 |
| cell HEAD | `d424d9e`（16 个 commit） |

## 这里有什么

| 路径 | 内容 |
|---|---|
| `evidence/bearing.bundle` | 整个 cell 的 git 历史（579 KB），可 `git clone` 还原 |
| `evidence/results.csv` | 340 次运行的一行一次：变体、任务、重复、成败、步数、墙钟、违规、开始时间 |
| `evidence/summary.csv` | 变体 × 任务的聚合：n、通过、墙钟中位数、步数中位数 |
| `evidence/runs.jsonl` | 每次运行的完整 `result.json` + `run.json` |
| `evidence/results/` | 340 份原始 `result.json`，按 `variant/task/rep.json` 排列 |
| `evidence/results-legacy/` | 判据改过之前的三个批次（196 份结果）；只用于解释旧数字的出处 |
| `evidence/logs/` | 被引用的 `feed.log`、`cell.err`、`session.jsonl` 取样 |
| `evidence/design/` | 当时的实验设计、审计表、监测站设计（原文，已脱敏） |
| `retractions.md` | 十一处撤回：当时以为什么、实际是什么、证据在哪 |
| `code/prompt.ts` | 当前的 5 条 universal rules |
| `code/prompt.before-language-rule.ts` | 删语言规则之前的 6 条版本 |
| `code/AGENTS.md` | 当时的房子规矩 |
| `code/docs.ts` · `Stage.tsx` · `docs.css` | cell 的正文：文档阅读器 |
| `code/lab.ts` · `Lab.tsx` · `lab.css` | 正文的第二个面：只读实验监测站 |
| `code/App.tsx` · `main.tsx` | 两个面的接线；服务端路由在 bundle 的 `packages/cell-host/src/main.ts` |

## 这里没有什么

- 原始的 `runs/*/work/`（8.9 GB，已删除）：每个 run 的 cell 副本、依赖硬链接、完整会话。
- 未被引用的 `feed.log` 与 `cell.err`：只保留了能支撑事实的那几份。
- cell 的工作树与 `node_modules`（188 MB，已删除）：`bearing.bundle` 已包含全部源码。
- 实验台的 `runs/`、`.build/`、镜像：仪器在 `../../instruments/lab-rig/`，数据不随行。

## 故事

softlet 的主干是模板：`cell:new` 复制出去的子代会继承它的每一行提示词。所以
“在主干上删一行”不是一次重构，是给所有未来的细胞减重；“在主干上留一条无用
约束”也不是无害的，是让每个子代背一辈子。

问题因此很窄：拆掉一条约束，看哪种失败回来。回来的算墙，不回来的算装饰。
它不是性能消融（准确率掉多少），是失败消融（哪种已知的坑重新出现）。

装置放在 cell 外面：每场运行一个容器和一份副本，判据在容器外，容器里的模型
key 是假票，真 key 只在宿主网关，观测靠 `/health` 与追加式会话记录。设计是
31 个变体 × 24 个任务 × N，先测噪声带。实际一天里跑完 13 个变体 × 9 个任务
× N，340 次有效运行；模板中途重建过一次，`restart` 与 `apply` 的竞态吃掉了
几场“通过”，判据的 `allowed` 集合又把一个合法路径算成了越界。

最后站得住的只有四条：语言规则是负资产；规则 1、catalog 那条、`apply` 是墙；
其余五条单条在噪声带内，不构成删除授权。另有十一条说法被撤回——包括“原文
0/10”“AGENTS.md 5/10→0/10”“剩下五条买效率”。这些撤回比结论更有用：它们
标出了判据、样本量与任务设计会在哪里骗人。

实验停在这里。剩下的问题是任务覆盖与跨模型泛化，不是再跑几轮能回答的；
它们进了 `open/`。方法与坑留在 `practices/`，取舍留在 `decisions/`，测量留在
`facts/`。原始数据不在本仓库；证据与仪器留下。

## 四类载体

- `decisions/`：删语言规则、保留规则 1 / catalog / apply、停止实验、实验台分离。
- `practices/`：评测集、判据、容器、观测、提示词五组做法。
- `facts/`：带观测点与过期条件的九条测量。
- `open/`：机械围栏、跨模型、长会话、catalog 检查、新内核基线、restart 机制、任务覆盖。

状态：已写（首版）。
