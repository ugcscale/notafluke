# Pipeline, classification and surfaces

## Data collection

- Default provider: ScrapeCreators with the user's key (`x-api-key`). Endpoints: `/v1/tiktok/search/keyword`, `/v1/tiktok/search/top` (also returns slideshows; default, same cost), `/v3/tiktok/profile/videos`, `/v1/account/credit-balance` for `doctor`. Always `trim=false`: trimmed pages lose `music` and `is_top`. Measured costs and shapes in `docs/providers.md`
- Two stages: discover by keyword, then pull each UGC account's recent videos for the HookScore history
- Market: from the item's `region` first, then language, then keyword, always stored with confidence and source. The `region` request parameter only moves the proxy and does not filter
- Search is not deterministic: dedupe by video ID, never mix cursors
- Store per video: IDs as strings, author ID, create time, metrics snapshot, `music_id`, `duration_ms`, `caption_hash`, raw `region`, market with confidence, `is_ad`, `is_pinned`, `kind` (video or slideshow). Handles only locally
- HTTP client: 30 s timeout, 4 retries with jitter, honors `Retry-After`, never retries 400 to 403, 404 returns null. An empty paid page stops the chain

## Classification tiers

Tier 0, no LLM: drop ads, Spark ads and pinned. Cache by (video id, model, prompt version).

Tier 1, text for every candidate: caption, hashtags and the subtitles of the first 3 s if available. Returns: is it an app promo, app name and confidence, tentative hook text and type, tentative format, flags. About US$0.0005 per video.

Tier 2, video only for app promos with status `outlier` or `candidate`: one OpenRouter call to a Gemini model with the whole video as a base64 `video_url` part and `processing: "static"`. The prompt reads the hook from the first 3.5 s and the format from the whole video. OpenRouter exposes no fps, media resolution or clipping options, so the token estimate comes from the duration; if tokens exceed 2x the estimate, mark `needs_review`. Videos above `max_inline_mb` (default 20) are not sent: tier 1 only and `needs_review`. About US$0.004 per video, checked against `usage.cost` in the eval. Target: less than 30% of candidates reach tier 2.

Model rule: the cheapest GA Gemini Flash-Lite model on OpenRouter that accepts video input (`/api/v1/models?input_modalities=video`), passes the eval floors and does not lose on McNemar against the alternative. Every request sets `provider: { data_collection: "deny", zdr: true }`. Google Vertex takes video only as base64 and AI Studio only as YouTube links, so video always goes as base64. Temperature at default, reasoning at the lowest setting. Prompt version is stored with every result.

## Output schema (zod, strict)

```
evidence: 2-3 sentences written before the labels
language: es | pt | en | mixed | none
app: { name | null, confidence 0..1, seen_in: [caption, spoken, on_screen, app_ui, logo] }
app_category: photo_video | ai_assistant | productivity | health_fitness | femtech | finance | education | language_learning | dating_social | game | utilities | other
format: id from taxonomy/formats.yaml
hook: { spoken_verbatim | null, on_screen_verbatim | null, type: id from taxonomy/hooks.yaml, translation_en }
app_placement: none | start | middle | end_demo | throughout
cta: { type: none | link_in_bio | search_store | comment_keyword | follow | discount_code | other, text | null }
flags: { apparent_minor: bool, sensitive: bool, paid_disclosure: bool }
needs_review: bool
```

Hook text stays verbatim in the original language and is only translated in `translation_en`. Subtitles from the provider, when present, cross-check the spoken hook; a mismatch sets `needs_review`.

## Flags

- `apparent_minor` (true when in doubt): the video is removed from every output
- `sensitive`: no verbatim hook, no transcript, no evidence text is stored
- `paid_disclosure`: shown in reports, never used to exclude (excluding it would reward those who do not disclose)

## Media rule

Only the download URL the provider returns in the same run, no cookies, host allowlist. The temp file is deleted in a `finally`. Video goes inline as base64; above `max_inline_mb` it is not sent. If there is no URL: `media: none` and tier 1 only.

## Clustering and the 3-account rule

- Stable format ID: the bucket (format, hook_type) plus the medoid of the previous week. No embeddings in v0.x
- Independence ("one network, one vote"): two accounts of the same app that share `music_id` or a near-identical hook within 72 h count as one unit. Across different apps, two accounts also count as one unit when they share the same author, or share `music_id` plus a near-identical hook within 72 h, so the same creators filming for two apps do not make two apps. The same file uploaded twice counts once (`possibleReposts()` on `music_id` + `duration_ms`)
- `notafluke explain <format_id>` lists every merged account and the reason (same audio, same hook, same author, repost). A fixture of 6 accounts of one app with the same audio must give one unit
- A format is validated when it has 3 independent units, from at least 2 apps, and (hits + 1) / (n + 10) >= 0.25. If all hits are from one app it is shown as "x3, single app", not validated
- Every format shows its denominator: hits over independent units, including the ones that did not hit ("4 of 9 units"), never only the hits
- Two runs on the same input produce identical clusters

## Eval protocol

80 videos, split 20 dev and 60 test. App name and category come from the maintainers' Hooks sheet or ugcscale.app/hooks; format and hook type are labeled by one maintainer. The prompt is frozen before touching the test split. With one labeler there is no inter-rater kappa: 20 videos are relabeled blind a week later and the test-retest agreement is reported; if format agreement < 0.6, merge classes. Report Wilson intervals per field (app name, format, hook type, flags) and McNemar between the two candidate models. `RESULTS.md` contains aggregates only, no IDs or hooks. A manual audit of 10 validated formats measures the precision of the "not a fluke" stamp.

## Surfaces at launch

CLI:
- `demo`: synthetic data, no keys, no network, under 60 s cold
- `init`: writes `~/.config/notafluke/config.json` (0600), asks for the OpenRouter key and shows the privacy routing it sends
- `run`: `--dry-run`, `--market`, `--max-usd`, `--public`, `--no-cta`, `--json`, `--quiet` (hides the closing line that points to the "I want to contribute scans" Discussion)
- `score`, `explain`, `seal`, `export --derived`, `export --dump` (maintainers), `brief`, `doctor`, `mcp`
- v1.0: `forecast seal|reveal|score|verify` (see `learning.md`)

MCP server (SDK v2, stdio via `npx -y notafluke@X.Y.Z mcp`, version pinned), 5 read-only tools with `title`, `readOnlyHint: true` and `destructiveHint: false`, no keys needed, no CTA in any output, outputs under 2k tokens in concise mode with cursor pagination. Names, descriptions and server instructions are in `discovery.md`:
- `notafluke_list_tiktok_formats` { source: local | index, market?, category?, status?, cursor? }
- `notafluke_get_format` { format_id } returns the format, examples in words, `playbook_md`, `canonical_url` and license. `playbook_md` strips the `<Cta>` component and any ugcscale.app link before it is returned
- `notafluke_search_ugc_playbook` { query, lang, limit <= 5 }
- `notafluke_estimate_scan_cost` { keywords[], days, max_videos } returns USD
- `notafluke_draft_creator_brief` { format_id, product, audience, language } returns a neutral creator brief

The public index is downloaded on use, never bundled in the npm package.

Skill and plugin: `skills/notafluke/SKILL.md` runs the CLI through Bash (short, under 500 lines, references generated at release). The plugin declares the MCP inline, has no `userConfig` for keys (sensitive values do not reach skills) and no `bin/` folder at the root. `claude plugin validate --strict` must pass.

Report: one self-contained HTML under 1.5 MB with a click-to-load facade for the official TikTok player (`tiktok.com/player/v1/{id}`, local reports only), a "copy brief" button per format, and a single footer CTA (see `cta.md`). Markdown, JSON (with `schema_version`) and CSV alongside.

Deferred: GitHub Action template and Pages, hook-card images, provider fallbacks, local mode, `run_scan` over MCP, `contribute`.
