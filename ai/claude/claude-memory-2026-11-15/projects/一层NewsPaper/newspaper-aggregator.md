---
name: "newspaper-aggregator"
description: "NewsPaper personal news site — subscriptions (孟岩, 人物, 张咋啦, Terry, 影视飓风), RSSHub/即刻 tooling, architecture decisions, current state"
---

## Purpose

- Building a personal newspaper website called NewsPaper that aggregates content from followed creators across multiple platforms
- Goal is to receive updates when followed creators post new content, surfaced through a unified feed

## Subscriptions being tracked

- WeChat Official Accounts: 孟岩, 人物
- Xiaohongshu: 张咋啦
- YouTube: Terry, 影视飓风 — with a filtering preference for long-form documentary-style videos only

## Current state

- Site has been built (previously in architecture research phase); as of Nov 2026 it shows only mock data — no real content connected yet
- YouTube has a native hidden RSS format (youtube.com/feeds/videos.xml?channel_id=xxx) — the most straightforward path
- WeChat scraping sits in a legally and technically gray area
- Xiaohongshu has high anti-scraping difficulty; 即刻 (Jike) app identified as a potential indirect workaround
- Recommended architecture converges all sources into a unified RSS backend with server-side filtering logic (e.g. video duration thresholds and keyword matching for documentary content on YouTube)

## On the horizon

- Designing the full technical architecture: data collection, storage, frontend, and content filtering
- Phased rollout planned: start with YouTube and one or two WeChat accounts, treat Xiaohongshu as a later-stage challenge
- Decision pending on self-hosting approach for RSSHub — Vercel or Railway are the leading options

## Tools & resources

- RSSHub — open-source converter to transform non-RSS platforms into RSS feeds; self-hosting recommended for stability
- IFTTT — considered as an automation/notification layer, not data collection
- 即刻 (Jike) — potential indirect monitoring workaround for Xiaohongshu
