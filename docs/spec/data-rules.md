# Data rules and the public index

Not legal advice. These rules are enforced in code and CI.

## What can be public

Only aggregated patterns, never videos. A pattern row can contain:

- format id and hook type (from the taxonomy)
- app category, market (US, MX, BR or LATAM), ISO week
- app name only for apps that are not on the removal list, as a business, never a person
- hook template of up to 15 words that does not copy any source hook
- views, lift and followers in fixed ranges
- number of independent accounts validating it (3, 4, 5 to 9, 10+) and number of apps
- `provenance`, `verification`, `sources` counts and `discovered_by: null`

Never public: TikTok video or user IDs, handles, URLs, captions, verbatim hooks, transcripts, exact metrics, hashes or HMACs of identifiers, anything from a video flagged `apparent_minor`. Patterns with fewer than 3 independent accounts are not published.

## Dump

- Path: `data/snapshots/YYYY-WW.json`, schema `index-0.1.0` (zod strict in `src/index/schema.ts`, JSON Schema generated to `data/schema/`)
- Built weekly by the maintainers: a cron job on their server reads the new rows of the public page ugcscale.app/hooks, recent app posts from the UGC Formats public API, a rotating set of TikTok keyword searches (private keyword list, ScrapeCreators, 1 credit each) and TikTok searches for apps climbing the Apple top free charts (US, MX, BR), fetches each account's history with ScrapeCreators, runs this same core (`score --input`, `export --dump`) and opens a PR. The PR is merged by hand for the first 4 weeks
- Only the maintainers' bot may change `data/snapshots/`. `npm pack` never includes `data/`
- `DATA.md` explains that a missing app means nothing (so absence does not reveal anything)

## Removal list

- Optional private list (never in the repo) of apps that asked to be removed, passed as `NOTAFLUKE_EXCLUSIONS_JSON` or a file path. Matches by store ID and normalized alias without accents
- When the list is set, `export --dump` drops every match and CI repeats the check with the list as a secret. Without a list nothing is dropped

## Guards

`check-public` fails on: `tiktok.com`, `@handle` patterns, digit runs of 15 or more, emails, exact metrics outside ranges, cells under 3 accounts. A planted handle, URL or ID in a fixture must break the build.

## Re-identification check

`scripts/reid-sample.ts --seed <week>` picks 10 rows deterministically. A maintainer spends 15 minutes trying to reach a specific video or account from them. If they can, the dump does not ship. Done on the first two dumps and then monthly.

## Requests and removals

Removal requests go by email (address in `PRIVACY.md`), never through public issues, and are handled within 72 h. Issue forms never ask for URLs: people suggest keywords or categories, and the maintainers' scans pick them up.

## Licenses

Code MIT. Docs and data CC BY 4.0. Presets CC0. DCO sign-off. Credit through all-contributors.

## Later (only if triggered)

A community hub (Cloudflare Workers Free + D1 as an inbox, processing on the maintainers' server, verification by contributor redundancy and paid re-fetch only on validation, under US$1.50 per month, inside the project's total cap of US$5 per month) is decided at the first checkpoint after launch. Do not build it unless a task says so. Keep schemas compatible: `schema_version`, stable `format_id`, `provenance` and `discovered_by` already exist for it.
