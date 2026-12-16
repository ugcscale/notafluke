# HookScore 0.3

Status: spec for v0.x. Parameters are fixed and published in `cohorts/v0.json`. Calibrate only `a`, `b` and `s_prior` with the maintainers' export, and publish only those numbers.

## What it means (README wording)

notafluke compares each video with what its account usually gets: the median of its last 20 videos, blended with what is typical for an account of that size when the history is short. A video is an outlier when it beats that baseline by a margin that depends on how steady the account is: about 4x for a very steady account, about 12x for a typical one, 20x or more for a new one. You see it as "37x normal". With fewer than 3 previous videos it is only a candidate.

## Parameters (`cohorts/v0.json`)

```
a = 1.2
b = 0.5
s_prior = 0.45
s_floor = 0.2
s_ceil = 1.0
k0 = 3
ks = 5
T = 3
min_views = { US: 20000, MX: 10000, BR: 10000, unknown: 20000 }
beta priors: share (8, 1992), save (8, 1992), comment (4, 1996)
```

## Algorithm

```
history H: up to 20 videos by the same author published BEFORE the candidate,
           within 120 days, at least 72 h old, excluding pinned, ads and sponsored,
           same kind (video or slideshow) if there are 3 or more of that kind

x  = log10(V + 1)
H  = sorted(log10(h + 1) for h in history views)
n  = |H|
F0 = author followers the first time the candidate was seen (null -> 0)

prior = a + b * log10(F0 + 1000)
w     = n / (n + k0)
base  = n > 0 ? w * median(H) + (1 - w) * prior : prior

ws    = max(n - 1, 0) / (max(n - 1, 0) + ks)
sH    = n >= 2 ? max(1.4826 * MAD(H), s_floor) : s_prior
scale = clamp(sqrt(ws * sH^2 + (1 - ws) * s_prior^2), s_floor, s_ceil)

z        = round4(clamp((x - base) / scale, -4, 10))     # HookScore
multiple = (V + 1) / 10^base                             # shown as "N x normal"

quality (separate column, never part of the decision):
  for r in (share, save, comment):
    rate_beta = (count_r + alpha_r) / (V + alpha_r + beta_r)
    q_r = clamp(log2(rate_beta / mean_beta_r), -2, 2)
  quality = 0.5 * q_share + 0.3 * q_save + 0.2 * q_comment
  if saves are missing, renormalize weights over available signals

status:
  any count > V           -> anomaly
  age < 24 h              -> too_early
  V < min_views[market]   -> below_floor
  z >= T                  -> n >= 3 ? outlier : candidate
  otherwise               -> normal
  provisional = age < 72 h (re-score with the next snapshot)

scorer_version = "0.3.0+" + sha256(canonical cohort JSON)[0..8]
```

`src/score` is pure: no `node:` imports, no `Date.now`, no `Math.random`. Age is passed in.

## Tests (all must pass)

1. median and MAD for even, odd and single-element arrays; empty input throws
2. n = 0 gives a finite z and is never `outlier`
3. identical history gives scale >= 0.2
4. history in the prior: |delta z| <= 0.35 between n and n + 1 (every previous video sits at the prior level; checked for lifts of 0.6, 1 and 1.5 in log10 and n from 0 to 20)
5. 80k views with 4 vs 5 previous videos of 500 views: difference < 0.5
6. fast-check: more views never lowers z
7. every outlier has multiple >= 3.98
8. null followers gives a finite result
9. V = 0 is never outlier
10. count > V gives `anomaly`
11. `too_early` and `provisional` boundaries
12. market floors
13. determinism, and changing the cohort changes `scorer_version`
14. null simulation with a fixed seed and no floor: false positives <= 1.5%; a 30x video with n = 10 is detected >= 85% of the time ("30x" means 30 times the account's true typical views; the assumptions are listed in `RESULTS.md`). The same simulation reports the false positive rate of common fixed rules (2x and 3x the median, 100x views over followers, 10x with 50k views) and writes the table to `RESULTS.md`, naming rules, not products
15. golden output of the demo dataset

## CLI

- `notafluke score --stdin` reads JSON lines of `ScoreInput` and writes `ScoreResult`
- `notafluke score --input <file> --source sheet-csv --offline` maps the columns of the maintainers' sheet exports (Base Tiktok, Hooks) to `ScoreInput` without network, and `--source hooks-page` reads the public page ugcscale.app/hooks
- Sheet and hooks-page rows have no account history or followers, so they score against the size prior only and are at most `candidate`; rows that repeat a video ID are merged
- `notafluke score --explain <id>` prints base, scale, z, multiple and status in plain words

`ScoreInput` and `ScoreResult` are exported from `notafluke/core` so the maintainers' weekly job and a future hub compute exactly the same numbers.
