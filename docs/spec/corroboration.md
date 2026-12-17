# Corroboration and data sources

Status: store snapshots start before v0.1 (the history cannot be recovered later); the score ships in v1.0.

## Corroboration Score (CS)

CS is reported next to HookScore and never feeds it or the "validated" flag. HookScore asks whether videos beat their own accounts. CS asks whether anything outside that TikTok cluster agrees.

CS counts, from 0 to 3, independent external signals observed after t0, the date of the format's third qualifying unit. Each signal is stored with its evidence.

1. Cross-platform adoption: a Reels or Shorts post using the format, from an account outside the TikTok units' creators and networks, above that account's median views, within 14 days. A repost by the same creator is an echo and does not count. Not finding one proves nothing (Reels search is best effort).
2. Store echo: within 72 h of t0, the promoted app's Top 100 rank or iOS rating-count growth exceeds its own 28-day baseline by z >= 2 and beats the app's placebo windows (random 72 h windows of the same app). Marked `confounded` if a new app version or new ads start in the window. The placebo false positive rate is published.
3. Paid adoption (after v1.0): the advertiser starts an ad matching the format's hook within 30 days of t0, from the official Meta Ad Library API.

A signal that cannot be measured is `n/a`, never 0. Comment intent ("what app is this") is shown as a descriptor and is not scored, because many hooks hide the app name on purpose. CS measures agreement, not causation, and the README says so.

## Sources

| Source | Use | Access | When |
| --- | --- | --- | --- |
| TikTok via ScrapeCreators | core | user's key | v0.x |
| UGC Formats public API (ugcformats.com) | seeds for the weekly index: which TikTok posts of app brands to start from | free, no key, signed out (24 results a query), one request every 3 s; their terms of 2026-11-28 ask to use the API and to link back when results are shown | v0.1.1 |
| TikTok keyword search via ScrapeCreators | seeds for the weekly index: a rotating set from a private keyword list (English, Spanish, Portuguese; proxy US, MX, BR), organic posts only, one per new account | maintainers' key, 1 credit a keyword | v0.1.1 |
| Apple RSS top free (US, MX, BR) plus TikTok search by app name | seeds for the weekly index: apps that climbed 10+ places in a week (from the store snapshots) or rotate through ranks 21 to 100, searched by name from their country; only captions that name the app are kept; apps on the removal list are never searched | Apple: official public JSON; search: maintainers' key, 1 credit an app | v0.1.1 |
| Apple RSS top free and top paid (US, MX, BR) | store echo | official public JSON, twice a day | snapshots before launch |
| iTunes Lookup `userRatingCount` | store echo for apps outside the top 100 | official API, about 20 calls per minute | snapshots before launch |
| Instagram Reels via ScrapeCreators | cross-platform | user's key, about 3 credits per format | v1.0 |
| YouTube Shorts | cross-platform | official YouTube Data API | v1.0 |
| TikTok comments via ScrapeCreators | intent descriptor | user's key, CLI only | v1.0 |
| Meta Ad Library API | paid adoption | official, identity verification | after v1.0 |

UGC Formats is used only to pick which posts to start from: their tags, breakdowns and transcripts are never stored or republished, no account or session is used, and the index credits them with a link. Never in code: libraries whose terms forbid scraping, automated access or AI agents (darkugc, Virlo pages), Google Play charts (blocked in robots.txt), Reddit, TikTok Commercial Content API (EU research only), third-party scrapers of the TikTok ad library. Considered and left out for relevance: the TikTok popular videos feed (not limited to apps). Each week's sources and notes are published at /updates/. Linking to their public pages is fine. No logged-in scraping, no cookies, no anti-bot circumvention. Store only numbers, never icons or screenshots. Comments are processed in memory; only counts per format are kept.

## Store snapshots (before launch)

A cron on the maintainers' server saves Apple top free and top paid for US, MX and BR twice a day, and iTunes Lookup for a watchlist built from the app names in the maintainers' sheets, as versioned JSON in the private folder. No UI and no score yet; the point is to start the series. The watchlist is private.

## Budget

Reels about US$0.24 per month inside the index line. Shorts, Apple and Lookup US$0. Comments run only in the CLI with the user's key.

## Policy page

`docs/data-sources.md` lists every source, what is stored, retention, and how to opt out, following the CNIL guidance on scraping and legitimate interest.
