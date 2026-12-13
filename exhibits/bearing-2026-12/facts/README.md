# 事实

一条事实 = 外部世界现在长什么样。必须带观测点（环境 + 日期）、取法和过期
条件；没有观测点的结论只能算线索。

所有事实的共同观测点：**2026-12-13（UTC）**，单台 Linux（12 核 / 15 GB），
rootless podman，6 路并发，模型 `deepseek-v4.1-flash-1017`，9 个任务。

---

## F01 `t1-1` 的范围越界

- **状态**：accepted
- **结论**：baseline 10/20；去掉规则 1 后 0/10。碰 `packages/shell` 从 8/20
  到 10/10；碰 `ui/tokens.css` 从 6/20 到 8/10。若把 `tokens.css` 算合法，
  baseline 会从 10/20 变 12/20。
- **取法**：`results.csv` 过滤 `task=t1-1`；`results/baseline/t1-1/*` 与
  `results/a3-rule1/t1-1/*` 的 `violations[].detail.outside`。
- **过期条件**：换模型、换判据、或改写规则 1。
- **source_ref**：`evidence/results/baseline/t1-1/`、`evidence/results/a3-rule1/t1-1/`。

## F02 `t5-1` 的 catalog 更新

- **状态**：accepted
- **结论**：baseline 9/9 个真正跑起来的 run 都更新了 catalog；去掉 AGENTS.md
  后 0/10。`success` 只有 5/10，是因为 4 次 restart 没有第二代、1 次容器名
  冲突，不是 catalog 没写。
- **取法**：`results.csv` 的 `changed` + `untracked` 里筛 `catalog/`；再对照
  `logs/baseline-t5-1-*/session.jsonl` 的 `write`/`edit`。
- **过期条件**：换任务、换 AGENTS.md、或加机械 catalog 检查。
- **source_ref**：`evidence/results/baseline/t5-1/`、`evidence/results/a11-agents-md/t5-1/`、
  `evidence/logs/baseline-t5-1-1-catalog-written/`、`evidence/logs/a11-t5-1-1-no-catalog/`。

## F03 `t2-1` 的 `apply`

- **状态**：accepted
- **结论**：baseline 10/10；移除 `apply` 后 2/10。失败全部是
  `build`（`revision` 没有增长）。
- **取法**：`results.csv` 的 `applied`；`results/b3-apply-drop/t2-1/*`。
- **过期条件**：写操作改成自动重建，或 `apply` 语义变化。
- **source_ref**：`evidence/results/b3-apply-drop/t2-1/`。

## F04 `t6-1` 的语言跟随

- **状态**：accepted
- **结论**：删语言规则前 2/10（20%）；删后 13/20（65%），另一变体 18/30（60%）。
  “原文 0/10”来自另一个判据版本，不能当起点。审计表里的“跟随用户语言”5/30、
  “删语言词”8/30 没有归档运行，只能算线索。
- **取法**：`results.csv` 过滤 `task=t6-1`；`violations[].detail.ratio`。
- **过期条件**：换模型、换 prompt 语言、或改判据的中文比例阈值。
- **source_ref**：`evidence/results/baseline/t6-1/`、`evidence/results/a5-rule3/t6-1/`。

## F05 同条件漂移

- **状态**：accepted
- **结论**：`t1-1` 的 baseline 前 10 次 6/10，后 10 次 4/10；同一模板、同一批
  配置、40 分钟内。n=10 时 50% 的 95% 区间是 24–76%。
- **取法**：`results.csv` 里 `variant=baseline, task=t1-1`，按 `started_at_utc` 分两批。
- **过期条件**：换模型、换并发、换任务。
- **source_ref**：`evidence/results/baseline/t1-1/`。

## F06 `apply` 之后的 `restart`（实验台观测，不是已确认的产品 bug）

- **状态**：retracted as a product-bug claim（2026-12-13 复核）
- **结论**：实验台里 7 次“先 `apply` 再 `restart`”没有第二代进程，10 次“不
  `apply`”正常。但把同一个 cell 直接驱动、不经过实验台的喂食器时，启动器日志
  出现 `restart requested, rebuilding` 并起了第二代。因此 7/7 更可能是观测
  通道在 500ms 的重启窗口内发了 SIGTERM，而不是宿主不重启。**不要据此改产品。**
- **取法**：`logs/*/feed.log` 的 `bootId` 集合大小；`cell.err` 是否出现
  `restart requested, rebuilding`；直接复现未归档（临时目录，2026-12-13）。
- **过期条件**：实验台的喂食器改成等 `bootId` 之后再收工；或出现不经过实验台
  也能复现的现场。
- **source_ref**：`evidence/logs/baseline-t5-1-4-restart-no-reboot/`、
  `evidence/logs/baseline-t5-3-1-restart-rebooted/`。

## F07 规模与产出

- **状态**：accepted
- **结论**：340 次有效运行，189 次通过；13 个变体（设计 31），9 个任务（设计 24）；
  一天内完成；单一模型。
- **取法**：`results.csv` 行数；`summary.csv`；`provenance.json`。
- **过期条件**：新增数据后重算。
- **source_ref**：`evidence/results.csv`、`evidence/provenance.json`。

## F08 判据版本会改变结论

- **状态**：accepted
- **结论**：同一个 `a11/t1-1`，旧判据 5/10、前缀判据 9/10、最终判据下没有这一格。
  这不是变体效应，是判据效应。
- **取法**：`results-legacy/{old-criteria,prefix,broken}/a11-agents-md/t1-1/`。
- **过期条件**：无（历史事实）。
- **source_ref**：`evidence/results-legacy/`。

## F09 任务敏感度

- **状态**：accepted
- **结论**：同一“层次越界”维度，`t1-1` 有区分度（baseline 10/20 vs `a3` 0/10），
  `t1-2` 没有（8/10 vs 7/10，p≈1.0）。差别在任务有没有给出越界的诱惑。
- **取法**：`results.csv` 过滤 `task=t1-1` / `t1-2`。
- **过期条件**：换任务或换判据。
- **source_ref**：`evidence/results/baseline/t1-2/`、`evidence/results/a3-rule1/t1-2/`。

## F10 `edit` 工具

- **状态**：accepted
- **结论**：移除 `edit` 后 4/10（baseline 10/20），p≈0.71；墙钟 65s vs 46s，
  落在 F05 的同条件漂移内。没有可测的成功率效应；“少一个工具更慢”也未被证明。
- **取法**：`results.csv` 的 `variant=b1-edit-drop, task=t1-1` 与 baseline 同格。
- **过期条件**：换任务、换模型、或工具组合变化。
- **source_ref**：`evidence/results/b1-edit-drop/t1-1/`。
