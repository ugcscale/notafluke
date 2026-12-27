# Frequently asked questions

## Can I try notafluke without API keys?

Yes. Clone the repository, run `npm install`, then run `npx tsx src/cli.ts demo`. The demo uses bundled fixtures and prints a validated format with no keys and no network calls.

## What does validated mean here?

A format counts as validated only when it beats each account baseline and repeats on at least three independent accounts across at least two apps. Accounts in one creator network count as one vote, so a single network cannot validate a format by itself.

## When do I need paid keys?

A live run needs your own Apify and model keys, and you should set a spend cap before starting one. Start with the demo or the read only MCP server if you only want to inspect the weekly index.

## Is the MCP server read only?

Yes. The hosted MCP server is for querying the published index. It does not run paid collection jobs or change repository data.

## What data is published?

The index publishes aggregate format evidence, not creator handles or raw posts. Read `PRIVACY.md` and `DATA.md` before reusing the data. Code is MIT licensed and the data is CC BY 4.0, so keep the required attribution when you republish it.

## How do I contribute?

Read `CONTRIBUTING.md` first, keep each pull request to one change, and include the command you ran to verify it. Remove API keys and account identifiers from logs before sharing them.
