# notafluke

One viral video is luck. Three is a format.

notafluke scores TikTok videos that promote consumer apps against each account's own baseline, then calls a format validated only when it repeats on 3+ independent accounts from 2+ apps. Accounts of one app that share an audio or a near-identical hook within 72 h count as one unit: one network, one vote.

Maintained by the team behind UGC Scale, a managed UGC agency for consumer apps ([details](#work-with-ugc-scale)). The CLI, the MCP server, the index and the playbook work without it. Code MIT, data CC BY 4.0.

We built notafluke because our own campaigns kept teaching us the same thing: one viral video says very little. To know whether a concept works we test 20 to 30 very similar videos across different creators, and only then move more volume to it. notafluke runs that check on public TikTok data, so anyone can see which formats repeated and which were luck.

## Quick start (no keys)

```bash
npx -y notafluke@0.1.1 demo                             # synthetic data, no network, under 60 s
claude mcp add notafluke -- npx -y notafluke@0.1.1 mcp  # 5 read-only tools: public index or your local scans
```

Claude Code plugin: `/plugin marketplace add ugcscale/notafluke`, then `/plugin install notafluke@notafluke`. Scanning your own niche uses your ScrapeCreators and OpenRouter keys and shows the cost first (`notafluke run "<keyword>" --dry-run`).

Cursor: add this to `.cursor/mcp.json` (or use Cursor Settings, then MCP, then Add new MCP server):

```json
{
  "mcpServers": {
    "notafluke": {
      "command": "npx",
      "args": ["-y", "notafluke@0.1.1", "mcp"]
    }
  }
}
```

VS Code: add this to `.vscode/mcp.json`:

```json
{
  "servers": {
    "notafluke": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "notafluke@0.1.1", "mcp"]
    }
  }
}
```

Both run the same read-only MCP server as the Claude Code command above, with no keys needed.

![notafluke demo on synthetic data: each video scored against its own account, then formats grouped and validated only on 3+ independent units from 2+ apps](docs/demo.gif)

## Ask your agent

- "Which TikTok formats for US apps are validated in the latest notafluke index, and on how many independent units?" (`notafluke_list_tiktok_formats`)
- "A slideshow for a habit app went viral on a small account. Is that format validated or still a candidate, and on how many independent units?" (`notafluke_get_format`)
- "Turn the slideshow_transformation format into a brief for real creators, in Spanish, for a budgeting app." (`notafluke_draft_creator_brief`)

## How it differs

Scoring a video against its own account's median is common ground: [ScrapeCreators' outlier-post-finder](https://github.com/ScrapeCreators/social-media-research-skills), [OpenOutlier](https://github.com/codelasak/openoutlier), [LazyReel](https://github.com/dylanpakd-cyber/lazyreel) and [OpenShortForm](https://github.com/Virlo-AI/openshortform) do it. Counting a format across accounts was published before us by [rossark-viral-scout](https://github.com/rossark0/rossark-viral-scout/tree/311f4d0), which ranks formats by how many apps use them ("more apps = less luck, more format"), and [viral-format-research](https://github.com/arrrtem22/viral-format-research/tree/04d684a), which keeps formats used by 3+ accounts. notafluke adds three things you can check: every format shows hits over independent units, misses included ("4 of 7 units"); `notafluke explain <format_id>` lists which accounts were merged and why; and the outlier bar adapts to how steady each account is (HookScore 0.3, z of 3 or more) instead of a fixed 2x. The no-key demo plus MCP layout follows DansUGC's [REM](https://github.com/dansugc/reverse-engineer-marketing). notafluke does not post, re-host videos or generate AI video.

## Commands

| Command | What it does | Keys |
| --- | --- | --- |
| `demo [--report <dir>]` | Runs the whole pipeline on synthetic data | none |
| `doctor` | Checks Node, keys and config without calling any provider | none |
| `init` | Saves your keys to `~/.config/notafluke/config.json` (mode 0600) | - |
| `run <keywords...> [--market US\|MX\|BR] [--max-usd 0.50] [--dry-run]` | Searches TikTok, fetches account history, scores, classifies and groups formats; writes a report | ScrapeCreators, OpenRouter |
| `explain <format_id>` | Lists a format's units, accounts and merge reasons | none |
| `export --derived [--out file]` | Writes aggregated patterns in the public index schema | none |
| `score --input <file>` | Scores videos you already have (JSON lines, a sheet CSV or the hooks page) | none |
| `mcp` | Starts the read-only MCP server on stdio | none |

Every paid run prints an estimate first, stops above `--max-usd` and asks before spending more than US$0.25. Classification goes through OpenRouter with `data_collection: "deny"` and `zdr: true` on every request.

## Method

1. **HookScore.** Each video is compared with its account's recent videos (up to 120 days, ads and pinned videos excluded) with a robust z-score, blended with a prior by follower count when the account has little history. Parameters are fixed and published in `cohorts/v0.json`; the full rule is in [docs/spec/hookscore.md](docs/spec/hookscore.md). On a null simulation of 20,000 accounts it flags 0.32% of videos that are not outliers, against 20.18% for "2x the median", and finds 88% of videos with 30 times the account's typical views ([RESULTS.md](RESULTS.md)).
2. **Classification.** A text pass for every candidate and a video pass only for app promos that came out as outliers or candidates, with labels from [taxonomy/](taxonomy/). Videos where someone may be under 18 are removed from every output.
3. **Independence.** Accounts of one app that share an audio or a near-identical hook within 72 h are one unit; across apps, the same author, or audio plus hook within 72 h, is one unit; the same file uploaded twice counts once.
4. **Validation.** A format is validated with an outlier on 3+ independent units from 2+ apps and (hits + 1) / (units + 10) >= 0.25. If every hit promotes one app it is shown as "x3, single app". Every format shows its denominator.

## Track record

No weekly index has been published yet. When it is, this section is generated from the public dumps. What the index is and is not: [DATA.md](DATA.md).

## Data and ToS

- Data comes only from documented third-party APIs called with your own keys. No logged-in scraping, cookies or proxies.
- Video is downloaded only from the URL the provider returns in the same run, only to classify it, and deleted right after. Nothing is re-hosted.
- Public outputs (the weekly index, `export --derived`, `--public` reports) hold aggregated patterns on 3+ independent units, with numbers in ranges: never video or user IDs, handles, URLs, captions, verbatim hooks or exact metrics. Rules: [docs/spec/data-rules.md](docs/spec/data-rules.md).

## Contributing

Ideas and questions go to [Discussions](https://github.com/ugcscale/notafluke/discussions); issues labeled [good first issue](https://github.com/ugcscale/notafluke/labels/good%20first%20issue) are a place to start. Issues and pull requests are welcome, signed off under the [DCO](https://developercertificate.org/) (`git commit -s`). Run `npm ci && npm test && npm run lint` before a PR. Never paste TikTok links or handles in issues; removals go by email ([PRIVACY.md](PRIVACY.md)). Specs of record live in [docs/spec/](docs/spec/); [AGENTS.md](AGENTS.md) has the short version for coding agents.

## Work with UGC Scale

Maintained by UGC Scale. Want this format filmed by real creators at scale? [ugcscale.app](https://ugcscale.app/notafluke?utm_source=notafluke&utm_medium=readme&utm_campaign=work-with-ugc-scale). Smaller budget: UGC Raid.
