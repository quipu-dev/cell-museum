# `summary.csv` 的读法

`summary.csv` 是按 `(variant, task)` 聚合整个 `results/` 的派生表。它对
`baseline/t6-1` 会把模板重建前后的 30 次合成 **15/30（50%）**。

这 30 次跨了 2026-12-13T10:29Z 的模板重建，不是同一条件。按 `results.csv`
的 `started_at_utc` 拆开：

| 批次 | 重复 | 通过 | 比例 |
|---|---|---|---|
| 重建前 | 21–30 | 2/10 | 20% |
| 重建后 | 1–20 | 13/20 | 65% |

引用 `summary.csv` 的 50% 会误读；以 `facts/README.md` F04 与 `results.csv`
的拆分为准。这也是做法 B5（模板按批冻结）的反例：跨批聚合会把两个条件
压成一个数。
