# 脱敏记录

发布前对取样做过的改写。原则：**证据的文字不改，路径与凭证改。**

这份记录只写“改了什么类别”，不重复被改掉的字符串本身——否则记录就成了
第二个泄漏点。

| 位置 | 原样（类别） | 现在 |
|---|---|---|
| 实验台脚本与 README | home 相对的 cell 目录、实验台目录 | `<cell-dir>`、`<lab-dir>` |
| 实验台 `config.json.example` | 模型网关的厂商 URL、具体模型名 | `<provider-base-url>`、`<model>` |
| 实验台 `Dockerfile` | 区域 apt 镜像默认值 | Debian 官方源（ARG 可覆盖） |
| 实验台 `README.md` | 区域 npm 镜像 | npm 官方源 |
| cell 的 `Lab.tsx`、`lab.ts`、catalog 条目 | home 相对的实验台目录 | `<lab-dir>` |
| 证据日志 | 实验台的 home 相对路径 | `<lab-dir>` |
| 证据日志 | 其它 home 相对路径（pnpm、softlet 配置、npmrc） | `<home>/...` |
| 证据日志 | 厂商名出现在密钥变量名占位符里 | `<PROVIDER>_API_KEY` |
| 设计文档 | 同上的 cell / 实验台目录 | `<cell-dir>`、`<lab-dir>` |

没有改的：

- **`bearing.bundle` 是原始历史（已选定保留）。** 它包含 cell 里对实验台目录
  的字面引用、产品自带的 provider / 密钥变量名占位符，以及产品测试里的
  `*.example` 占位域名。这些是目录名、变量名和占位域名，不是宿主路径、用户名、
  真实厂商地址或凭证；要保留可克隆的历史，就不能重写它。这是唯一一处已知例外。
- `results.csv` / `runs.jsonl` / `result.json` 是判据输出，未改。
- 时间戳统一为 UTC；原始日志里的毫秒时间戳保留。

## 自检

扫描整个仓库（排除二进制历史 `bearing.bundle`；它含上面说的目录名例外）：

```sh
grep -rnE "/(home|Users)/[A-Za-z]|~/[A-Za-z]" . \
  --exclude-dir=.git --exclude=bearing.bundle
```

厂商 URL 不在这份记录里重复；它在取样时已替换为 `<provider-base-url>`，
公开仓库中不应再出现。发布前另跑一次全文搜索，确认替换后的占位符是唯一形态。
