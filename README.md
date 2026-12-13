# Cell Museum

Frozen exhibits of software cells: what they were, what was tried, what broke,
and what is worth copying. 一个只进不出的博物馆：这里的东西不运行、不生长，
展品发布后不再修改。

## 为什么不是 cell

cell 的定义是“会变”：agent 改它、`apply` 重建它、会话在 `data/` 里累积。
博物馆的定义相反：展品钉在一个 commit 和一份 bundle 上，唯一接受的改动是
**新增展品**。如果博物馆本身是一个 cell，同一套运行时和同一套“改完就生效”
迟早会覆盖标本。

“不是 cell”不等于“不能构建”。从 front matter 生成索引的静态脚本没问题——
它不跑 agent，也不改展品。

## 目录

```
exhibits/<slug>/          一个展品 = 一个冻结的 cell + 一段故事
  README.md               故事：问题、装置、规模、结局
  decisions/              决定（含被否方案与否掉的原因）
  practices/              做法（触发词 → 步骤 → 不适用 → 最近验证）
  facts/                  事实（结论 + 观测点 + 取法 + 过期条件）
  open/                   未决（还没验证、谁接手）
  evidence/               能复核事实的最小证据集
  code/                   标本：可读的源码摘录
instruments/lab-rig/      仪器：实验台的冻结副本（可复用，不是展品）
tools/                    取样与索引脚本
```

标本（specimen）与仪器（instrument）分开：标本只供观看，仪器可以照着复制。

## 怎么读一个展品

1. `README.md`：它是什么、为什么值得看。
2. `decisions/`：当时选了什么、否掉了什么、什么能推翻它。
3. `practices/`：下次遇到同类问题先做什么。
4. `facts/`：带观测点与过期条件的结论。
5. `open/`：还没答案的问题。
6. `evidence/`：只有想复核时才打开；每条事实的 `source_ref` 指向这里。
7. `code/`：冻结的源码，不维护、不保证能跑。

## 状态

- `exhibits/bearing-2026-12/`：证据已取样（2026-12-13）。故事与四类载体待写。
- `instruments/lab-rig/`：实验台冻结副本，路径与上游地址已脱敏。
- `tools/export-results.py`：把 `runs/` 读成 `results.csv` / `summary.csv` / `runs.jsonl` 的取样器。

## 规则

1. **展品只进不改。** 发现错误时加一条 `supersedes`，不要改旧文件。
2. **语义层每条带 `source_ref`。** 指不到证据的结论只能算线索，不能算事实。
3. **索引是派生物。** `MANIFEST.md` 由脚本从 front matter 生成；不手工维护。
4. **没有运行入口。** 这里没有 `start.js`、没有 agent 循环、没有会自动重写文件的进程。
5. **发布前脱敏。** 不要出现宿主路径、主机名、账号、厂商 URL、密钥。

## 许可

待定：建议代码 Apache-2.0、文档 CC-BY-4.0，并附 `NOTICE` 说明展品来源。
