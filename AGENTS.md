# AGENTS.md

notafluke: CLI, MCP server (5 read-only tools), Claude Code skill and plugin, playbook and weekly public index of TikTok formats for consumer apps. TypeScript, ESM, Node >= 22.13.

## Where things live

- `src/core/`, `src/score/`: pure code (no `node:` imports, no `Date.now`, no `Math.random`)
- `src/mcp/`: tool names, descriptions and server instructions are generated from `docs/spec/discovery.md`
- `taxonomy/*.yaml`: single source of truth for formats and hooks
- `docs/spec/`: read the matching spec before changing behavior, and update it in the same PR

## Verify

npm ci && npm test && npm run lint && npm run build && npm run check-public
claude plugin validate --strict

## Rules

1. Keys only from env or `~/.config/notafluke/config.json`. Never commit secrets
2. Tests never touch the network; fixtures are synthetic (`nf_test_`, `nf_demo_` handles)
3. Public outputs are aggregated patterns on 3+ accounts and pass `publicView()` and `check-public`
4. No telemetry. No links to ugcscale.app in terminal, MCP or exports
5. Metadata describes only what the code does: no superlatives, no instructions aimed at models, no competitor names in tool descriptions. Renaming a tool or editing a description means rerunning the trigger eval
6. Nothing that teaches posting volume per account, reposting or avoiding detection
7. No `npm publish`, tags, releases or deploys without the maintainer's explicit yes for that step
8. No em dashes or AI filler words; Vale runs in CI

## Pull requests from agents

One task per branch and PR; only the maintainers, or Claude Code working for them, merge to `main`. Say which agent and model wrote the change and list the commands you ran.
