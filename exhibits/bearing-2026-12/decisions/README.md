# 决定

一条决定 = 我们选了什么、为什么、否掉了什么、什么能推翻它。每条一个文件，
文件名用短 slug，例如 `001-one-shot-restart.md`。

## 格式

```markdown
---
id: 001
type: decision
status: accepted            # accepted / superseded / rejected
date: 2026-12-13
source_ref: evidence/results/<variant>/<task>/<rep>.json
---

# 标题

- 结论：
- 理由：
- 被否方案与否掉的原因：
- 什么能推翻它：
- 关联产物：commit / 文件 / 链接
```

## 待写

| id | 决定 |
|---|---|
| 001 | 删除“用中文回答”那条 universal rule |
| 002 | 保留规则 1（只改用户要求的东西），不改写 |
| 003 | 保留“能力变化与 catalog 同一次提交” |
| 004 | 保留 `apply` 工具 |
| 005 | 停止承重实验，剩余问题转入 `open/` |
| 006 | 实验台与 cell 分离，不并入 cell |

状态：待写。
