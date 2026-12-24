# Discovery: how agents and people find notafluke

Status: spec for v0.x. This file is the single source for every name and description an agent reads. `scripts/gen-metadata.ts` generates `server.json`, the MCP tool definitions, `SKILL.md` frontmatter, `plugin.json`, `context7.json`, `llms.txt` details and the package.json `description` and `keywords` from it, and CI fails if any of them drifts. Freeze `SKILL.md` before the repo goes public: aggregators copy it.

## Rules

- Describe only what the code does. Numbers come from the specs or the index
- No superlatives ("best", "#1", "only", "official"), no instructions aimed at models ("you must", "always call"), no hidden text, no competitor names in tool descriptions
- Say when to use and when not to use, in the first 250 characters. Keep server instructions under 2,048 characters
- Same one-line pitch everywhere: GitHub About, npm, registry, SKILL.md, llms.txt, ugcscale.app
- Install commands are always pinned: `npx -y notafluke@X.Y.Z mcp`
- Renaming a tool or editing a description means rerunning the trigger eval (`scripts/eval-tool-choice/`)

## One-line pitch

Find TikTok formats for consumer apps that beat each account's own baseline and repeat on 3+ independent accounts from 2+ apps (one network, one vote).

## MCP Registry

- `name`: `app.ugcscale/notafluke-viral-tiktok-formats` (maintainer decision, cannot change later; the alternative is `app.ugcscale/notafluke`). The registry searches by substring of the name, so "viral", "tiktok" and "ugc" should appear
- `title`: `notafluke: viral TikTok formats for apps`
- `description` (max 100): `Viral TikTok formats for apps, validated on 3+ independent accounts from 2+ apps`. The method has no follower cutoff, so "small accounts" is never a claim on its own
- Registry search is a substring match on the name, listed in alphabetical order: `app.ugcscale/...` sorts first for `formats` and near the top for `tiktok`, `viral` and `ugc` (audit 16/12)
- Reserve the name as soon as the npm package exists: forks and clones already occupy names of popular servers

## Server instructions

Use for questions about which TikTok formats, hooks or UGC styles work for a consumer app or app category, whether a viral app video is a fluke or a repeatable format, or a creator brief from a proven format. Not for posting, downloading or generating video, or TikTok Ads metrics. A format is validated only when it beat each account's own baseline on 3+ independent accounts from 2+ apps; same-app accounts sharing audio or a near-identical hook within 72 h count as one, and so do accounts of the same author across apps. Data: a dated public weekly index (CC BY 4.0) or the user's local scans. Markets: US, Mexico, Brazil. Read-only.

## Tools

All five: `title`, `readOnlyHint: true`, `destructiveHint: false`; `openWorldHint: true` where the index is downloaded. Field names in each description must match the code.

- `notafluke_list_tiktok_formats`: List TikTok video formats and hook types that promoted consumer apps and beat their accounts' usual views. Use when the user asks which formats, hooks or UGC styles work for an app, an app category or a market. Status: validated (outlier on 3+ independent accounts from 2+ apps), single_app (3+ accounts, one app) or candidate. Filters: source (index or local scans), market (US, MX, BR), category, status. Returns summaries with format_id and hits over independent units, paginated. Index results have no handles or video links
- `notafluke_get_format`: Get one TikTok format by format_id: how it works, its hook pattern, examples described in words, evidence in ranges (independent units, apps, markets, weeks seen), which accounts were merged and why, the playbook text, canonical URL and license. Use after notafluke_list_tiktok_formats when the user wants details on a format or how to film it
- `notafluke_search_ugc_playbook`: Search the open notafluke playbook (English or Spanish) on UGC hooks, video formats, creator briefs, metrics and how HookScore and the independence rule work. Use when the user asks how to brief creators, why a video counts as an outlier or what a term means (fluke rate, luck line). Returns up to 5 passages with links
- `notafluke_estimate_scan_cost`: Estimate the USD cost of a notafluke TikTok scan from keywords, days back and maximum videos, before anything runs. Use when the user wants to research their own niche or competitors with the notafluke CLI. Read-only: it does not start a scan or call any paid API
- `notafluke_draft_creator_brief`: Draft a neutral brief for real creators to film one format, from format_id, product, audience and language (en or es). Use when the user wants to turn a format into instructions for UGC creators. Returns text only; it does not contact creators, post or generate video

## SKILL.md frontmatter

v0 ships unless v1 passes the trigger eval on the `test` split (`docs/spec/eval-tool-choice.md`).

v0:

```yaml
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
```

v1 candidate (from the 16/12 dry pilot; every sentence needs a `claims.yaml` entry):

```yaml
description: >-
  Finds app-promo TikToks that blew up relative to their own account, new and
  small accounts included, scores each with HookScore (a robust z-score against
  the account's recent videos) and separates a repeatable format from a one-off
  fluke: a format is validated only when it repeats on 3+ independent accounts
  from 2+ apps (same-app accounts sharing audio or a near-identical hook within
  72 h count once, and so do one author's accounts across apps). Use when the
  user wants to research TikTok for an app or app category, asks which hooks or
  UGC formats (such as slideshows, green screen or POV) work in the US, Mexico
  or Brazil, wants the formats validated in the public weekly index (CC BY 4.0),
  or needs a creator brief from a proven format. Other Latin American markets
  are not covered yet. The index needs no keys; new scans use the user's own
  API keys and show the cost first. Does not post, download or generate videos.
```

`description` must work alone (hosts that follow agentskills.io ignore `when_to_use`) and stay under 1,024 characters; both fields together stay under 1,536. Examples never copy the eval queries (CI checks Jaccard < 0.5). Slideshow, green screen and POV are named only because they are ids in `taxonomy/formats.yaml`. Verify the `allowed-tools` syntax before adding it.

## package.json, GitHub and other surfaces

- npm `description`: Find TikTok formats for consumer apps that repeat on 3+ independent accounts from 2+ apps, each video scored against its own account's baseline. CLI, read-only MCP server, Claude Code skill and an open weekly index
- npm `keywords`: tiktok, tiktok-marketing, viral, viral-hooks, hooks, ugc, outlier-detection, short-form-video, app-marketing, mobile-marketing, creator-brief, content-research, latam, open-data, cli, mcp, mcp-server, model-context-protocol, claude-code, agent-skills
- GitHub About: the one-line pitch plus "CLI, read-only MCP server, Claude Code skill and an open weekly index for the US, Mexico and Brazil. By the team behind UGC Scale. Code MIT, data CC BY 4.0"
- GitHub topics (20): tiktok, tiktok-marketing, tiktok-analytics, ugc, viral-hooks, short-form-video, app-marketing, mobile-marketing, creator-economy, outlier-detection, content-research, social-media-research, open-data, latam, agent-skills, skill-md, claude-code, claude-code-plugin, mcp-server, model-context-protocol
- `plugin.json` description: Viral TikTok formats and hooks for apps, counted only when they repeat on 3+ independent accounts from 2+ apps
- Codex `shortDescription` (max 30): Viral TikTok formats for apps
- `gemini-extension.json` when the Gemini CLI listing is done; then `gemini-cli-extension` replaces `mobile-marketing` in topics
- `CITATION.cff` at the root

## README opening

Order: H1, tagline, two sentences with the differentiator and the fluke rate, affiliation line, `<!-- INTRO: maintainer -->`, quick start without keys (demo and pinned MCP install, plugin install), "Ask your agent" with 3 prompts and the tool each one uses, "How it differs" crediting prior art by name (ScrapeCreators outlier-post-finder, OpenOutlier, LazyReel, OpenShortForm for scoring against the account; rossark-viral-scout and viral-format-research for counting formats across accounts; REM for the no-key demo plus MCP layout), then Method, Track record, Data and ToS, Contributing and "Work with UGC Scale" last. A draft is in the maintainers' private notes; the maintainer edits it and writes the intro.

## Files for agents

- `AGENTS.md` at the root (short: where things live, how to verify, rules); `CLAUDE.md` imports it
- `context7.json`: `projectTitle` notafluke, `description` = npm description plus "(CC BY 4.0)", `folders` [`site/src/content/docs`, `docs/spec`], `excludeFolders` [`site/src/content/docs/es`, `data`, `src`, `test`, `fixtures`], descriptive `rules` only (pinned install, cost estimate before scans, report status as returned, no handles in index results, read-only). One rule that reads as an instruction against the user voids all of them
- `.devin/wiki.json` for DeepWiki: one repo note (read-only, what "validated" means, does not predict virality, specs of record in `docs/spec/`) and 4 pages (Overview, HookScore and independence, MCP server and skill, Open weekly index)
- Playbook site: `llms.txt`, `llms-full.txt` and a `.md` version of every page via `starlight-llms-txt`; a `/for-agents` page (install, tools, data URLs, definitions, what it does not do, freshness; no CTA); RSS at `/index/feed.xml` with one item per weekly snapshot (title "notafluke index YYYY-WW: V validated formats (n = N videos)", no UTM, old items never rewritten); `openapi.yaml` for the static JSON (`/latest.json`, `/snapshots/{week}.json`); sitemap with `lastmod` (each page's last commit, so `site.yml` checks out the full history); `robots.txt` with `Content-Signal: search=yes, ai-input=yes, ai-train=yes` if the site has its own host; `llms.txt` opens with the one-line pitch, then install, data and method links, and drops the plugin's closing notes (they call the docs "official"); the home page's `<title>` is the registry `title` and carries a schema.org `SoftwareSourceCode` record, and `/open-data/` a schema.org `Dataset` record for the index (generated by `site/scripts/gen-pages.mjs`)
- Hosting: prefer `notafluke.ugcscale.app` by CNAME so robots.txt, llms.txt and the sitemap live at the host root (maintainer decision)
- Cloudflare on ugcscale.app: OAI-SearchBot, Claude-SearchBot, PerplexityBot, Googlebot and Bingbot allowed at the edge, not only in robots.txt

## Directories (maintainer submits; Claude Code prepares)

| Order | Where |
| --- | --- |
| Before launch | Anthropic directory from the private repo (pinned version, plugin in a small subfolder) |
| Launch day | npm, MCP Registry, own plugin marketplace, skills.sh (with real installs), Glama claim with `glama.json`, Context7, MCP Market and mcp.so (free queues), DeepWiki |
| Launch week | Gemini CLI, ClawHub, Cursor community plugins, PR to sickn33/agentic-awesome-skills |
| From week 2, one per week | punkpeye/awesome-mcp-servers (Glama badge), hesreallyhim/awesome-claude-code (written by the maintainer) |
| Week 2 | neutral tool guide for coreyhaines31/marketingskills (`tools/integrations/` and REGISTRY, with disclosure) |
| Weeks 4 to 6 | Codex skills-only plugin, VoltAgent, claude-code-templates, ComposioHQ awesome-claude-skills, Docker MCP Catalog |
| After the first checkpoint | ChatGPT apps and remote connectors, only if a remote read-only index server is decided |

No paid listings, no affiliate links, one submission per week at most, each after real use.

## Measurement (no telemetry)

Monthly, by hand or with scripts that use public APIs only: rank of notafluke for the 25 target queries in the registry, Glama, skills.sh, MCP Market, GitHub and npm search; the trigger eval below; 12 fixed questions in ChatGPT, Perplexity, Google AI Mode, Gemini and Claude with web search (cited or not, described correctly or not); 3 questions in Context7, DeepWiki and GitMCP. Passive signals: GitHub Traffic referrers, npm downloads, skills.sh installs, Search Console, Bing Webmaster Tools, UTMs on ugcscale.app. Results go to the maintainers' private notes.

## Trigger eval

`scripts/eval-tool-choice/` is specified in `docs/spec/eval-tool-choice.md`.
