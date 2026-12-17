---
title: "Contribute"
description: "How to add a fix, a format, a playbook page or a translation."
---

Thanks for helping. Everything here is open: code under MIT, docs and data under CC BY 4.0.

## Ground rules

- Sign off every commit (`git commit -s`): the [Developer Certificate of Origin](https://developercertificate.org/).
- Never add TikTok links, handles, video IDs, real captions or API keys to code, fixtures, docs or issues. Fixtures are synthetic.
- Removals of an app or account go by email ([PRIVACY.md](https://github.com/ugcscale/notafluke/blob/main/PRIVACY.md)), never through an issue.

## Propose a hook without code

Seen a hook or a format that works and the taxonomy is missing? Use the [propose form](https://github.com/ugcscale/notafluke/issues/new?template=propose-hook.yml): describe it in words and give one to three templates with [SLOTS]. The maintainers check it against the weekly scans, and it goes in when it shows up on 3 or more independent accounts from 2 or more apps. Accepted proposals are credited in the README.

To add one yourself, edit `taxonomy/hooks.yaml` (or `formats.yaml`) with an English and a Spanish template, run `npm run check-taxonomy` and open a pull request.

## Kinds of pull request

| Kind | Where | What we check |
| --- | --- | --- |
| Fix in the CLI or MCP server | `src/`, `test/` | `npm ci && npm test && npm run lint` |
| Format or hook in the taxonomy | `taxonomy/*.yaml` | `npm run check-taxonomy`; a new format needs 3+ accounts from 2+ apps that use it |
| Playbook page | `site/src/content/docs/` (English) and `site/src/content/docs/es/` (Spanish) | `cd site && npm ci && npm run check && npm run build` |
| Translation | the `es/` twin of a page | same structure and headings as the English page |

## Playbook pages

- Every page exists in English and Spanish with the same file name.
- Up to 700 words. Open with 2 or 3 sentences that answer the page's question.
- Numbers carry n, date and source, or say they come from our own experience.
- The playbook never gives posts per day or per account, hours between videos, accounts per campaign, account warm-up, devices, reposting the same file or seeded comments. CI flags numbers near "per day" or "per account".
- Missing text is written `TODO(maintainer)`.

## Development

```bash
npm ci
npm test
npm run lint
npx notafluke demo   # after npm run build
```

Specs of record are in [docs/spec/](https://github.com/ugcscale/notafluke/blob/main/docs/spec/). [AGENTS.md](https://github.com/ugcscale/notafluke/blob/main/AGENTS.md) is the short version for coding agents.
