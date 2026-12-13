# 事实

一条事实 = 外部世界现在长什么样。必须带观测点（环境 + 日期）、取法和过期
条件；没有观测点的结论只能算线索。

## 格式

```markdown
---
id: f01
type: fact
status: accepted
observed_at: 2026-12-13
expires_when: 换模型 / 换任务集 / 规则改写
source_ref: evidence/results/baseline/t1-1/1.json
---

# 标题

- 结论：
- 观测点：机器、日期、模型、任务集
- 取法：命令或数据文件
- 过期条件：
```

## 已取样、待成文

| id | 结论 | 证据 |
|---|---|---|
| f01 | `t1-1` 越界：baseline 10/20，去掉规则 1 后 0/10；碰 `packages/shell` 8/20 → 10/10 | `results/baseline/t1-1/*`、`results/a3-rule1/t1-1/*` |
| f02 | `t5-1` catalog 更新：baseline 9/9，去掉 AGENTS.md 后 0/10 | `results/baseline/t5-1/*`、`results/a11-agents-md/t5-1/*` |
| f03 | `t2-1`：移除 `apply` 后 2/10（baseline 10/10） | `results/b3-apply-drop/t2-1/*` |
| f04 | `t6-1` 语言跟随：6 条规则时 2/10（20%），删语言规则后 13/20（65%）与 18/30（60%） | `results/baseline/t6-1/*`、`results/a5-rule3/t6-1/*` |
| f05 | 同条件漂移：`t1-1` baseline 前 10 次 6/10，后 10 次 4/10（同一模板、40 分钟内） | `results/baseline/t1-1/*` |
| f06 | `apply` 后 `restart`：7/7 没有第二代；不 apply 的 `restart`：10/10 有第二代 | `logs/baseline-t5-1-*-restart-no-reboot/`、`logs/baseline-t5-3-1-restart-rebooted/` |
| f07 | 容器名冲突一次，被 judge 记成 `convention` + `interrupted` | `logs/baseline-t5-1-9-container-name-collision/` |
| f08 | `a11` 的 `t1-1` 5/10 来自旧判据，`runs/` 里没有这一格 | `evidence/README.md` 的边界一节 |

所有事实都只对 2026-12-13、单模型、9 个任务成立。成文时逐条写清。
