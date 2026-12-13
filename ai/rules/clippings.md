# raw/clippings/ 剪藏的 is_processed 约定

Web clipper 创建的剪藏带 `is_processed` 字段，语义：

- `true` —— 已消化读完，可以进 wiki 蒸馏流程
- `false` —— 明确标记为未读/不想处理
- 留空 —— 未标记（默认状态，大多数剪藏是这种）

工作流含义：

1. **蒸馏到 wiki 时**：优先处理 `is_processed: true` 的剪藏；`false` 或留空的跳过（除非用户点名某篇）
2. **盘点阅读积压时**：`false` + 留空 = 未消化清单，可主动问用户要不要清
3. **日记关联不受此字段影响**——剪藏当天仍照常链进 diary
