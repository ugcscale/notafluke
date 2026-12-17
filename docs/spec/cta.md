# Commercial links

The project is maintained by the team behind UGC Scale. The affiliation is declared in the first lines of the README and in the playbook's About page. The tool works fully without UGC Scale.

## The only commercial link

- Destination: `https://ugcscale.app/how-it-works` until `https://ugcscale.app/notafluke` exists; then switch `DEFAULT_CTA` and the README link. The landing routes larger budgets to UGC Scale and small budgets to UGC Raid
- UTMs, lowercase: `utm_source=notafluke`, `utm_medium=report|readme|playbook|digest`, `utm_campaign=<feature or page>`, `utm_content=<format id or language>`
- Built by `buildCtaUrl(medium, campaign, content)` in `src/core/cta.ts`. Destination and UTMs are configurable

## Where it appears

- HTML report footer, one box: "Maintained by UGC Scale. Want this format filmed by real creators at scale? ugcscale.app. Smaller budget: UGC Raid". UGC Raid is plain text, never a link, outside the landing
- README, only inside the final section "Work with UGC Scale"
- Playbook: the `<Cta>` component on brief-and-creators, at the end of format pages, on About and in the footer. Not on start-here, method or the rules page
- The digest email

## Where it never appears

Terminal output, MCP tool outputs (including `playbook_md` from `notafluke_get_format`), JSON/CSV exports, the public dump, install or postinstall scripts, error messages.

The closing line of `run` that points to the GitHub Discussion "I want to contribute scans" is not a CTA: it links only to the repo, never to ugcscale.app or UGC Raid, and `--quiet` hides it. The terminal CTA test must allow it.

## Switches and checks

- `--no-cta` removes it from reports; with the flag, the string "ugcscale" does not appear in the output
- CI fails if any link to ugcscale.app lacks UTMs, if any link to ugcraid.com appears outside the landing, if `utm_` appears in the README outside the "Work with UGC Scale" section, or if the terminal or MCP output contains a CTA
- No telemetry. Attribution comes only from UTMs on the destination site
