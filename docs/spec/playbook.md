# The notafluke playbook (site/)

An open playbook of organic TikTok and UGC for consumer apps, in English and Spanish, built with Starlight. It is not the Show HN (HN does not accept reading material); it is the project's front door for people who will never run the CLI.

## Launch pages

| Page | Content | Written by |
|---|---|---|
| start-here | Who this is for and when it is not worth it | maintainer dictation |
| method | Two phases (find hooks by views, then convert), with "not a fluke" inside | maintainer dictation |
| formats, hooks | Tables generated from `taxonomy/*.yaml` and the latest snapshot | generated |
| one format page | The format with the most validating accounts in the seed | maintainer dictation |
| brief-and-creators | A brief template and the options to get it filmed (yourself, TikTok One, UGC Scale, UGC Raid), with the CTA | maintainer dictation |
| play-by-the-rules | Quotes from TikTok's integrity and content disclosure policies with link and date | generated quotes, maintainer intro |
| about | Who maintains this and what they sell, seed criteria and n, licenses. Describes UGC Scale without copying the site's "account setup and warm-up" wording | maintainer, 3 sentences, rest generated |
| contribute | Generated from CONTRIBUTING.md | generated |

More format pages, glossary, FAQ and Portuguese come in v1.0 only if the playbook brings 15% of visits or 3 external PRs in the first month.

## Format page template

Frontmatter validated with zod: `id` equal to the taxonomy id, `status`, `evidence` level (A validated in the index, B public source, C practitioner experience), `lastReviewed`. Body: one-sentence definition, status, when it works, beats with seconds, 3 hook templates, a 5-line brief, examples described in words (no embeds, no links to small accounts), the live data block, mistakes, risks, contributors.

## Live data

The build reads `data/snapshots/` and writes static numbers into the HTML with the week and attribution. Only cells with 3 or more accounts. Without a snapshot, "no data yet" and the build still passes. No client-side JavaScript for data.

## Voice rules

- Every page comes from a dictation (`.dictation/`, gitignored). Claude Code removes filler, fixes grammar, converts Rioplatense "vos" to neutral "tú", orders the content, and adds no data, examples, adjectives or closing lines
- `trace-check`: at least 70% of word trigrams in a page must come from its dictation
- English is a literal translation that the maintainer reads aloud and edits
- Max 700 words per page, opening with 2 or 3 sentences that answer the page's question
- Numbers carry n, date and source, or are marked as our experience (C). No rules built on vendor numbers
- Vale blocks em dashes, the usual AI words, "not just X but Y", exclamation marks and emojis
- Missing text is `TODO(maintainer)`. A `docs-v1` tag fails if any TODO remains

## Integrity rules (what the public playbook may say)

May: method, formats, hooks, briefs, metrics; asking that every video is filmed from scratch by a real person on their own account with commercial disclosure on; volume expressed as videos per format across different creators.

May not: posts per day or per account, hours between videos, accounts per campaign, account creation or warm-up, devices or IPs, reposting the same file, seeded comments, pods, fake incentives. CI rule `rules-guard` flags numbers near "per day" or "per account".

## Tooling

- Astro with `@astrojs/starlight` pinned, Pagefind, `starlight-llms-txt` for llms.txt and llms-full.txt, AGENTS.md
- `en` at the root and `es/`. Portuguese (`pt-br/`) is partial: a page there needs its English page, and the rest fall back to English
- Deploy to GitHub Pages
- CI on PR: check-taxonomy, Vale, rules-guard, cta-check, en/es parity, link check, trace-check. On main: grep against the removal-list secret when it is set
- CONTRIBUTING with PR templates (playbook page, preset, translation, fix), issue forms without URLs, `.all-contributorsrc`
- MCP integration: `notafluke_get_format` returns `playbook_md`, `canonical_url` and license; `notafluke_search_ugc_playbook` searches the packaged markdown
