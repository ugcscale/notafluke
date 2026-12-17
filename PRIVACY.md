# Privacy

## What the CLI keeps

`notafluke run` keeps a SQLite file on your machine (`~/.notafluke/notafluke.sqlite`) with the videos it read: IDs, handles and metrics, for your own analysis. Nothing is sent anywhere except the API calls you pay for with your own keys (ScrapeCreators, and OpenRouter with `data_collection: "deny"` and `zdr: true`). Videos are downloaded only to classify them and deleted right after. There is no telemetry.

## What the public index keeps

Only aggregated patterns on 3 or more independent accounts, with numbers in ranges: never video or user IDs, handles, URLs, captions, verbatim hooks or exact metrics. Videos where someone may be under 18 are removed from every output. Rules: [docs/spec/data-rules.md](docs/spec/data-rules.md).

## What the playbook site counts

The playbook at notafluke.ugcscale.app counts page views with Cloudflare Web Analytics, which sets no cookies and does not track you across sites. The CLI and the MCP server send nothing.

## Removal requests

Write to hi@ugcscale.app with the subject "notafluke removal" and the app or the account you want left out. Please do not open a public issue. We usually answer within 72 hours; the app or account is dropped from every later dump and from `data/latest.json`.
