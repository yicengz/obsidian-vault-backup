---
name: "overview"
description: "一层 podcast transcription tool — purpose, Node.js/Whisper/Obsidian pipeline, decisions made, and open questions on website integration"
---

## Purpose & context

- Building a personal podcast transcription tool as part of their personal website, also called "一层" (One Layer)
- Goal is a public-facing feature capturing both listening history and personal reflection
- Structured around two conceptual categories: "汲取" (absorbing/intake, for podcasts listened to) and "留痕" (leaving traces, for written reflections on that content)
- Over time this would function as a portfolio-like record of intellectual engagement with podcast content

## Current state

- In the planning/early-build phase of a Node.js module
- Planned pipeline: parse RSS feed → extract audio URL → download audio → call OpenAI Whisper API → save transcription as Markdown to an Obsidian Vault

## Decisions made

- Speech-to-text: OpenAI Whisper API, with openness to switching later
- Output format: Markdown files saved to Obsidian Vault
- Module format: Node.js, for integration into existing projects

## On the horizon — open decisions

- Whether to display full transcripts or AI-generated summaries on the website
- The tech stack of the "一层" website
- Preferred content editing/publishing workflow: Obsidian-to-site sync, a backend interface, or direct file editing
- These need resolving to complete the website integration design

## Tools & resources

- OpenAI Whisper API (speech-to-text)
- Obsidian Vault (local Markdown storage)
- Node.js (module development)
- RSS feeds as the input source for podcast episodes
