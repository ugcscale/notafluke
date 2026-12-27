# Support

Thanks for using notafluke. This page explains where to look first and what to include when you need help.

## Start here

- For the quick start, commands and method, see the [README](README.md).
- For the scoring rule in full, see the [HookScore specification](docs/spec/hookscore.md).
- For what the public index contains and how it is licensed, see [DATA.md](DATA.md).
- For privacy details, see [PRIVACY.md](PRIVACY.md).
- To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md).

## Before opening an issue

1. Run the no key demo first. It uses synthetic data and no network, so it separates an installation problem from a provider or data problem.
2. Run `notafluke doctor` and include its output. It checks Node, keys and configuration without calling a provider.
3. For a paid scan, use `--dry-run` first and note the estimate and the `--max-usd` limit you set.
4. For a format that looks wrongly validated or wrongly rejected, run `notafluke explain <format_id>` and include the units, accounts and merge reasons it prints.
5. Search the open and closed issues for the same command, format or error message.
6. Never paste a ScrapeCreators or OpenRouter key, or the contents of your notafluke configuration file, into an issue.

## What to include

- The notafluke version, your operating system and your Node.js version.
- The exact command you ran, with keys and private keywords removed.
- Whether you used the CLI, the MCP server or the Claude Code plugin, and the client name if relevant.
- For a scan, the market, the dry run estimate and whether the run stopped at a spending limit.
- For a scoring question, the format identifier and the `explain` output, plus the denominator the report shows.
- What you expected, what happened instead and the smallest input or report excerpt that shows it.

## Data and scoring disputes

A format is validated only when it repeats on at least three independent units from at least two apps. Accounts of one app that share an audio or a near identical hook within 72 hours count as one unit. If you think a unit was merged or split incorrectly, include the evidence for that specific merge decision rather than only the final verdict.
