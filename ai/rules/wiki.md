# wiki/ 条目

每个 wiki 页面包含：frontmatter（title、tags、created、aliases）、正文、`## 相关` 内链。

### 子文件夹选择

- `Reading/` — 书籍和人物（`《理想国》.md`、`维特根斯坦.md`）
- `knowledge/` — 抽象概念，可被 thinking 引用（`贝叶斯定理.md`、`荒诞主义.md`、`马来西亚的族群政治.md`）
- `thinking/` — 用户自己的思考框架（`极致理性主义.md`、`卢德主义.md`）
- `travel/`、`Investing/`、`Tech/`、`Life/` — 按领域

### Front-matter

```yaml
---
title: 概念名
tags:
  - knowledge/xxx          # 用 / 分隔层级，如 thinking/psychology、tech/ai
created: YYYY-MM-DD
aliases:
  - alt name 1
  - alt name 2
---
```

### 风格

- 蒸馏后的，概念优先
- 短引言 + 结构化小节 + `## 相关` 块
- 不要复制 diary 原话，要提炼可复用的概念
