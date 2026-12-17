---
name: notafluke
description: >-
  Use when the user wants TikTok formats or hooks for a consumer app, asks
  whether a viral app video is a fluke or a format that repeats, wants to
  research an app niche on TikTok in the US, Mexico or Brazil, or needs a
  creator brief from a format. Scores each video against its own account's
  baseline; a format counts as validated only on 3+ independent accounts from
  2+ apps. Not for posting, downloading TikToks, AI-generated video or TikTok
  Ads metrics.
when_to_use: >-
  Examples: "TikTok hooks for a sleep tracker app", "UGC styles working for
  budgeting apps in Brazil", "what would a scan of my competitors cost",
  "convertí este formato en instrucciones para filmar", "quais formatos de
  vídeo dão certo para apps de treino". The public index needs no keys; new
  scans use the user's own ScrapeCreators and OpenRouter keys and show the cost
  first.
argument-hint: "[app category or keywords] [US|MX|BR]"
license: MIT
---

# notafluke

notafluke is a CLI. Run it with Bash, always pinned to this version:

```bash
npx -y notafluke@0.1.1 <command>
```

## What it does

1. Searches TikTok by keyword through the user's ScrapeCreators key.
2. Scores each video against its own account's recent videos (HookScore). Status per video: `outlier`, `candidate` (high, but the account has little history), `normal`, `below_floor`, `too_early` (under 72 h) or `anomaly`.
3. Classifies app promos with the user's OpenRouter key: format and hook type from the taxonomy.
4. Groups videos by format and hook type. Accounts of one network count once. A format is `validated` with an outlier on 3+ independent units from 2+ apps; `single_app` when all of them promote one app; otherwise `candidate`.

## Commands

| Goal | Command | Keys | Cost |
| --- | --- | --- | --- |
| See how it works | `demo` | none | free, no network |
| Write the demo report | `demo --report ./notafluke-demo` | none | free |
| Check setup | `doctor` | none | free |
| Save keys | `init` (asks in a terminal) or `init --from-env` | - | free |
| Cost of a scan | `run "<keyword>" ["<keyword>"...] --market US --dry-run` | none | free |
| Scan a niche | `run "<keyword>" ... --market US\|MX\|BR --max-usd 0.50` | both | shown first |
| Why a format counts | `explain <format_id>` | none | free |
| Shareable aggregate | `export --derived --out patterns.json` | none | free |
| Score existing data | `score --input file.jsonl` or `score --input sheet.csv --source sheet-csv` | none | free |

`run` prints the estimate, stops if it is above `--max-usd` (default 0.50) and asks before spending more than US$0.25. In a non-interactive shell it needs `--yes` above US$0.25: ask the user before adding it.

## How to work with the user

- Before any `run`, run the same command with `--dry-run`, show the estimate and wait for the user's OK.
- Keys: never ask the user to paste keys into the chat. They run `npx -y notafluke@0.1.1 init` themselves, or put `SCRAPECREATORS_API_KEY` and `OPENROUTER_API_KEY` in a `.env` file.
- Report statuses as printed: "validated", "single app" or "candidate", with the evidence line ("3 of 5 units, 2 apps"). Never call a candidate validated, and never say a format will go viral.
- Handles and video links in local reports are for the user's own research. Exports and the public index never contain them; keep it that way when summarizing.
- To turn a format into instructions for creators, use the "Copy brief" button in `report.html` or the MCP tool `notafluke_draft_creator_brief`.

## Outputs

`run` writes `~/.notafluke/reports/<run_id>/` with `report.html`, `report.md`, `report.json` and `formats.csv`, and keeps a local SQLite database at `~/.notafluke/notafluke.sqlite`. `--public` writes only aggregated patterns; `--no-cta` leaves the maintainers' link out of the HTML.

## Read-only MCP server

The same package serves 5 read-only tools over stdio: `npx -y notafluke@0.1.1 mcp`. No keys needed. Use it to list formats from the public weekly index (CC BY 4.0) or from local scans, get one format, search the taxonomy, estimate a scan's cost and draft a creator brief.

## Limits

Markets: US, Mexico and Brazil. TikTok only. It does not post, download or generate video, and it does not read TikTok Ads metrics.
