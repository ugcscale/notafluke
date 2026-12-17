---
title: "Contribuir"
description: "Cómo sumar un arreglo, un formato, una página del playbook o una traducción."
---

Gracias por ayudar. Todo es abierto: el código con licencia MIT, la documentación y los datos con CC BY 4.0.

## Reglas básicas

- Firma cada commit (`git commit -s`): el [Developer Certificate of Origin](https://developercertificate.org/).
- Nunca agregues links de TikTok, handles, IDs de videos, captions reales ni API keys al código, a los fixtures, a la documentación o a los issues. Los fixtures son sintéticos.
- Para pedir que se saque una app o una cuenta se escribe por email ([PRIVACY.md](https://github.com/ugcscale/notafluke/blob/main/PRIVACY.md)), nunca por un issue.

## Propón un hook sin código

¿Viste un hook o un formato que funciona y no está en la taxonomía? Usa el [formulario para proponer](https://github.com/ugcscale/notafluke/issues/new?template=propose-hook.yml): descríbelo con tus palabras y suma de una a tres plantillas con [HUECOS]. Los mantenedores lo comparan con los scans semanales y entra cuando aparece en 3 o más cuentas independientes de 2 o más apps. Las propuestas aceptadas llevan crédito en el README.

Para sumarlo tú, edita `taxonomy/hooks.yaml` (o `formats.yaml`) con una plantilla en inglés y otra en español, corre `npm run check-taxonomy` y abre un pull request.

## Tipos de pull request

| Tipo | Dónde | Qué revisamos |
| --- | --- | --- |
| Arreglo en la CLI o el servidor MCP | `src/`, `test/` | `npm ci && npm test && npm run lint` |
| Formato o hook en la taxonomía | `taxonomy/*.yaml` | `npm run check-taxonomy`; un formato nuevo necesita 3 o más cuentas de 2 o más apps que lo usen |
| Página del playbook | `site/src/content/docs/` (inglés) y `site/src/content/docs/es/` (español) | `cd site && npm ci && npm run check && npm run build` |
| Traducción | la versión `es/` de una página | la misma estructura y los mismos títulos que la página en inglés |

## Páginas del playbook

- Cada página existe en inglés y en español con el mismo nombre de archivo.
- Hasta 700 palabras. Abre con 2 o 3 oraciones que respondan la pregunta de la página.
- Los números llevan n, fecha y fuente, o dicen que vienen de nuestra experiencia.
- El playbook nunca da posts por día o por cuenta, horas entre videos, cuentas por campaña, calentamiento de cuentas, dispositivos, resubir el mismo archivo ni comentarios sembrados. El CI marca números cerca de "por día" o "por cuenta".
- El texto que falta se escribe `TODO(maintainer)`.
