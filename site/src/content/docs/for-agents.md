---
title: "For agents"
description: "How an AI agent installs notafluke, which tools it gets, where the data is and what it does not do."
---

Find TikTok formats for consumer apps that beat each account's own baseline and repeat on 3+ independent accounts from 2+ apps (one network, one vote).

## Install

MCP server over stdio, always pinned:

```sh
npx -y notafluke@0.1.1 mcp
```

Claude Code plugin: `/plugin marketplace add ugcscale/notafluke`, then `/plugin install notafluke@notafluke`. The index needs no keys. New scans use the user's own `SCRAPECREATORS_API_KEY` and `OPENROUTER_API_KEY` and print a cost estimate first.

## Server instructions

Use for questions about which TikTok formats, hooks or UGC styles work for a consumer app or app category, whether a viral app video is a fluke or a repeatable format, or a creator brief from a proven format. Not for posting, downloading or generating video, or TikTok Ads metrics. A format is validated only when it beat each account's own baseline on 3+ independent accounts from 2+ apps; same-app accounts sharing audio or a near-identical hook within 72 h count as one, and so do accounts of the same author across apps. Data: a dated public weekly index (CC BY 4.0) or the user's local scans. Markets: US, Mexico, Brazil. Read-only.

## Tools

All five are read-only.

### `notafluke_list_tiktok_formats`

List TikTok formats. List TikTok video formats and hook types that promoted consumer apps and beat their accounts' usual views. Use when the user asks which formats, hooks or UGC styles work for an app, an app category or a market. Status: validated (outlier on 3+ independent accounts from 2+ apps), single_app (3+ accounts, one app) or candidate. Filters: source (index or local scans), market (US, MX, BR), category, status. Returns summaries with format_id and hits over independent units, paginated. Index results have no handles or video links

### `notafluke_get_format`

Get a TikTok format. Get one TikTok format by format_id: how it works, its hook pattern, examples described in words, evidence in ranges (independent units, apps, markets, weeks seen), which accounts were merged and why, the playbook text, canonical URL and license. Use after notafluke_list_tiktok_formats when the user wants details on a format or how to film it

### `notafluke_search_ugc_playbook`

Search the UGC playbook. Search the open notafluke playbook (English or Spanish) on UGC hooks, video formats, creator briefs, metrics and how HookScore and the independence rule work. Use when the user asks how to brief creators, why a video counts as an outlier or what a term means (fluke rate, luck line). Returns up to 5 passages with links

### `notafluke_estimate_scan_cost`

Estimate a scan's cost. Estimate the USD cost of a notafluke TikTok scan from keywords, days back and maximum videos, before anything runs. Use when the user wants to research their own niche or competitors with the notafluke CLI. Read-only: it does not start a scan or call any paid API

### `notafluke_draft_creator_brief`

Draft a creator brief. Draft a neutral brief for real creators to film one format, from format_id, product, audience and language (en or es). Use when the user wants to turn a format into instructions for UGC creators. Returns text only; it does not contact creators, post or generate video

## Data

| What | URL |
| --- | --- |
| Newest snapshot | https://notafluke.ugcscale.app/index/latest.json (mirror: https://raw.githubusercontent.com/ugcscale/notafluke/main/data/latest.json), as CSV: https://notafluke.ugcscale.app/index/latest.csv |
| One week | https://notafluke.ugcscale.app/index/snapshots/YYYY-WNN.json |
| RSS | https://notafluke.ugcscale.app/index/feed.xml |
| OpenAPI | https://notafluke.ugcscale.app/openapi.yaml |
| JSON Schema | https://github.com/ugcscale/notafluke/blob/main/data/schema/index-0.1.0.json |
| Hook library | https://notafluke.ugcscale.app/taxonomy/hooks.json and https://notafluke.ugcscale.app/taxonomy/hooks.csv |
| Formats | https://notafluke.ugcscale.app/taxonomy/formats.json |
| Playbook as text | https://notafluke.ugcscale.app/llms.txt and https://notafluke.ugcscale.app/llms-full.txt |

## Definitions

- **HookScore**: how far a video's views sit above its own account's baseline (the median of its last 20 videos, blended with what is typical for an account of that size when the history is short), as a z-score that a few past hits cannot inflate. `outlier` needs a score of 3 or more and 3+ earlier videos; with less history the video is a `candidate`.
- **Independent unit**: one account, or several merged into one when they share an author, or promote the same app with the same audio or a near-identical hook within 72 h.
- **validated**: a format that hit on 3+ independent units from 2+ apps, with a hit rate of 0.25 or more after a prior of 1 hit in 10 tries.
- **single_app**: 3+ units, all promoting one app.
- **Ranges, not numbers**: the index gives views, lift and follower counts in buckets, and never handles, video links, IDs or captions.

## What it does not do

It does not post, download or re-host videos, generate AI video, read TikTok Ads metrics or predict how a new video will do. Markets covered: US, Mexico and Brazil.

## Freshness

Newest snapshot: 2026-W51. A new snapshot is added once a week and old ones are never rewritten. Each one names its scorer, model, prompt and taxonomy versions.
