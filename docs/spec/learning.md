# Learning loops

Status: spec for v0.x and v1.0. No telemetry, no reinforcement learning. notafluke only reads public data and never sees what users do with its output, so it cannot learn from rewards. What improves the method is empirical Bayes, supervised calibration on the maintainers' own data, and a public track record of forecasts. Loop A is private; B, C and D live in this repo.

## Wording (README, docs, posts)

Allowed: "HookScore is a fixed, published formula. Three prior parameters are fit by empirical Bayes on the maintainers' data and versioned in `cohorts/`." "The classifier is an LLM with a frozen, versioned prompt, checked against hand-labeled videos (Wilson intervals in RESULTS.md)." From v1.0: "Format validation uses a Beta-Binomial posterior, refit weekly."

Never: "self-improving", "learns what goes viral", "RL-powered", "predicts virality", "gets smarter with every scan".

## Loop A: maintainers' campaigns (private)

Lives in `~/notafluke-private/loop/`, never in this repo. It ingests the maintainers' campaign sheets through `score --input --source sheet-csv --offline` and may only propose `a`, `b` and `s_prior` in a new `cohorts/vN.json`, at most quarterly, with the number of accounts and the fit date. A fit is accepted only if, on held-out accounts, the share of z >= 3 differs by at most 0.5 points between n <= 2 and n >= 10, and test 14 of `hookscore.md` passes. It never targets the number of validated formats. Campaign data never enters this repo; only the three numbers and how they were fit.

Reward, private only: phase 1 (finding hooks) counts a hit when `multiple >= 2` at 7 days, binary; phase 2 (conversion) uses unique intent comments per 1,000 views at 14 days, or link clicks or installs when available. A local Thompson sampling planner may suggest which formats to test next; it suggests, a person decides.

## Validation prior (v1.0)

The fixed Beta(1, 9) behind `(hits + 1) / (n + 10) >= 0.25` is replaced by an empirical-Bayes Beta per (category, market), pooling small cells, refit weekly and versioned in the cohort. Each validated row shows the posterior probability that its hit rate exceeds 0.25. If fewer than 30 formats inform a cell, the fixed prior stays.

## Loop B: sealed calls (public)

Each weekly dump t issues one forecast with one item per pattern row `validated` in it, never picked by hand.

Event: the pattern (format_id, hook_type, market) appears as `validated` with `new_units >= 1` in at least one dump of weeks t+1 to t+4.

    forecast-0.1.0 {
      issued_week, issued_at, scorer_version, forecaster_version,
      window: [t+1, t+4], reveal_week: t+5,
      items: [{ pattern_key, units_bucket, p, p_base }],
      nonce   # 32 random bytes, hex
    }

Forecaster v0: `p = (k_b + 10 * p0_b) / (n_b + 10)`, where b is the units bucket (3, 4, 5-9, 10+), k_b and n_b count YES and resolved items revealed earlier, and p0 = 0.35, 0.45, 0.60, 0.70. Add 0.10 if the pattern had new units in the last 2 weeks; subtract 0.10 if its units bucket rose while its views bucket fell. Clamp to [0.05, 0.95], round to 0.05. `p_base` is the YES share of items resolved earlier (0.5 until 20 exist). Formula changes bump `forecaster_version`.

Seal: SHA-256 of the canonical JSON (sorted keys, no whitespace, nonce included), written to `data/forecasts/ledger.json`, the dump header (`forecast_sha256`) and the weekly PR body, and stamped with OpenTimestamps. The plaintext stays private until `reveal_week`, then goes to `data/forecasts/YYYY-WW.json` with outcomes.

Scoring: Brier `(p - o)^2` per item; mean Brier for `p` and `p_base`, skill `1 - BS / BS_base`, n and a 90% bootstrap interval with a fixed seed. An unrevealed forecast scores 1 for every validated row of its dump. A reliability diagram (5 bins, Wilson intervals) is published from 50 resolved items. Items whose window spans a `scorer_version` change are flagged `scorer_changed`.

Resolution reads only public dumps; `notafluke forecast verify <week>` reproduces hash and score. `index-0.2.0` adds `new_units` (0, 1, 2+) per row. The README gets a generated "Track record" section after "Method". No CTA there. The first seals come from the dump of week 04 (25/1/2027); reveals start in March 2027, and the launch prediction is folded into the week 06 forecast.

`notafluke seal <file>` lets anyone seal their own predictions with the same format.

## Fluke rate (v0.x)

Fluke rate: the share of outlier videos (z >= 3) whose format did not reach 3 independent units within the next 28 days. Computed from the first scan (history covers 120 days) and printed in the report header and in each dump. It is the headline number of every index edition.

## Loop C: community outcome reports (opt-in, v1.0)

Issue form `outcome-report.yml`, one report per format and month: `format_id`, `hook_type`, `market`, `app_category`, `followers_bucket`, `usual_views_bucket`, `month` (YYYY-MM), `videos_posted` (1-50), `videos_hit` (views at 7 days 2+ buckets above usual), `creator_type`, `paid_disclosure`, and two confirmations (filmed from scratch by a real person; CC BY 4.0). No URL, handle, app name or exact date. A workflow parses with zod, redacts links and handles, labels accepted, pending (account under 90 days) or rejected, and closes the issue. `data/community/YYYY-WW.json` is rebuilt weekly. A (format, market) cell needs 10+ reports from 5+ accounts, none above 30%, at most 3 per account, format and month. It is labeled "self-reported, unverified" and never changes validation, HookScore or loop B.

## Loop D: classifier prompts (offline, later)

Labels stay private. Prompt optimization (for example DSPy GEPA) starts only with 300 or more labeled videos, optimizes instructions only (no real examples), is capped at US$0.60 per run and at most monthly. The test split is frozen and never seen by the optimizer. A candidate ships only if, on the test split, it does not lose on McNemar for format and hook type, `apparent_minor` recall does not drop, tokens grow at most 20%, it passes `check-public` and shares no 6-word sequence with any training hook.

## Budget

Loop A comments sampling up to US$0.30 per month inside the index line; loop B and C US$0; loop D up to US$0.60 per run inside the hub line while there is no hub, quarterly if there is one. The total stays inside the project's US$5 per month.
