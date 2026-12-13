# 标本代码

从 `bearing` 的 HEAD 取出的可读源码。**冻结，不维护，不保证能构建**；完整
工作树在 `../evidence/bearing.bundle` 里，`git clone` 即可还原。

| 文件 | 它展示什么 |
|---|---|
| `prompt.ts` | 系统提示词按命名 section 组装；当前的 5 条 universal rules |
| `prompt.before-language-rule.ts` | `10a1cc6` 之前的 6 条版本；与上一份的 diff 就是那次删除 |
| `prompt.test.ts` | section 顺序、工具描述、规则去重；没有钉规则条数 |
| `AGENTS.md` | 当时的房子规矩（界面两层、catalog 同提交、端口在 config 等） |
| `docs.ts` · `Stage.tsx` · `docs.css` | 正文的第一个面：只读文档阅读器，限在 `docs/` 内 |
| `lab.ts` · `Lab.tsx` · `lab.css` | 正文的第二个面：只读实验监测站，白名单形状 `runs/<v>/<t>/<n>/` |
| `App.tsx` · `main.tsx` | 两个面的接线：hash 切换、样式入口 |
| `catalog-doc-viewer.md` · `catalog-lab-viewer.md` | 两个能力各自的 catalog 条目 |

服务端路由（`GET /api/docs`、`GET /api/doc`、`GET /api/lab/*`）在完整的
`packages/cell-host/src/main.ts` 里；那是 1400 行的宿主文件，不在摘录里，
用 bundle 看。

## 读这份代码时注意

- **`lab.ts` 的根是 cell 之外的 `<lab-dir>`**（`BEARING_LAB`，缺省是 home 下的
  一个目录）。没有实验台时它返回 404；它不是产品功能，是观测窗。
- **`prompt.before-language-rule.ts` 才是实验的 baseline**；`prompt.ts` 是实验
  结论落地后的版本。两者只差一行。
- 代码里的路径常量、端口、provider 名都是当时的形状，不要当成现在的产品默认。
