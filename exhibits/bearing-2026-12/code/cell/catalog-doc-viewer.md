---
description: 正文是文档阅读器：读 docs/ 下的 markdown，左目录右正文，可切原文；只读，边改边由对话完成
---

# 文档阅读器

入口：`packages/cell-host/ui/Stage.tsx`（页面）、`ui/docs.css`（版面）、宿主侧 `src/docs.ts`（纯函数扫描与边界）+ `GET /api/docs`、`GET /api/doc?path=`。

- **只读**：审阅与编辑是两件事。改文档走对话，因为那里有记录、可重建。阅读器不提供任何写入。
- **边界只有一处**：`docs/` 之下、`.md`。`docs.ts` 用 `resolve` 后比较前缀挡住 `../`，非 markdown 与超 512 KB 一律拒绝。它不是文件浏览器。
- **列表按目录分组**，条目显示标题（首个 `#` 标题，无则文件名）、体积、修改时间。第一行 `# ` 就是标题，扫目录只读文件头 4 KB。
- **选中态在 URL 里**：`#doc=research%2Fbearing.md`，用 `replaceState` 写，不堆历史；刷新与转发链接都能回到同一篇。`hashchange` 反向同步，后退可用。
- **渲染复用浮层的 `Markdown`**（`@softlet/shell` 导出的那一份，`react-markdown` + GFM 表格），所以文档与对话气泡是同一套 `.md` 规则；「原文」是逐字 `pre`，用于校对。
- **窄屏（≤860px）折成一栏**：目录默认收起，标题栏给一个「目录」按钮；选中一篇后自动收起。
- 读不到就明说：目录失败一行 notice，单篇失败一行 notice，不静默留白。

验证：`pnpm test -- docs`；手看：改一个 `docs/` 里的文件，点「刷新」，标题与时间跟着变。
