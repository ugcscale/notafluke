---
title: "Weekly updates"
description: "What each weekly run looked at, what changed in the index and what the maintainers considered."
---

One entry per weekly run, newest first. The numbers come from `data/updates/YYYY-WNN.json` (counts and pattern keys only, never an account, app or keyword) and from comparing each snapshot with the one before. Notes are written by the maintainers. New weeks also arrive by RSS: [feed.xml](/index/feed.xml).

## 2026-W51

- Promo videos classified in the window: 131
- Validated patterns: 1
- New: `talking_head_story.pain_callout.US`

### Notes

First public week. The index, the CLI, the MCP server and the playbook went live.

Added:

- [UGC Formats](https://www.ugcformats.com) as a source of posts to start from, through their public API, signed out and within their rate limit. Only which posts to look at is taken; their tags and transcripts are never stored.
- TikTok keyword search as a third source, with keywords in English, Spanish and Portuguese so the index starts covering Mexico and Brazil. It runs from the next weekly run.
- Apps climbing the Apple top free charts in the US, Mexico and Brazil as a fourth source: each one is searched by name on TikTok and only posts that name the app are kept. Risers are measured against the daily store snapshots, so they rank first from the last week of December.
- The fluke rate: 66% of 91 app outliers with a closed 28-day window did not repeat on 3 independent accounts.
- Open data downloads (JSON and CSV), a form to propose a hook without code, and GitHub Discussions.

Considered and not used:

- darkugc: its terms forbid automated access, datasets and competing databases.
- TikTok Commercial Content API: it covers ads served in the EU only, behind a research application.
- Third-party scrapers of the TikTok ad library: unclear terms.
- TikTok popular videos feed: not limited to apps, so most of it would be noise for this index.

Watching: hook types the taxonomy may be missing (challenge, reaction, comparison, listicle). They enter only when the scans find them on 3 or more accounts from 2 or more apps.
