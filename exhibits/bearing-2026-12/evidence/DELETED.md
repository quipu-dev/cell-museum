# 已删除

2026-12-13，展品取样与冷启动验收完成、远端推送确认之后，宿主上的原始目录被删除。
这里记录删了什么、留了什么，以及删除时远端的状态。

## 删除时的远端

- 仓库：`github.com/quipu-dev/cell-museum`
- 分支：`main`
- HEAD：`df28ddf`（本次删除记录之前的最后一次提交）
- 冷启动验收：一个只读本馆的独立 agent 回答了 10 个固定问题，10/10 可答，
  不需要外部仓库。

## 删了什么

| 对象 | 说明 |
|---|---|
| `bearing` cell 的宿主目录 | 工作树、`.git`、`node_modules`、`dist`、`data/`；源码历史已作为 `bearing.bundle` 保留 |
| `bearing-lab` 的宿主目录 | `runs/`（340 次有效运行 + 三个旧判据批次 + 每个 run 的 `work/`，约 8.9 GB）、`runs-*`、`.build/`（模板与构建缓存） |
| 本地镜像 `bearing-cell:1` | 约 610 MB；没有残留容器 |

## 留了什么

- 全部 340 份最终判据下的 `result.json` 与 196 份旧判据结果。
- 被引用的 `feed.log` / `cell.err` / `session.jsonl` 取样。
- 实验台脚本、任务、变体（`instruments/lab-rig/`）。
- cell 的完整 git 历史（`bearing.bundle`）。
- 实验设计与审计原文（`evidence/design/`）。

## 没留什么

- 未被引用的 `feed.log`、`cell.err`、`work/` 完整副本与完整会话。
- 容器、镜像、模板与依赖硬链接。

这些取舍在 `README.md` 的“取样的取舍”一节；代价是
“不是每个数字都能再跑一遍”。
