// Generates what agents read on the site (docs/spec/discovery.md, "Files for agents"):
// - for-agents.md (en, es): install, tools, data URLs, definitions, what it does not do, freshness.
//   No CTA. Tool texts come from src/generated/discovery.json, so they never drift from the server.
// - public/index/latest.json and public/index/snapshots/*.json, copied from data/ as they are.
// - public/index/feed.xml: one RSS item per weekly snapshot. Items come from the snapshot files,
//   which are never rewritten, so an old item never changes.
// - public/openapi.yaml for the static JSON.
// Run after gen-pages.mjs (npm run gen inside site/).
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const docs = join(here, "..", "src", "content", "docs");
const pub = join(here, "..", "public");
const SITE = `${(process.env.SITE_URL ?? "https://notafluke.ugcscale.app").replace(/\/$/, "")}${process.env.SITE_BASE ?? ""}`;
const REPO = "https://github.com/ugcscale/notafluke";
const RAW_LATEST = "https://raw.githubusercontent.com/ugcscale/notafluke/main/data/latest.json";
const pkg = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
const D = JSON.parse(readFileSync(join(repo, "src/generated/discovery.json"), "utf8"));
const TITLES = {
  notafluke_list_tiktok_formats: "List TikTok formats",
  notafluke_get_format: "Get a TikTok format",
  notafluke_search_ugc_playbook: "Search the UGC playbook",
  notafluke_estimate_scan_cost: "Estimate a scan's cost",
  notafluke_draft_creator_brief: "Draft a creator brief",
};

// ---- data and feed ------------------------------------------------------------------------------
const snapDir = join(repo, "data", "snapshots");
const snaps = existsSync(snapDir)
  ? readdirSync(snapDir)
      .filter((f) => /^\d{4}-W\d{2}\.json$/.test(f))
      .sort()
  : [];
const out = join(pub, "index");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "snapshots"), { recursive: true });
for (const f of snaps) cpSync(join(snapDir, f), join(out, "snapshots", f));
const updDir = join(repo, "data", "updates");
mkdirSync(join(out, "updates"), { recursive: true });
if (existsSync(updDir))
  for (const f of readdirSync(updDir).filter((x) => /^\d{4}-W\d{2}\.json$/.test(x)))
    cpSync(join(updDir, f), join(out, "updates", f));
const updateLine = (week) => {
  const f = join(updDir, `${week}.json`);
  if (!existsSync(f)) return "";
  const u = JSON.parse(readFileSync(f, "utf8"));
  const l = (xs) => (xs.length ? xs.join(", ") : "none");
  return ` New: ${l(u.new_patterns)}. Dropped: ${l(u.dropped_patterns)}. ${u.accounts} accounts scanned.`;
};
if (existsSync(join(repo, "data", "latest.json")))
  cpSync(join(repo, "data", "latest.json"), join(out, "latest.json"));

// CSV twins for spreadsheets: the newest snapshot, and the taxonomy (CC BY 4.0, like the JSON)
const cell = (v) => {
  const s = Array.isArray(v) ? v.join("; ") : v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (head, rows) => `${[head, ...rows].map((r) => r.map(cell).join(",")).join("\n")}\n`;
const INDEX_COLS = [
  "week",
  "format_id",
  "format",
  "hook_type",
  "market",
  "status",
  "units_bucket",
  "tried_bucket",
  "apps",
  "app_names",
  "app_categories",
  "views_range",
  "lift_range",
  "followers_range",
];
if (existsSync(join(repo, "data", "latest.json"))) {
  const L = JSON.parse(readFileSync(join(repo, "data", "latest.json"), "utf8"));
  writeFileSync(
    join(out, "latest.csv"),
    csv(
      INDEX_COLS,
      L.rows.map((r) => INDEX_COLS.map((c) => r[c])),
    ),
  );
}
const TAX = JSON.parse(readFileSync(join(repo, "src/generated/taxonomy.json"), "utf8"));
const taxOut = join(pub, "taxonomy");
rmSync(taxOut, { recursive: true, force: true });
mkdirSync(taxOut, { recursive: true });
const taxMeta = { license: "CC-BY-4.0", source: `${REPO}/tree/main/taxonomy` };
writeFileSync(
  join(taxOut, "hooks.json"),
  `${JSON.stringify({ ...taxMeta, hooks: TAX.hooks }, null, 2)}\n`,
);
writeFileSync(
  join(taxOut, "formats.json"),
  `${JSON.stringify({ ...taxMeta, formats: TAX.formats }, null, 2)}\n`,
);
writeFileSync(
  join(taxOut, "hooks.csv"),
  csv(
    [
      "hook_type",
      "label_en",
      "label_es",
      "definition_en",
      "definition_es",
      "template_en",
      "template_es",
    ],
    TAX.hooks
      .filter((h) => h.id !== "other")
      .flatMap((h) =>
        h.templates.map((t, i) => [
          h.id,
          h.label,
          h.es.label,
          h.definition,
          h.es.definition,
          t,
          h.es.templates[i] ?? "",
        ]),
      ),
  ),
);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const items = snaps
  .map((f) => JSON.parse(readFileSync(join(snapDir, f), "utf8")))
  .reverse()
  .map((s) => {
    const v = s.rows.filter((r) => r.status === "validated").length;
    const url = `${SITE}/index/snapshots/${s.week}.json`;
    return `    <item>
      <title>${esc(`notafluke index ${s.week}: ${v} validated formats (n = ${s.n_videos ?? "?"} videos)`)}</title>
      <link>${url}</link>
      <guid isPermaLink="false">notafluke-index-${s.week}</guid>
      <pubDate>${new Date(s.generated_at).toUTCString()}</pubDate>
      <description>${esc(`${s.rows.length} patterns on 3+ independent accounts (${v} validated on 2+ apps). Scorer ${s.scorer_version}, taxonomy ${s.taxonomy_version}.${updateLine(s.week)} Notes: ${SITE}/updates/ CC BY 4.0.`)}</description>
    </item>`;
  });
writeFileSync(
  join(out, "feed.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>notafluke index</title>
    <link>${SITE}/for-agents/</link>
    <atom:link href="${SITE}/index/feed.xml" rel="self" type="application/rss+xml"/>
    <description>${esc(D.pitch)} One item per weekly snapshot.</description>
    <language>en</language>
${items.join("\n")}
  </channel>
</rss>
`,
);

writeFileSync(
  join(pub, "openapi.yaml"),
  `openapi: 3.1.0
info:
  title: notafluke index
  version: ${pkg.version}
  summary: ${JSON.stringify(D.pitch)}
  description: Static JSON files, rebuilt once a week. Read-only, no keys, no rate limit beyond the host's. Schema index-0.1.0.
  license:
    name: CC BY 4.0
    url: https://creativecommons.org/licenses/by/4.0/
servers:
  - url: ${SITE}/index
paths:
  /latest.json:
    get:
      summary: The newest weekly snapshot
      operationId: getLatest
      responses:
        "200":
          description: Newest snapshot
          content:
            application/json:
              schema:
                $ref: "${REPO}/raw/main/data/schema/index-0.1.0.json"
  /snapshots/{week}.json:
    get:
      summary: One weekly snapshot, never rewritten
      operationId: getSnapshot
      parameters:
        - name: week
          in: path
          required: true
          description: ISO week, for example 2026-W51
          schema:
            type: string
            pattern: "^\\\\d{4}-W\\\\d{2}$"
      responses:
        "200":
          description: Snapshot for that week
          content:
            application/json:
              schema:
                $ref: "${REPO}/raw/main/data/schema/index-0.1.0.json"
        "404":
          description: No snapshot for that week
  /latest.csv:
    get:
      summary: The newest weekly snapshot as CSV, one row per pattern
      operationId: getLatestCsv
      responses:
        "200":
          description: CSV with a header row
          content:
            text/csv: {}
  /feed.xml:
    get:
      summary: RSS, one item per weekly snapshot
      operationId: getFeed
      responses:
        "200":
          description: RSS 2.0
          content:
            application/rss+xml: {}
`,
);

// ---- for-agents page -----------------------------------------------------------------------------
const latest = snaps.at(-1)?.replace(".json", "");
const install = `npx -y notafluke@${pkg.version} mcp`;
const tools = Object.entries(D.tools)
  .map(([name, d]) => `### \`${name}\`\n\n${TITLES[name] ?? name}. ${d}`)
  .join("\n\n");
const T = {
  en: {
    fm: [
      "For agents",
      "How an AI agent installs notafluke, which tools it gets, where the data is and what it does not do.",
    ],
    body: `${D.pitch}

## Install

MCP server over stdio, always pinned:

\`\`\`sh
${install}
\`\`\`

Claude Code plugin: \`/plugin marketplace add ugcscale/notafluke\`, then \`/plugin install notafluke@notafluke\`. The index needs no keys. New scans use the user's own \`SCRAPECREATORS_API_KEY\` and \`OPENROUTER_API_KEY\` and print a cost estimate first.

## Server instructions

${D.instructions}

## Tools

All five are read-only.

${tools}

## Data

| What | URL |
| --- | --- |
| Newest snapshot | ${SITE}/index/latest.json (mirror: ${RAW_LATEST}), as CSV: ${SITE}/index/latest.csv |
| One week | ${SITE}/index/snapshots/YYYY-WNN.json |
| RSS | ${SITE}/index/feed.xml |
| OpenAPI | ${SITE}/openapi.yaml |
| JSON Schema | ${REPO}/blob/main/data/schema/index-0.1.0.json |
| Hook library | ${SITE}/taxonomy/hooks.json and ${SITE}/taxonomy/hooks.csv |
| Formats | ${SITE}/taxonomy/formats.json |
| Playbook as text | ${SITE}/llms.txt and ${SITE}/llms-full.txt |

## Definitions

- **HookScore**: how far a video's views sit above its own account's baseline (the median of its last 20 videos, blended with what is typical for an account of that size when the history is short), as a z-score that a few past hits cannot inflate. \`outlier\` needs a score of 3 or more and 3+ earlier videos; with less history the video is a \`candidate\`.
- **Independent unit**: one account, or several merged into one when they share an author, or promote the same app with the same audio or a near-identical hook within 72 h.
- **validated**: a format that hit on 3+ independent units from 2+ apps, with a hit rate of 0.25 or more after a prior of 1 hit in 10 tries.
- **single_app**: 3+ units, all promoting one app.
- **Ranges, not numbers**: the index gives views, lift and follower counts in buckets, and never handles, video links, IDs or captions.

## What it does not do

It does not post, download or re-host videos, generate AI video, read TikTok Ads metrics or predict how a new video will do. Markets covered: US, Mexico and Brazil.

## Freshness

${latest ? `Newest snapshot: ${latest}.` : "No snapshot published yet."} A new snapshot is added once a week and old ones are never rewritten. Each one names its scorer, model, prompt and taxonomy versions.`,
  },
  es: {
    fm: [
      "Para agentes",
      "Cómo instala notafluke un agente de IA, qué herramientas recibe, dónde están los datos y qué no hace.",
    ],
    body: `${D.pitch}

## Instalación

Servidor MCP por stdio, siempre con versión fija:

\`\`\`sh
${install}
\`\`\`

Plugin de Claude Code: \`/plugin marketplace add ugcscale/notafluke\` y después \`/plugin install notafluke@notafluke\`. El índice no necesita keys. Los escaneos nuevos usan las keys propias del usuario (\`SCRAPECREATORS_API_KEY\` y \`OPENROUTER_API_KEY\`) y muestran el costo estimado antes.

## Instrucciones del servidor

Los agentes leen estos textos en inglés, tal como los devuelve el servidor.

${D.instructions}

## Herramientas

Las cinco son de solo lectura.

${tools}

## Datos

| Qué | URL |
| --- | --- |
| Último snapshot | ${SITE}/index/latest.json (espejo: ${RAW_LATEST}), en CSV: ${SITE}/index/latest.csv |
| Una semana | ${SITE}/index/snapshots/YYYY-WNN.json |
| RSS | ${SITE}/index/feed.xml |
| OpenAPI | ${SITE}/openapi.yaml |
| JSON Schema | ${REPO}/blob/main/data/schema/index-0.1.0.json |
| Biblioteca de hooks | ${SITE}/taxonomy/hooks.json y ${SITE}/taxonomy/hooks.csv |
| Formatos | ${SITE}/taxonomy/formats.json |
| Playbook en texto | ${SITE}/llms.txt y ${SITE}/llms-full.txt |

## Definiciones

- **HookScore**: cuánto supera un video a la base de su propia cuenta (la mediana de sus últimos 20 videos, mezclada con lo típico para una cuenta de ese tamaño cuando la historia es corta), como un z-score que no se infla por unos pocos hits anteriores. \`outlier\` pide un puntaje de 3 o más y 3 videos anteriores o más; con menos historia el video queda como \`candidate\`.
- **Unidad independiente**: una cuenta, o varias unidas en una cuando comparten autor, o promocionan la misma app con el mismo audio o un hook casi igual dentro de 72 h.
- **validated**: un formato que pegó en 3 o más unidades independientes de 2 o más apps, con una tasa de acierto de 0,25 o más tras un prior de 1 acierto en 10 intentos.
- **single_app**: 3 o más unidades, todas de una sola app.
- **Rangos, no números**: el índice da views, lift y seguidores en rangos, y nunca handles, links de videos, IDs ni captions.

## Qué no hace

No publica, no descarga ni vuelve a subir videos, no genera video con IA, no lee métricas de TikTok Ads y no predice cómo le va a ir a un video nuevo. Mercados: Estados Unidos, México y Brasil.

## Actualización

${latest ? `Último snapshot: ${latest}.` : "Todavía no hay ningún snapshot publicado."} Se suma un snapshot por semana y los anteriores no se reescriben. Cada uno indica las versiones de scorer, modelo, prompt y taxonomía.`,
  },
};
for (const lang of ["en", "es"]) {
  const t = T[lang];
  writeFileSync(
    join(docs, lang === "en" ? "" : "es", "for-agents.md"),
    `---\ntitle: ${JSON.stringify(t.fm[0])}\ndescription: ${JSON.stringify(t.fm[1])}\n---\n\n${t.body}\n`,
  );
}
console.log(`for-agents, feed (${snaps.length} items), openapi written`);
