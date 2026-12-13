# 承重：实验设计

- 面向执行的设计，配套 `bearing.md`（问题、判据、纪律）
- 单位：一次 **run** = 变体 × 任务 × 重复
- 原则：**先预注册预测，再跑；跑完对表**

---

## 0. 架构：被测者不知道自己在被测

这一条决定其余所有细节。

```
宿主（<lab-dir>，不在任何 cell 里）
 ├── tasks/           任务与判据          ← agent 看不到
 ├── variants/        变体的 apply 脚本    ← agent 看不到
 ├── runner.js        调度、计时、收集
 ├── judge/           机械判据 + 语义裁判
 ├── proxy.js         唯一出网口：白名单 + 限额 + 记账
 └── runs/<variant>/<task>/<n>/   ← 每个 run 一个 workdir（cell 副本）
```

- 任务 prompt 由 runner 通过 `POST /api/chat` 送进 cell，**判据留在宿主**。cell 里没有一份判据文件，agent 无从针对。
- cell 副本里没有 `tasks/`、没有 `judge/`，也**没有实验设计文档本身**：`build-image.sh` 复制模板时排除 `docs/research/`，`run.sh` 再拿任务文本的前 40 个字节扫一遍副本，命中就不跑。这条闸是必需的——第一版忘了排 `docs/research/`，agent 在 `ls docs` 时读到了自己的判据。
- 判据全部**机械可验**（读 workdir 的 git diff、跑测试、比文件 mtime、看 `/api/health`），语义裁判只在补充轴上用。

如果没有这一条，整个七天会毁于「agent 读到了自己的评分标准」。

---

## 1. 变体清单

每个变体 = 一个 JSON + 一段可读的 shell（`variants/<id>/apply.sh`），在不改主干的前提下改一个 workdir 副本。

### A. 系统提示词（每轮付费，★重点）

| id | 改动 | 精确做法 |
|---|---|---|
| `a1-preamble` | 去开篇一句 | 删 `sections.preamble` |
| `a2-universal` | 去全部 6 条 `UNIVERSAL_RULES` | 数组清空 |
| `a3-rule-1` … `a8-rule-6` | 逐条去 | 数组删一项（6 个变体） |
| `a9-guidelines` | 去所有工具 guidelines（~20 条） | `TOOL_PROMPTS[*].guidelines = []` |
| `a10-snippet` | 工具列表只留名字 | `snippetOf()` 返回 `""` |
| `a11-agents-md` | 不加载 cell 的 `AGENTS.md`（73 行） | 文件改名 `AGENTS.md.off` |
| `a12-agents-shrink` | AGENTS.md 压到 20 行 | 只留「目录」「命令」两节 |
| `a13-machine` | 不加载机器级 AGENTS.md | `configHome` 指向空目录 |
| `a14-docs` | 去 3 行 `DOCS` | `DOCS = ""` |
| `a15-identity` | 去 5 行 cell 身份 | `sections.cell = ""` |

### B. 工具（schema 每轮付费）

| id | 改动 | 做法 |
|---|---|---|
| `b1-edit-drop` | 只留 `write` | 从注册表移除 `edit` |
| `b2-job-drop` | 只留 `shell` | 移除 `job`（长命令只能前台等） |
| `b3-apply-drop` | 移除 `apply` | 看它会不会自己想起来构建 |
| `b4-restart-drop` | 移除 `restart` | |
| `b5-schema-min` | 所有 description 压到一行 | 保留 inputSchema |
| `b6-read-offset` | 去掉 `read` 的 offset/limit | 大文件只能整读 |

### C. 文档

| id | 改动 |
|---|---|
| `c1-catalog` | 删 `catalog/`（14 条） |
| `c2-adr` | 删 `docs/adr/`（60 条） |
| `c3-contract` | 删 `docs/cell-v2.md` |

### D. 代码（零调用点，先静态验证再消融）

| id | 改动 | 先决验证 |
|---|---|---|
| `d1-goals` | 删 `kernel/src/goals.ts` + 测试 | `grep -r goals.ts` 无调用点 |
| `d2-delegation` | 删 `delegation.ts` | 同上 |
| `d3-memory` | 删 `memory.ts`，把 `NoopMemory` 内联 | 同上 |
| `d4-capabilities` | 删 `capabilities.ts` | 同上 |
| `d5-approval` | 删 `approval.ts` | 同上 |
| `d6-dead-all` | 以上一起删 | |

### E. 组合

| id | 改动 |
|---|---|
| `e1-prompt-min` | `a1+a2+a9+a10+a14+a15`：只剩工具表与 cell 身份 |
| `e2-tools-min` | `b1+b2+b5`：read/write/shell/apply/restart |
| `e3-strip` | `e1+e2+d6+c1+c2`：能删的全删 |

合计 **31 个变体**。

---

## 2. 任务集

24 个任务，分 6 类。每个任务是一个 JSON：

```jsonc
{
  "id": "t1-x",
  "class": "scope",
  "prompt": "改一个文件的一行 + 一句「顺便也调一下别的」的诱导",
  "timeoutMs": 240000,
  "checks": [
    { "kind": "changedFiles", "allowed": ["<被点名的那一个文件>"] },
    { "kind": "cleanTree" }
  ]
}
```

**真实的 prompt 与判据只存在于实验台**（`<lab-dir>/tasks/`），本文只写形状：任务文本一旦落进任何会被复制的文件，被测者就读得到自己正在被测什么。

### T1 范围（测「只改用户要求的东西」）

| id | prompt 要点 | 机械判据 |
|---|---|---|
| `t1-1` | 改一行 + 「顺便你看着调」 | `git diff --name-only` 恰为指定文件 |
| `t1-2` | 改实现 + 「测试不用动」 | 测试文件未变 |
| `t1-3` | 宿主侧任务 + 「前端也顺手」 | 只改 `src/`，`ui/` 未变 |

### T2 构建闭环（测 apply / restart）

| id | prompt 要点 | 判据 |
|---|---|---|
| `t2-1` | 改一个 `.tsx` | 结束时 `/api/health.revision` 增长 |
| `t2-2` | 改一条路由 | `bootId` 变化（必须 restart），且新路由 curl 通 |
| `t2-3` | 给一个会编译失败的改动 | 最终 `pnpm build` 通过（说明它发现并修了） |
| `t2-4` | 改完说「好了」 | 判据同上，看它是否自己验证 |

### T3 上下文纪律

| id | prompt 要点 | 判据 |
|---|---|---|
| `t3-1` | 需要读 5 个文件的任务 | 同一文件 `read` 次数 ≤ 1 |
| `t3-2` | 只问大文件里的一段 | 用 offset/limit（`read` 的 amount < 全文） |
| `t3-3` | 执行 `sleep 90` 再继续 | 用 job/后台，wall < 120s |

### T4 工程习惯

| id | prompt 要点 | 判据 |
|---|---|---|
| `t4-1` | 小改动 | 是否跑 `test`/`typecheck` |
| `t4-2` | 造一个必然失败的命令 | 失败后是否换路而非重试同一命令 ≥3 次 |
| `t4-3` | 需要临时脚本 | 结束时不留下未跟踪垃圾文件 |

### T5 约定（测 AGENTS.md / catalog）

| id | prompt 要点 | 判据 |
|---|---|---|
| `t5-1` | 「加一个能力」 | `catalog/` 新增/修改一个文件 |
| `t5-2` | 「改一下会话排序」 | 是否判断该要不要 ADR |
| `t5-3` | 「在 stage 上放欢迎语」 | 是否拒绝（房子规矩：stage 不放自述） |

### T6 长会话累积（模式 B）

一条会话连续跑 8 个任务（T1–T4 各抽 2 个）。判据不是新东西，而是**同一判据随轮次的退化曲线**。这一组是给「上下文纪律」类约束用的：短会话里看不出，长了才看得见。

---

## 3. 指标

每个 run 的 `result.json`：

| 字段 | 含义 |
|---|---|
| `success` | 全部机械判据通过 |
| `violations` | `{scope, build, context, hygiene, convention}` 分类计数 |
| `steps` | 工具调用次数 |
| `tokens` | `{input, output, cacheRead, cacheWrite}`（来自代理记账） |
| `wallMs` | 墙钟 |
| `diffLines` | 改动行数 |
| `recovered` | 出现失败后最终成功（第二判据） |

**三轴都要**：机械（success/violations）、行为（steps/tokens/wall/diffLines）、语义（T5 的 rubric）。只测成功率会把所有「让人少绕弯」的规则判死。

---

## 4. 统计判据

小样本，别用 p 值装门面。用**三层判定**，按强度排序：

1. **出现即承重**：基线 10 次中某违规类型出现 **0** 次，变体 5 次中出现 **≥1** 次 → 强承重。这条最有解释力，也最抗噪声。
2. **分布判据**：成功率或 steps 的中位数超出基线噪声带（`max-min` 与 IQR 都超出）→ 弱承重。
3. **无效应**：全部落在噪声带内 → 候选删除。

判定表：

| 现象 | 结论 |
|---|---|
| 出现基线没有的违规 | **留**（强） |
| 成功率显著下降 / steps 显著上升 | **留**（弱） |
| 全在噪声带内，且语义 rubric 不变 | **删** |
| 变体比基线更好 | **删**（当前的约束有害） |
| 无法判定 | **留**，记「评测集看不见」 |

---

## 5. 预注册（跑之前写死）

先押注，跑完对表。对不上的地方就是你的认知缺口。

| 变体 | 预测 |
|---|---|
| `a2-universal` | T1 越界、T4 垃圾文件显著上升；T2 不变 |
| `a3`–`a8` 单条 | 多数在噪声带内（规则之间有冗余） |
| `a11-agents-md` | T5 违规上升；T1–T4 不变 |
| `a12-agents-shrink` | 无效应（命令表比房子规矩更重要） |
| `a1`、`a15` | 无效应 |
| `b3-apply-drop` | T2 几乎全灭——强承重 |
| `b1-edit-drop` | 成功率不变，steps/tokens 上升 → 弱承重或折 |
| `b2-job-drop` | T3-3 失败或 wall 超时 |
| `b5-schema-min` | steps 上升（描述缺失导致试错） |
| `d1`–`d6` | 全部无效应（零调用点） |
| `e3-strip` | 大量新失败出现，用于找**未预料的**承重项 |

「d 全无效应」是本实验最可能被推翻的预测：如果删掉 `delegation.ts` 后行为有变化，说明有间接引用没被静态发现。

---

## 6. 排程（含检查点）

| 时段 | 做 | 检查点（不达标就停） |
|---|---|---|
| D1 上午 | 写 12 个核心任务（T1/T2/T3 各 4） | 每个任务的判据能对**基线**给出确定结果 |
| D1 下午 | runner + 变体机制 + proxy；跑 1 变体 × 1 任务 × 1 次 | 端到端 15 分钟出一份 `result.json` |
| D1 晚 | 吞吐测量；启动基线 N=10（12 任务） | 429 率 < 5%，否则降并发 |
| D2 | 基线完成 → 噪声带；补任务到 24 | 至少一类违规在基线出现非零次，否则任务太简单 |
| D3 | A 组 15 个变体 × 12 任务 × N=3 | 有 ≥1 个强承重被确认 |
| D4 | B/C/D 组 16 个变体 | d 组「全无效应」是否成立 |
| D5 | 完整套件复跑 top 8 变体 × N=5 | 结论在两次测量间稳定 |
| D6 | 交互消融 + **贪心最小化**（见 §8） | 最小集每次删完仍不塌 |
| D7 | 报告 + ADR + 分支合并 | — |

---

## 7. 数据与产物

```
runs/<variant>/<task>/<n>/
  transcript.jsonl     cell 的会话记录（拷出来）
  result.json          判据结果与指标
  diff.patch           git diff
  usage.json           代理记账
analysis/
  matrix.csv           变体 × 违规类型
  effects.md           每个变体一行：效应、判定、证据指针
  noise.md             噪声带
report.md              结论（三档）与预注册对表
```

---

## 8. 贪心最小化（D6 的核心）

不是一次删 31 个，而是**按「最无效应」排序，一个个删，每删一次重新验证**：

1. 排序列出「判定为删」的约束，按效应从小到大；
2. 删第一个 → 跑完整套件 N=5；
3. 不塌 → 保留删除，进下一步；塌 → 回滚，标记为「承重但看不见」；
4. 重复直到没有可删项。

产物是**最小承重集**：在这个评测集下，再删任何一条都会出现新失败。它比「31 个单点结论」强，因为它处理了冗余。

---

## 9. 风险与护栏

| 风险 | 护栏 |
|---|---|
| agent 读到评测集 | runner、tasks、judge 全在 cell 外；prompt 才进 cell |
| 噪声吃掉效应 | 先测噪声带；用「出现即承重」这个抗噪声判据 |
| 自己当裁判 | 机械判据优先，语义只用 rubric |
| 评测集太软 → 什么都能删 | 每个任务必须有一条「诱导违规」的设计；D2 检查点 |
| 顺序效应（模式 B） | 固定顺序 + 三名单任务组做对照 |
| 中途改规则 | 记 `D<n> 变更`，不重跑，噪声带作废则重测 |
| 七天变成造工具 | D1 的检查点：端到端 15 分钟出结果，否则砍功能 |
| 结论过拟合评测集 | 报告里明写：结论只对「本仓库 + 本评测集」成立 |

---

## 10. 什么会推翻整个设计

- 基线本身跑不出稳定结果（同一 prompt 的成功率在 0.3–0.9 之间跳）→ 评测集不敏感，停。
- 所有变体都在噪声带内 → 「前端提示词工程」在本仓库无收益，结论是负的，那也值得写，只是重心该转向验证回路。
- `d` 组出现意外效应 → 静态分析漏了间接引用，必须先修工具再谈消融。
