---
title: "Datos abiertos"
description: "Descarga el índice semanal y la biblioteca de hooks en JSON o CSV, gratis con CC BY 4.0."
head:
  - tag: script
    attrs:
      type: application/ld+json
    content: "{\"@context\":\"https://schema.org\",\"@type\":\"Dataset\",\"name\":\"Índice semanal de notafluke\",\"description\":\"Formatos y hooks de TikTok para apps de consumo que superaron la media de su propia cuenta en 3 o más cuentas independientes, por mercado (Estados Unidos, México, Brasil). Una fila por par de formato y hook, con views, lift y seguidores en rangos, sin handles, links ni IDs. Se publica cada semana.\",\"url\":\"https://notafluke.ugcscale.app/es/open-data/\",\"license\":\"https://creativecommons.org/licenses/by/4.0/\",\"isAccessibleForFree\":true,\"inLanguage\":\"es\",\"spatialCoverage\":[\"United States\",\"Mexico\",\"Brazil\"],\"dateModified\":\"2026-12-16T21:11:19Z\",\"distribution\":[{\"@type\":\"DataDownload\",\"encodingFormat\":\"application/json\",\"contentUrl\":\"https://notafluke.ugcscale.app/index/latest.json\"},{\"@type\":\"DataDownload\",\"encodingFormat\":\"text/csv\",\"contentUrl\":\"https://notafluke.ugcscale.app/index/latest.csv\"}]}"
---

El índice semanal y la biblioteca de hooks se pueden descargar y reutilizar gratis con licencia CC BY 4.0. Sin registro y sin claves. Crédito: "notafluke, https://github.com/ugcscale/notafluke".

## Descargas

| Qué | JSON | CSV |
| --- | --- | --- |
| Índice semanal, última semana | [latest.json](/index/latest.json) | [latest.csv](/index/latest.csv) |
| Biblioteca de hooks: tipos y plantillas en inglés y español | [hooks.json](/taxonomy/hooks.json) | [hooks.csv](/taxonomy/hooks.csv) |
| Formatos | [formats.json](/taxonomy/formats.json) | |

Cada semana anterior queda en `/index/snapshots/AAAA-WNN.json` y nunca se reescribe. Las semanas nuevas llegan por RSS: [feed.xml](/index/feed.xml).

## Ábrelo en una planilla

En Google Sheets, escribe esto en la celda A1:

```
=IMPORTDATA("https://notafluke.ugcscale.app/index/latest.csv")
```

En Excel, usa Datos, Desde la web, con la misma dirección.

## Léelo desde código o desde un agente

```sh
curl -s https://notafluke.ugcscale.app/index/latest.json
```

Un agente puede leer los mismos datos con el servidor MCP: [Para agentes](/es/for-agents/).

## Qué dice cada fila

Cada fila es un par de formato y hook en un mercado que pegó en 3 o más cuentas independientes. Queda `validated` cuando esas cuentas promocionan 2 o más apps. Las views, el lift y los seguidores van en rangos. Nunca hay handles, links de videos, IDs ni captions. Cómo se arma: [Método](/es/method/).

## Suma lo tuyo

¿Viste un hook o un formato que funciona y no está? [Propónlo](https://github.com/ugcscale/notafluke/issues/new?template=propose-hook.yml) en un formulario corto, sin código, o edita `taxonomy/hooks.yaml` en un pull request ([Contribuir](/es/contribute/)).
