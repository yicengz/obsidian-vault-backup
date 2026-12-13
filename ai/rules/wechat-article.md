# output/ 公众号草稿

- 命名：`VX公众号 [类型] [主题].md`，如 `VX公众号 旅游笔记 槟城.md`、`VX公众号 "极致理性主义"的同事.md`
- 已发布稿子的 front-matter 会带 `link: https://mp.weixin.qq.com/...` 和 `is_yiceng_public: true`
- Front-matter（草稿）：
  ```yaml
  ---
  title: 【旅游分享】xxx       # 方括号标 channel：旅游分享 / 工作分享 / 读书分享 等
  description:
  aliases:
  tags:
  is_diary: false
  is_essay: false
  is_wx_article: true
  ---
  ```
- **写作风格偏好**：真实细节、不要 AI 式总结句、保留具体数字/对话原话/心理活动
- 详见 `~/.claude/projects/-Users-yiceng/memory/feedback_writing_style.md`
- 和 AI 讨论后自己写的稿子也放 `output/`，用 `[[ ]]` 链回 `ai/` 里的原对话
