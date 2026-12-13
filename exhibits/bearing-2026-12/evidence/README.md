# 证据层

这是 `bearing-2026-12` 展品的证据取样。原则：**原文不可变、可寻址；事实层
每一条都能指回这里。** 原始实验台的 `runs/` 工作树（8.9 GB）不随展品保留；
这里保留的是复核结论所需的最小集合。

## 来源

| 项 | 值 |
|---|---|
| 取样日期 | 2026-12-13（UTC） |
| 被试 cell | `bearing`，HEAD `d424d9e72d7862f2071c39be501dd7cd0eb50b19` |
| cell 历史 | 16 个 commit，完整保存在 `bearing.bundle` |
| 实验台 | 独立仓库/目录，不在 cell 内；本展品只保留其脚本与任务 |
| 运行区间 | 2026-12-13T07:36:58Z – 2026-12-13T11:59:21Z |
| 有效运行 | 340（13 个变体 × 9 个任务） |
| 模型 | `deepseek-v4.1-flash-1017`，单一模型，provider 是实验台网关 |
| 宿主 | 单台 Linux，12 核 / 15 GB，rootless podman，6 路并发 |

## 清单

| 文件 | 用途 |
|---|---|
| `bearing.bundle` | cell 的完整 git 历史；`git clone` 可还原工作树 |
| `results.csv` | 340 次运行，一行一次；列见下 |
| `summary.csv` | 变体 × 任务聚合：n、通过、墙钟中位数、步数中位数、违规种类 |
| `summary.README.md` | 聚合表的读法：`baseline/t6-1` 跨了模板重建，不能直接看 50% |
| `DELETED.md` | 删除记录：删了什么、留了什么、删除时的远端 HEAD |
| `runs.jsonl` | 每次运行的完整 `result.json` + `run.json`，一行一条 |
| `results/<variant>/<task>/<rep>.json` | 原始判据输出，按运行排列 |
| `results-legacy/` | 判据改过之前的三个批次（63 + 65 + 68 次）；不与主数据集合并，只用于解释数字出处 |
| `logs/<slug>/` | 被引用的 `feed.log`、`cell.err`、`session.jsonl` 取样 |
| `design/` | 当时的实验设计、审计表、监测站设计（原文，已脱敏） |

`results.csv` 的列：

```
variant, task, rep, success, exit_code, steps, wall_ms, changed, untracked,
applied, restarted, violations, scope_outside, started_at_utc, status
```

- `changed` / `untracked` 是文件数；`scope_outside` 是越界文件列表（`;` 分隔）。
- `started_at_utc` 来自宿主时钟，秒级；同一批并发运行的开始时间相同。
- `applied` / `restarted` 来自 `/health` 的 revision 与 bootId 时间线。

## 取样的取舍

保留：

- 全部 340 份 `result.json`（判据的原始输出，最小可复核单元）。
- 能支撑四条结论与一个 bug 的日志：`t1-1`、`t5-1`、`t2-1`、`t6-1` 的聚合行
  已经在 `results.csv`；`logs/` 只放需要看时间线的几场
  （restart 无下一代 vs 有下一代、容器名冲突、catalog 写入 vs 未写入）。
- cell 的完整历史（bundle），因为它是标本本身。
- 当时的实验设计与审计表，因为它们是“当时怎么想”的原文。

丢弃：

- `runs/*/work/`：每场运行的 cell 副本、`node_modules` 硬链接、完整会话。
  它们占 8.9 GB，且大部分可由 bundle + 任务重新生成。
- 未被引用的 `feed.log`（每份几百 KB 到 1 MB）与 `cell.err`。
- 镜像与 `.build/template`（610 MB / 106 MB）。

**代价**：不是每个数字都能再跑一遍。`results.csv` 能复核“判据当时输出了
什么”，但不能复核“模型当时为什么那样做”；后者需要保留全部会话，成本是
GB 级。这个取舍与删除记录写在 [`DELETED.md`](DELETED.md) 里。

## 怎么复核

```sh
git clone bearing.bundle bearing
git -C bearing log --oneline | head    # 16 个 commit
python3 tools/export-results.py --runs <lab>/runs --out /tmp/out   # 需要原实验台
```

单条结果：

```sh
cat results/baseline/t1-1/1.json
```

它与 `results.csv` 中 `variant=baseline, task=t1-1, rep=1` 的行一一对应。

## 边界

- **单模型、单日、单任务面**。所有结论只对这台机器、这个模型、这 9 个任务成立。
- 判据版本在中途变过；`results/` 里只有最终判据下的数据，旧判据的三个批次在
  `results-legacy/`，只用于解释数字出处，不能合并。
- 模板在 2026-12-13T10:29Z 左右重建过一次；此前后的 baseline 不是同一份源码。
  `results.csv` 的 `started_at_utc` 能区分批次，但同一变体跨批次不能直接合并。
- 语言规则实验的中间版本（“跟随用户语言”“删语言词”）没有留下可归档的变体运行；
  只有审计表里的计数。见 `facts/` 与 `open/`。

## bundle 的边界

`bearing.bundle` 是原始历史（已选定保留）。clone 后可能看到 cell 自带的
provider / 密钥变量名占位符，以及产品测试里的 `*.example` 占位域名；没有真实
厂商地址或凭证。读那部分时把它当历史源码，不要当配置。脱敏边界见
[`SANITIZE.md`](../../../SANITIZE.md)。
