---
title: "Open data"
description: "Download the weekly index and the hook library as JSON or CSV, free under CC BY 4.0."
---

The weekly index and the hook library are free to download and reuse under CC BY 4.0. No sign-up and no keys. Credit: "notafluke, https://github.com/ugcscale/notafluke".

## Downloads

| What | JSON | CSV |
| --- | --- | --- |
| Weekly index, newest week | [latest.json](/index/latest.json) | [latest.csv](/index/latest.csv) |
| Hook library: types and templates in English and Spanish | [hooks.json](/taxonomy/hooks.json) | [hooks.csv](/taxonomy/hooks.csv) |
| Formats | [formats.json](/taxonomy/formats.json) | |

Every past week stays at `/index/snapshots/YYYY-WNN.json` and is never rewritten. New weeks arrive by RSS: [feed.xml](/index/feed.xml).

## Open it in a spreadsheet

In Google Sheets, type this in cell A1:

```
=IMPORTDATA("https://notafluke.ugcscale.app/index/latest.csv")
```

In Excel, use Data, From Web, with the same address.

## Read it from code or an agent

```sh
curl -s https://notafluke.ugcscale.app/index/latest.json
```

An agent can read the same data through the MCP server: [For agents](/for-agents/).

## What a row says

Each row is a format and hook pair in one market that hit on 3 or more independent accounts. It is `validated` when those accounts promote 2 or more apps. Views, lift and followers come in ranges. There are never handles, video links, IDs or captions. How it is built: [Method](/method/).

## Add to it

Seen a hook or a format that works and is missing? [Propose it](https://github.com/ugcscale/notafluke/issues/new?template=propose-hook.yml) in a short form, no code needed, or edit `taxonomy/hooks.yaml` in a pull request ([Contribute](/contribute/)).
