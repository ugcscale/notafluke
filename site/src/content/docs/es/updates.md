---
title: "Novedades semanales"
description: "Qué miró cada corrida semanal, qué cambió en el índice y qué evaluaron los mantenedores."
---

Una entrada por corrida semanal, la más nueva primero. Los números salen de `data/updates/AAAA-WNN.json` (solo conteos y claves de patrón, nunca una cuenta, una app ni una keyword) y de comparar cada snapshot con el anterior. Las notas las escriben los mantenedores. Las semanas nuevas también llegan por RSS: [feed.xml](/index/feed.xml).

## 2026-W51

- Videos promocionales clasificados en la ventana: 131
- Patrones validados: 1
- Nuevos: `talking_head_story.pain_callout.US`

### Notas

Primera semana pública. Salieron el índice, la CLI, el servidor MCP y el playbook.

Sumamos:

- [UGC Formats](https://www.ugcformats.com) como fuente de posts de los que partir, con su API pública, sin cuenta y dentro de su límite. Solo tomamos qué posts mirar; sus etiquetas y transcripciones nunca se guardan.
- La búsqueda por keyword en TikTok como tercera fuente, con keywords en inglés, español y portugués para que el índice empiece a cubrir México y Brasil. Corre desde la próxima corrida semanal.
- Las apps que suben en el top gratis de Apple en Estados Unidos, México y Brasil como cuarta fuente: cada una se busca por nombre en TikTok y solo quedan los posts que nombran la app. La subida se mide contra los snapshots diarios de las tiendas, así que las apps que más suben van primero desde la última semana de diciembre.
- El fluke rate: el 66% de 91 outliers de apps con su ventana de 28 días cerrada no se repitió en 3 cuentas independientes.
- Descargas de datos abiertos (JSON y CSV), un formulario para proponer un hook sin código y GitHub Discussions.

Evaluamos y no usamos:

- darkugc: sus términos prohíben el acceso automático, armar datasets y bases que compitan.
- TikTok Commercial Content API: cubre solo anuncios de la UE y pide una solicitud de investigación.
- Scrapers de terceros de la biblioteca de anuncios de TikTok: términos poco claros.
- El feed de videos populares de TikTok: no se limita a apps, así que casi todo sería ruido para este índice.

En observación: tipos de hook que le pueden faltar a la taxonomía (challenge, reaction, comparison, listicle). Entran solo cuando los scans los encuentran en 3 o más cuentas de 2 o más apps.
