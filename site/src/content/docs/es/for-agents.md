---
title: "Para agentes"
description: "Cómo instala notafluke un agente de IA, qué herramientas recibe, dónde están los datos y qué no hace."
---

Find TikTok formats for consumer apps that beat each account's own baseline and repeat on 3+ independent accounts from 2+ apps (one network, one vote).

## Instalación

Servidor MCP por stdio, siempre con versión fija:

```sh
npx -y notafluke@0.1.1 mcp
```

Plugin de Claude Code: `/plugin marketplace add ugcscale/notafluke` y después `/plugin install notafluke@notafluke`. El índice no necesita keys. Los escaneos nuevos usan las keys propias del usuario (`SCRAPECREATORS_API_KEY` y `OPENROUTER_API_KEY`) y muestran el costo estimado antes.

## Instrucciones del servidor

Los agentes leen estos textos en inglés, tal como los devuelve el servidor.

Use for questions about which TikTok formats, hooks or UGC styles work for a consumer app or app category, whether a viral app video is a fluke or a repeatable format, or a creator brief from a proven format. Not for posting, downloading or generating video, or TikTok Ads metrics. A format is validated only when it beat each account's own baseline on 3+ independent accounts from 2+ apps; same-app accounts sharing audio or a near-identical hook within 72 h count as one, and so do accounts of the same author across apps. Data: a dated public weekly index (CC BY 4.0) or the user's local scans. Markets: US, Mexico, Brazil. Read-only.

## Herramientas

Las cinco son de solo lectura.

### `notafluke_list_tiktok_formats`

List TikTok formats. List TikTok video formats and hook types that promoted consumer apps and beat their accounts' usual views. Use when the user asks which formats, hooks or UGC styles work for an app, an app category or a market. Status: validated (outlier on 3+ independent accounts from 2+ apps), single_app (3+ accounts, one app) or candidate. Filters: source (index or local scans), market (US, MX, BR), category, status. Returns summaries with format_id and hits over independent units, paginated. Index results have no handles or video links

### `notafluke_get_format`

Get a TikTok format. Get one TikTok format by format_id: how it works, its hook pattern, examples described in words, evidence in ranges (independent units, apps, markets, weeks seen), which accounts were merged and why, the playbook text, canonical URL and license. Use after notafluke_list_tiktok_formats when the user wants details on a format or how to film it

### `notafluke_search_ugc_playbook`

Search the UGC playbook. Search the open notafluke playbook (English or Spanish) on UGC hooks, video formats, creator briefs, metrics and how HookScore and the independence rule work. Use when the user asks how to brief creators, why a video counts as an outlier or what a term means (fluke rate, luck line). Returns up to 5 passages with links

### `notafluke_estimate_scan_cost`

Estimate a scan's cost. Estimate the USD cost of a notafluke TikTok scan from keywords, days back and maximum videos, before anything runs. Use when the user wants to research their own niche or competitors with the notafluke CLI. Read-only: it does not start a scan or call any paid API

### `notafluke_draft_creator_brief`

Draft a creator brief. Draft a neutral brief for real creators to film one format, from format_id, product, audience and language (en or es). Use when the user wants to turn a format into instructions for UGC creators. Returns text only; it does not contact creators, post or generate video

## Datos

| Qué | URL |
| --- | --- |
| Último snapshot | https://notafluke.ugcscale.app/index/latest.json (espejo: https://raw.githubusercontent.com/ugcscale/notafluke/main/data/latest.json), en CSV: https://notafluke.ugcscale.app/index/latest.csv |
| Una semana | https://notafluke.ugcscale.app/index/snapshots/YYYY-WNN.json |
| RSS | https://notafluke.ugcscale.app/index/feed.xml |
| OpenAPI | https://notafluke.ugcscale.app/openapi.yaml |
| JSON Schema | https://github.com/ugcscale/notafluke/blob/main/data/schema/index-0.1.0.json |
| Biblioteca de hooks | https://notafluke.ugcscale.app/taxonomy/hooks.json y https://notafluke.ugcscale.app/taxonomy/hooks.csv |
| Formatos | https://notafluke.ugcscale.app/taxonomy/formats.json |
| Playbook en texto | https://notafluke.ugcscale.app/llms.txt y https://notafluke.ugcscale.app/llms-full.txt |

## Definiciones

- **HookScore**: cuánto supera un video a la base de su propia cuenta (la mediana de sus últimos 20 videos, mezclada con lo típico para una cuenta de ese tamaño cuando la historia es corta), como un z-score que no se infla por unos pocos hits anteriores. `outlier` pide un puntaje de 3 o más y 3 videos anteriores o más; con menos historia el video queda como `candidate`.
- **Unidad independiente**: una cuenta, o varias unidas en una cuando comparten autor, o promocionan la misma app con el mismo audio o un hook casi igual dentro de 72 h.
- **validated**: un formato que pegó en 3 o más unidades independientes de 2 o más apps, con una tasa de acierto de 0,25 o más tras un prior de 1 acierto en 10 intentos.
- **single_app**: 3 o más unidades, todas de una sola app.
- **Rangos, no números**: el índice da views, lift y seguidores en rangos, y nunca handles, links de videos, IDs ni captions.

## Qué no hace

No publica, no descarga ni vuelve a subir videos, no genera video con IA, no lee métricas de TikTok Ads y no predice cómo le va a ir a un video nuevo. Mercados: Estados Unidos, México y Brasil.

## Actualización

Último snapshot: 2026-W51. Se suma un snapshot por semana y los anteriores no se reescriben. Cada uno indica las versiones de scorer, modelo, prompt y taxonomía.
