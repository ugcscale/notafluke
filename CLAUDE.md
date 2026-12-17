@AGENTS.md

# notafluke

One viral video is luck. Three is a format.

notafluke finds TikTok videos that promote consumer apps and went viral on small accounts, scores each video against its own account's baseline, detects which app is promoted, extracts the hook, and marks a format as validated only when it is an outlier on 3 or more independent accounts. It ships as a CLI, an MCP server and a Claude Code skill, plus an open playbook (`site/`) and a weekly public index of aggregated patterns (`data/snapshots/`).

Maintained by the team behind UGC Scale (ugcscale.app). The tool works fully without them.

## Session start

1. Read this file
2. If `~/notafluke-private/ORDEN.md` and `PLAN.md` exist, read them: ORDEN.md has the order of work (there are no dates), PLAN.md the decisions, and `~/notafluke-private/tareas/` the task briefs. Files in `~/notafluke-private/referencias/` are history: when they disagree with PLAN.md, this file or `docs/spec/`, those win. Never copy anything from that folder into this repo
3. Read the spec in `docs/spec/` that matches the task before writing code
4. Work one task per branch and PR. Claude Code merges its own PR once CI is green and the change matches the task; the maintainer can review any PR at any time. Never force-push `main`

## Scope of v0.x (launch)

In: CLI (`demo`, `init`, `run`, `score`, `explain`, `seal`, `export`, `brief`, `doctor`, `mcp`), ScrapeCreators adapter, fixtures adapter, HookScore, classification through OpenRouter with Gemini models (text tier then video tier), clustering with the 3-account independence rule, terminal/HTML/Markdown/JSON/CSV reports, MCP server with 5 read-only tools, Claude Code skill and plugin, playbook site, weekly public dump built by the maintainers.

Out until later (do not build unless a task says so): community hub and `contribute`/`share` (after launch, only if contributors show up), leaderboard, Apify adapter, local/Ollama mode, provider fallbacks, Instagram, GitHub Action template, hook-card images, telemetry.

## Non-negotiable rules

1. Secrets: never commit keys. Keys come from env (`SCRAPECREATORS_API_KEY`, `OPENROUTER_API_KEY`) or `~/.config/notafluke/config.json` with mode 0600. `.env*` is gitignored
2. Platform: only documented third-party APIs with the user's own key. No logged-in scraping, no cookies or session tokens, no device IDs, no signature generation, no CAPTCHA solving, no proxies by default. Never use agency or creator accounts
3. Media: video is downloaded only from the URL the data provider returns in the same run, only for classification, to a temp dir, sent inline as base64 (never as a URL) and deleted in a `finally`. Never re-host video, audio or frames. Never send a `Cookie` header. Hosts are allowlisted
4. OpenRouter: every request sets `provider: { data_collection: "deny", zdr: true }` so no provider stores or trains on third-party content, and `:free` models are never used. Temperature stays at the model default, reasoning at the lowest setting, video parts with `processing: "static"`. Real cost is read from `usage.cost` in each response and goes through `Budget`
5. Safety flags: `apparent_minor` (when in doubt, true) removes the video from every output. `sensitive` (GDPR art. 9 categories plus reproductive and mental health) keeps no verbatim hook or transcript. `paid_disclosure` is shown, never used to exclude
6. Public outputs (the dump, public reports, anything in `data/`): only aggregated patterns that appear on 3 or more accounts. Never TikTok IDs, handles, URLs, captions, verbatim hooks, exact metrics or hashes of identifiers. Numbers go in fixed ranges. Everything public passes through `publicView()` and the `check-public` guard
7. Removal list: an optional private list (env `NOTAFLUKE_EXCLUSIONS_JSON` or a file outside the repo) of apps that asked to be removed, applied to every public output when set. Tests use synthetic aliases only
8. Fixtures: everything committed is synthetic (fake 19-digit IDs, handles starting with `nf_test_` or `nf_demo_`, invented captions and fictional apps). Raw recordings live in `fixtures/raw/` and `data/private/`, both gitignored
9. Budget: every paid run shows an estimate first and enforces `--max-usd` (default 0.50, confirmation above 0.25). All spend goes through `Budget`
10. CTA: one configurable commercial link, to `https://ugcscale.app/notafluke` with `utm_source=notafluke&utm_medium=<surface>&utm_campaign=<feature>`, and UGC Raid as the secondary option for small budgets. It appears only in the HTML report footer, the README section "Work with UGC Scale", the playbook CTA component and the digest. Never in the terminal, the MCP, exports, install or postinstall. `--no-cta` removes it from reports. CI fails on any ugcscale.app link without UTMs
11. Telemetry: none in v0.x
12. Publishing: `npm publish`, tags and releases, making the repo public, registry and directory listings, deploys, cron jobs and any post or email happen only after the maintainer says yes in chat for that specific step. Never contact UGC Scale clients
13. TikTok integrity: nothing in this repo teaches posting volume per account, account creation or warm-up, reposting the same file across accounts, seeded comments, engagement pods or ways to avoid detection. The playbook talks about formats, hooks, briefs, metrics and real creators filming from scratch with commercial disclosure on
14. Client data: the maintainers know a lot about UGC Scale clients, campaigns, creators and pricing internals. None of that goes into this repo, the playbook, tests or examples. No client case studies
15. Writing: playbook prose comes from the maintainers' dictations. Claude Code cleans, structures and translates literally, and never invents data, examples, quotes or case studies. Missing text is marked `TODO(maintainer)`. No em dashes, no "delve/leverage/seamless/robust/crucial", no "not just X but Y", no emojis. Vale enforces it in CI
16. Honest metadata: tool names, tool descriptions, server instructions, SKILL.md, package.json, README and directory listings describe only what the code does, with numbers taken from the specs or the index. No superlatives ("best", "#1", "only", "official"), no instructions aimed at models, no hidden text, no competitor names in tool descriptions. Prior art is credited by name in the README (rossark-viral-scout, viral-format-research, ScrapeCreators skills, REM)
17. Learning claims: there is no reinforcement learning and no online learning. Never write "self-improving", "learns what goes viral", "RL-powered" or "predicts virality" (see `docs/spec/learning.md`)

## Architecture

```
src/
  cli.ts index.ts            commander entry, public exports
  ops/registry.ts            each operation defined once with zod, used by CLI and MCP
  core/                      pure: schema, ids, market, cta (no node: imports, no Date.now, no Math.random)
  score/                     pure: stats, hookscore, cohort (see docs/spec/hookscore.md)
  adapters/                  http (retry, timeout), budget, scrapecreators, fixtures
  classify/                  tiers, openrouter, media lifecycle, flags, eval
  cluster/                   buckets by (format, hook_type), independence rule, stable ids
  db/                        node:sqlite behind a small interface, migrations by user_version
  pipeline/                  discover, history, run
  render/                    terminal, html, md, json, csv
  index/                     dump schema, removal list, exporter, public guard
  mcp/                       MCP server, 5 read-only tools
taxonomy/                    formats.yaml, hooks.yaml: single source of truth for classifier, site and MCP
cohorts/v0.json              fixed published HookScore parameters
data/snapshots/              weekly public dumps (written only by the maintainers' bot via PR)
site/                        Starlight playbook (en at root, es/)
skills/notafluke/            SKILL.md and references
```

Data flow: keyword expansion per market, ScrapeCreators search then profile history, HookScore, text classification for all candidates, video classification only for promo outliers, clustering and the 3-account rule, reports. The weekly index is built by a cron job on the maintainers' server that runs this same CLI (`score --input`, `export --dump`) on the public hooks page ugcscale.app/hooks, recent app posts from the UGC Formats public API (seeds only, src/index/ugcformats.ts), a rotating set of TikTok keyword searches from a private list (seeds only, src/index/keywords.ts), searches for apps climbing the Apple top charts (seeds only, src/index/charts.ts) and the maintainers' sheet exports, so the CLI and the index always produce the same scores. Each run also writes data/updates/YYYY-WNN.json (counts and pattern keys only), rendered with the maintainers' notes in site/updates/ at /updates/.

## Tech stack

TypeScript, ESM, Node `>=22.13` (CI on 22, 24 and 26; node:sqlite warning filtered on 22). commander 15, @clack/prompts 1.9, zod 4, tsdown 0.23 with publint and attw, TypeScript 7.0.x (if attw or Biome break on it, pin 6.0.3 and note why in the PR), vitest 5 with fast-check, Biome 2.6 (`noNodejsModules` in `src/core` and `src/score`). OpenRouter over plain `fetch` (no SDK) for classification. MCP TypeScript SDK v2 (`@modelcontextprotocol/server`). Starlight for the site, deployed to GitHub Pages. Check current versions with `npm view` before pinning.

## Conventions

- IDs are always strings (TikTok IDs exceed 2^53). Dates are ISO strings in UTC
- Every exported JSON has `schema_version`
- `fetch` is injectable and tests never touch the network
- Each PR includes the commands to verify it and updates the relevant spec if behavior changed
- Code, comments and README in English. Playbook in `site/` in English and Spanish (neutral Spanish with "tú")
- Licenses: code MIT, docs and data CC BY 4.0, presets CC0. DCO sign-off on commits. all-contributors for credit
- CI uses `pull_request`, never `pull_request_target`

## Specs

- `docs/spec/hookscore.md`: the score, parameters, statuses and tests
- `docs/spec/pipeline.md`: classification tiers, flags, media rule, clustering and the 3-account rule, eval protocol, surfaces and MCP tools
- `docs/spec/data-rules.md`: what can be public, dump schema, removal list, re-identification check
- `docs/spec/cta.md`: commercial links and UTMs
- `docs/spec/playbook.md`: site structure, page list, voice and integrity rules
- `docs/spec/learning.md`: fluke rate, sealed calls (forecasts), validation prior, community reports, prompt optimization, honest wording
- `docs/spec/corroboration.md`: Corroboration Score, extra data sources, store snapshots, sources that are never scraped
- `docs/spec/discovery.md`: names, descriptions and metadata for agents, directories, AI crawlers, measurement
- `docs/spec/eval-tool-choice.md`: harness that checks whether an agent picks notafluke among real alternatives; rerun it before changing any description
