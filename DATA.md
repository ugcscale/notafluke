# The notafluke index

A weekly, public list of TikTok formats for consumer apps that repeated on 3 or more independent accounts. Files: `data/snapshots/YYYY-WNN.json` (one per week) and `data/latest.json`, schema `data/schema/index-0.1.0.json`. License CC BY 4.0.

## What a row says

A row is a pattern, never a video: a format and hook type from [taxonomy/](taxonomy/), a market, how many independent units hit (3, 4, 5 to 9, 10+) out of how many tried, how many apps, and views, lift and followers in ranges. `validated` means hits on 3+ units from 2+ apps; `single_app` means 3+ hits all for one app.

## Where it comes from

Each week the maintainers read the new rows of the public page ugcscale.app/hooks (TikTok videos that promote consumer apps), recent app posts listed by [UGC Formats](https://www.ugcformats.com) through its public API, the results of a rotating set of TikTok keyword searches in English, Spanish and Portuguese, and posts that name apps climbing the Apple top free charts in the US, Mexico and Brazil, fetch each account's recent history through ScrapeCreators, score every video against its own account (HookScore), classify it and group the formats with the same code as `notafluke run`. Patterns under 3 independent units are not published.

## What it does not say

- **A missing app means nothing.** The source page is a curated sample, apps can ask to be removed, and most formats never reach 3 units in a week. An app that is not in the index is not "failing".
- It is not a ranking of apps or creators and holds no handles, links, video IDs, captions, verbatim hooks or exact numbers.
- A validated format worked for others; it is not a promise of views for you.

## Removals

Email, never an issue: see [PRIVACY.md](PRIVACY.md). Handled within 72 h, and the app is left out of every later dump.
