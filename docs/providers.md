# Data providers

Measured, not copied from marketing pages. Update this file whenever a provider changes.

## ScrapeCreators (default)

Recorded on 2026-12-16 with `npm run record` (query "habit tracker app", US), 7 credits in total. Raw responses stay in `fixtures/raw/` (gitignored); `npm run anonymize` turns them into the synthetic contract fixtures in `fixtures/scrapecreators/`.

| Endpoint | Path | Credits per call | Items per page | Latency seen |
| --- | --- | --- | --- | --- |
| Keyword search | `GET /v1/tiktok/search/keyword` | 1 | 30 | 4.4 s |
| Top search | `GET /v1/tiktok/search/top` | 1 | 30 | 3.9 s |
| Profile videos | `GET /v3/tiktok/profile/videos` | 1 (empty pages too) | 9 to 10 | 3.4 to 6.7 s |
| Credit balance | `GET /v1/account/credit-balance` | 0 | | 0.2 to 0.8 s |

Credits charged matched the balance difference (9,572 before, 9,567 after the first 5 calls).

Findings that shape the adapter:

- `trim=true` drops `music` and `is_top` from keyword search and profile videos, and both are needed (independence rule, pinned videos). The adapter sends `trim=false`: same credit, larger pages (about 2.3 MB for 30 keyword results)
- `music.id` comes back rounded past 2^53; `music.id_str` and `music.mid` are exact. The normalizer reads `id_str`, then `mid`
- `create_time` is Unix seconds in keyword search and profile videos, an ISO string in top search
- Keyword search wraps each video in `search_item_list[].aweme_info`; top search returns `items[]` with `id`; profile videos return `aweme_list[]` with `has_more` and `max_cursor`
- Slideshows: `image_post_info` present or `aweme_type` 150
- `video.duration` is in milliseconds
- The item `region` is the creator's region (seen: US, AU, TH for a US-region query), so it is a market signal; the `region` request parameter only moves the proxy

USD per credit depends on the user's plan. The estimate uses US$0.002 per credit by default (`usdPerCredit`).
