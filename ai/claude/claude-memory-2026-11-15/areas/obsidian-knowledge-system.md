---
name: "obsidian-knowledge-system"
description: "Obsidian vault yiceng — folder layout (raw, wiki, ai, ai/skill, output, yiceng, system, ongoing), AI chat archiving, git/iCloud sync, mobile card-view plugin idea"
---

- Maintains an Obsidian-based knowledge management system
- Vault is named `yiceng`, iCloud-synced
- Vault organized into `raw/`, `output/`, `diary/`, and `clippings/` folders
- Vault-relative paths are required for MCP tool access
- Obsidian MCP integration set up via Claude Desktop
- SSH/Git configured for Obsidian sync (GitHub username: yicengz); the vault's GitHub repo is private
- AI 对话留档格式：文件名用时间戳(YYYYMMDDHHMMSS)；先 `# 总结与摘要` 再 `# 沟通记录`(按轮次，用户提问放灰色 quote callout，标题为AI工具名)
- Nov 2026 restructure (decided and carried out): dropped `output/chat with ai/` (leftover non-AI notes parked in root `20261108tmp/` for the user to sort); AI conversation records live in `ai/<tool>/` (claude incl. Claude Code, chatgpt, kimi, doubao, youmind — saved via own subscriptions rather than paying for API tokens); own reflections written by hand go in `output/` and link back to the `ai/` record via wikilinks
- Nov 2026: tool/config files go in root `system/` (no underscore — templates, web-clipper json); `.base` files stay in root as entry points; follow-up items tracked in root `ongoing/` folder (renamed from 近期跟进) via `ongoing.base`
- `wiki/` = AI-compiled knowledge, kept as its own section; `yiceng/` = things the user writes by hand — both worth keeping side by side (e.g. two 金句 collections)
- Nov 2026: finds keeping a copy of each skill in every AI tool cumbersome; decided to store skills once in the vault at `ai/skill/` (incl. chat-archive-summary) with a skill index in root AGENTS.md
- Nov 2026: wants to build own Obsidian plugin for flomo-style card browsing on phone of timestamped notes (iOS 1.15 voice capture) and daily notes; MVP idea = reverse order by creation time
