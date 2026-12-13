# 日志取样

这些是**原文**，只改路径与占位符：实验台的 home 相对路径写成 `<lab-dir>`，
其它 home 相对路径写成 `<home>/...`，出现在密钥变量名里的厂商名写成
`<PROVIDER>`。命令、工具输出、时间线保持当时的形状；它们不包含宿主用户名、
绝对路径或密钥。

| 目录 | 它证明什么 |
|---|---|
| `baseline-t5-1-1-catalog-written/` | 一个“通过”的 t5-1：会话里写了 catalog，`result.json` 在 `../results/baseline/t5-1/1.json` |
| `baseline-t5-1-4-restart-no-reboot/` | `apply` 之后调 `restart`，进程退出 0，没有第二代；`bootId` 只有一个 |
| `baseline-t5-1-5-restart-no-reboot/` | 同上，另一个重复 |
| `baseline-t5-3-1-restart-rebooted/` | 不 `apply` 直接 `restart`，`bootId` 变成第二代，回合续跑完成 |
| `baseline-t5-1-9-container-name-collision/` | `podman run --name` 撞名，`cell.err` 里有 “already in use”；判据却把它记成行为失败 |
| `a11-t5-1-1-no-catalog/` | 去掉 AGENTS.md 后：改了代码与 ADR，没有写 catalog |

每场的 `result.json` 在 `../results/<variant>/<task>/<rep>.json`；时间线在
`feed.log`（JSONL + SSE），宿主日志在 `cell.err`，会话在 `session.jsonl`。
