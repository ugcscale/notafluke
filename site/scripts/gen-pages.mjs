// Generates the playbook pages that come from data, never prose:
// formats.md and hooks.md from taxonomy/*.yaml (via src/generated/taxonomy.json), the live data
// block from the newest data/snapshots/*.json, the brief template from src/render/brief.ts, and
// contribute.md from CONTRIBUTING.md. Hand-written pages only get the blocks between
// <!-- gen:start name --> and <!-- gen:end --> rewritten.
// Run: npm run gen (inside site/). Without a snapshot the pages say "no data yet".
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const docs = join(here, "..", "src", "content", "docs");
const TAX = JSON.parse(readFileSync(join(repo, "src/generated/taxonomy.json"), "utf8"));

const snapDir = join(repo, "data", "snapshots");
const snaps = existsSync(snapDir)
  ? readdirSync(snapDir)
      .filter((f) => /^\d{4}-W\d{2}\.json$/.test(f))
      .sort()
  : [];
const snap = snaps.length ? JSON.parse(readFileSync(join(snapDir, snaps.at(-1)), "utf8")) : null;

// the brief comes from the same code the CLI and the MCP server use
const brief = (lang) =>
  execFileSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--no-warnings",
      "--input-type=module",
      "-e",
      `import { draftBrief } from ${JSON.stringify(`file://${join(repo, "src/render/brief.ts").replace(/\\/g, "/")}`)};
       process.stdout.write(draftBrief({ format_id: "talking_head_story.pain_callout", product: ${JSON.stringify(lang === "es" ? "[tu app]" : "[your app]")}, audience: ${JSON.stringify(lang === "es" ? "[para quién es]" : "[who it is for]")}, language: ${JSON.stringify(lang)} }));`,
    ],
    { encoding: "utf8" },
  );

const L = {
  en: {
    formats: [
      "Formats",
      "Every format in the taxonomy, with what makes it that format and what it is not.",
    ],
    hooks: [
      "Hooks",
      "Every hook type in the taxonomy: what the first 3 seconds do, with templates to adapt.",
    ],
    contribute: ["Contribute", "How to add a fix, a format, a playbook page or a translation."],
    openData: [
      "Open data",
      "Download the weekly index and the hook library as JSON or CSV, free under CC BY 4.0.",
    ],
    updates: [
      "Weekly updates",
      "What each weekly run looked at, what changed in the index and what the maintainers considered.",
    ],
    updatesIntro: `One entry per weekly run, newest first. The numbers come from \`data/updates/YYYY-WNN.json\` (counts and pattern keys only, never an account, app or keyword) and from comparing each snapshot with the one before. Notes are written by the maintainers. New weeks also arrive by RSS: [feed.xml](/index/feed.xml).`,
    up: {
      seeds: "Posts the week started from",
      hooksPage: "ugcscale.app/hooks",
      ugcformats: "UGC Formats",
      keywords: "TikTok keyword search",
      charts: "apps from the Apple top charts",
      markets: "markets searched",
      accounts: "Accounts scanned",
      videos: "Promo videos classified in the window",
      validated: "Validated patterns",
      added: "New",
      dropped: "Dropped",
      none: "none",
      spent: "Spent on APIs",
      notes: "Notes",
    },
    openDataBody: `The weekly index and the hook library are free to download and reuse under CC BY 4.0. No sign-up and no keys. Credit: "notafluke, https://github.com/ugcscale/notafluke".

## Downloads

| What | JSON | CSV |
| --- | --- | --- |
| Weekly index, newest week | [latest.json](/index/latest.json) | [latest.csv](/index/latest.csv) |
| Hook library: types and templates in English and Spanish | [hooks.json](/taxonomy/hooks.json) | [hooks.csv](/taxonomy/hooks.csv) |
| Formats | [formats.json](/taxonomy/formats.json) | |

Every past week stays at \`/index/snapshots/YYYY-WNN.json\` and is never rewritten. New weeks arrive by RSS: [feed.xml](/index/feed.xml).

## Open it in a spreadsheet

In Google Sheets, type this in cell A1:

\`\`\`
=IMPORTDATA("https://notafluke.ugcscale.app/index/latest.csv")
\`\`\`

In Excel, use Data, From Web, with the same address.

## Read it from code or an agent

\`\`\`sh
curl -s https://notafluke.ugcscale.app/index/latest.json
\`\`\`

An agent can read the same data through the MCP server: [For agents](/for-agents/).

## What a row says

Each row is a format and hook pair in one market that hit on 3 or more independent accounts. It is \`validated\` when those accounts promote 2 or more apps. Views, lift and followers come in ranges. There are never handles, video links, IDs or captions. How it is built: [Method](/method/).

## Add to it

Seen a hook or a format that works and is missing? [Propose it](https://github.com/ugcscale/notafluke/issues/new?template=propose-hook.yml) in a short form, no code needed, or edit \`taxonomy/hooks.yaml\` in a pull request ([Contribute](/contribute/)).`,
    hooksIntro:
      "Download the whole library as [hooks.json](/taxonomy/hooks.json) or [hooks.csv](/taxonomy/hooks.csv) (CC BY 4.0). Seen a hook that works and is missing here? [Propose it](https://github.com/ugcscale/notafluke/issues/new?template=propose-hook.yml).",
    format: "Format",
    definition: "Definition",
    signals: "Signals",
    not: "Not this",
    hook: "Hook type",
    templates: "Templates to adapt",
    noData:
      "No data yet: the public index has no week with this format on 3 or more independent accounts.",
    dataAsOf: (w) =>
      `Data as of ${w}, from the notafluke index (CC BY 4.0). Only patterns on 3 or more independent accounts, numbers in ranges.`,
    cols: "| Pattern | Status | Units that hit | Units that tried | Apps | Views | Lift |",
    briefIntro:
      "Example generated by the MCP tool `notafluke_draft_creator_brief` for one format; the same template works for any format id.",
    aboutData: `## How the index is built

Each week the maintainers read the new rows of the public page ugcscale.app/hooks, recent app posts listed by [UGC Formats](https://www.ugcformats.com), a rotating set of TikTok keyword searches in English, Spanish and Portuguese and posts that name apps climbing the Apple top charts in the US, Mexico and Brazil, fetch each account's recent history, score every video against its own account and group formats. A format is validated when it hits on 3 or more independent accounts from 2 or more apps. What the index is and is not: [DATA.md](https://github.com/ugcscale/notafluke/blob/main/DATA.md).

## Licenses

Code MIT. Docs and data CC BY 4.0. Credit: "notafluke, https://github.com/ugcscale/notafluke".`,
  },
  es: {
    formats: [
      "Formatos",
      "Todos los formatos de la taxonomía, con lo que los define y lo que no son.",
    ],
    hooks: [
      "Hooks",
      "Todos los tipos de hook de la taxonomía: qué hacen los primeros 3 segundos, con plantillas para adaptar.",
    ],
    contribute: [
      "Contribuir",
      "Cómo sumar un arreglo, un formato, una página del playbook o una traducción.",
    ],
    openData: [
      "Datos abiertos",
      "Descarga el índice semanal y la biblioteca de hooks en JSON o CSV, gratis con CC BY 4.0.",
    ],
    updates: [
      "Novedades semanales",
      "Qué miró cada corrida semanal, qué cambió en el índice y qué evaluaron los mantenedores.",
    ],
    updatesIntro: `Una entrada por corrida semanal, la más nueva primero. Los números salen de \`data/updates/AAAA-WNN.json\` (solo conteos y claves de patrón, nunca una cuenta, una app ni una keyword) y de comparar cada snapshot con el anterior. Las notas las escriben los mantenedores. Las semanas nuevas también llegan por RSS: [feed.xml](/index/feed.xml).`,
    up: {
      seeds: "Posts de los que partió la semana",
      hooksPage: "ugcscale.app/hooks",
      ugcformats: "UGC Formats",
      keywords: "búsqueda por keyword en TikTok",
      charts: "apps del top de Apple",
      markets: "mercados buscados",
      accounts: "Cuentas analizadas",
      videos: "Videos promocionales clasificados en la ventana",
      validated: "Patrones validados",
      added: "Nuevos",
      dropped: "Bajaron",
      none: "ninguno",
      spent: "Gasto en APIs",
      notes: "Notas",
    },
    openDataBody: `El índice semanal y la biblioteca de hooks se pueden descargar y reutilizar gratis con licencia CC BY 4.0. Sin registro y sin claves. Crédito: "notafluke, https://github.com/ugcscale/notafluke".

## Descargas

| Qué | JSON | CSV |
| --- | --- | --- |
| Índice semanal, última semana | [latest.json](/index/latest.json) | [latest.csv](/index/latest.csv) |
| Biblioteca de hooks: tipos y plantillas en inglés y español | [hooks.json](/taxonomy/hooks.json) | [hooks.csv](/taxonomy/hooks.csv) |
| Formatos | [formats.json](/taxonomy/formats.json) | |

Cada semana anterior queda en \`/index/snapshots/AAAA-WNN.json\` y nunca se reescribe. Las semanas nuevas llegan por RSS: [feed.xml](/index/feed.xml).

## Ábrelo en una planilla

En Google Sheets, escribe esto en la celda A1:

\`\`\`
=IMPORTDATA("https://notafluke.ugcscale.app/index/latest.csv")
\`\`\`

En Excel, usa Datos, Desde la web, con la misma dirección.

## Léelo desde código o desde un agente

\`\`\`sh
curl -s https://notafluke.ugcscale.app/index/latest.json
\`\`\`

Un agente puede leer los mismos datos con el servidor MCP: [Para agentes](/es/for-agents/).

## Qué dice cada fila

Cada fila es un par de formato y hook en un mercado que pegó en 3 o más cuentas independientes. Queda \`validated\` cuando esas cuentas promocionan 2 o más apps. Las views, el lift y los seguidores van en rangos. Nunca hay handles, links de videos, IDs ni captions. Cómo se arma: [Método](/es/method/).

## Suma lo tuyo

¿Viste un hook o un formato que funciona y no está? [Propónlo](https://github.com/ugcscale/notafluke/issues/new?template=propose-hook.yml) en un formulario corto, sin código, o edita \`taxonomy/hooks.yaml\` en un pull request ([Contribuir](/es/contribute/)).`,
    hooksIntro:
      "Descarga la biblioteca completa en [hooks.json](/taxonomy/hooks.json) o [hooks.csv](/taxonomy/hooks.csv) (CC BY 4.0). ¿Viste un hook que funciona y no está aquí? [Propónlo](https://github.com/ugcscale/notafluke/issues/new?template=propose-hook.yml).",
    format: "Formato",
    definition: "Definición",
    signals: "Señales",
    not: "No es esto",
    hook: "Tipo de hook",
    templates: "Plantillas para adaptar",
    noData:
      "Todavía sin datos: el índice público no tiene ninguna semana con este formato en 3 o más cuentas independientes.",
    dataAsOf: (w) =>
      `Datos al ${w}, del índice de notafluke (CC BY 4.0). Solo patrones en 3 o más cuentas independientes, números en rangos.`,
    cols: "| Patrón | Estado | Unidades con hit | Unidades que lo probaron | Apps | Views | Lift |",
    briefIntro:
      "Ejemplo generado por la herramienta MCP `notafluke_draft_creator_brief` para un formato; la misma plantilla sirve para cualquier id de formato.",
    aboutData: `## Cómo se arma el índice

Cada semana los mantenedores leen las filas nuevas de la página pública ugcscale.app/hooks, los posts recientes de apps que lista [UGC Formats](https://www.ugcformats.com), una serie rotativa de búsquedas por keyword en TikTok en inglés, español y portugués y posts que nombran apps que suben en el top de Apple de Estados Unidos, México y Brasil, bajan la historia reciente de cada cuenta, comparan cada video con su propia cuenta y agrupan los formatos. Un formato queda validado cuando pega en 3 o más cuentas independientes de 2 o más apps. Qué es y qué no es el índice: [DATA.md](https://github.com/ugcscale/notafluke/blob/main/DATA.md).

## Licencias

Código MIT. Documentación y datos CC BY 4.0. Crédito: "notafluke, https://github.com/ugcscale/notafluke".`,
  },
};

const fm = (title, description, jsonLd) =>
  `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\n${
    jsonLd
      ? `head:\n  - tag: script\n    attrs:\n      type: application/ld+json\n    content: ${JSON.stringify(JSON.stringify(jsonLd))}\n`
      : ""
  }---\n\n`;

// schema.org Dataset for the open-data page, so dataset search engines can list the index
const SITE = "https://notafluke.ugcscale.app";
const dataset = (lang) => ({
  "@context": "https://schema.org",
  "@type": "Dataset",
  name: lang === "es" ? "Índice semanal de notafluke" : "notafluke weekly index",
  description:
    lang === "es"
      ? "Formatos y hooks de TikTok para apps de consumo que superaron la media de su propia cuenta en 3 o más cuentas independientes, por mercado (Estados Unidos, México, Brasil). Una fila por par de formato y hook, con views, lift y seguidores en rangos, sin handles, links ni IDs. Se publica cada semana."
      : "TikTok formats and hooks for consumer apps that beat their own account's baseline on 3 or more independent accounts, by market (US, Mexico, Brazil). One row per format and hook pair, with views, lift and followers in ranges and no handles, links or IDs. Published weekly.",
  url: `${SITE}${lang === "es" ? "/es" : ""}/open-data/`,
  license: "https://creativecommons.org/licenses/by/4.0/",
  isAccessibleForFree: true,
  inLanguage: lang,
  spatialCoverage: ["United States", "Mexico", "Brazil"],
  ...(snap ? { dateModified: snap.generated_at } : {}),
  distribution: [
    {
      "@type": "DataDownload",
      encodingFormat: "application/json",
      contentUrl: `${SITE}/index/latest.json`,
    },
    { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${SITE}/index/latest.csv` },
  ],
});
const path = (lang, name) => join(docs, lang === "en" ? "" : "es", `${name}.md`);
const label = (x, lang) => (lang === "es" ? (x.es?.label ?? x.label) : x.label);
const def = (x, lang) => (lang === "es" ? (x.es?.definition ?? x.definition) : x.definition);
const templates = (h, lang) => (lang === "es" ? (h.es?.templates ?? h.templates) : h.templates);

function dataBlock(lang, formatId) {
  const t = L[lang];
  const rows = (snap?.rows ?? []).filter((r) => !formatId || r.format === formatId);
  if (!rows.length) return t.noData;
  return [
    t.dataAsOf(snap.week),
    "",
    t.cols,
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map(
      (r) =>
        `| \`${r.format_id}\` (${r.market}) | ${r.status} | ${r.units_bucket} | ${r.tried_bucket} | ${r.apps} | ${r.views_range} | ${r.lift_range} |`,
    ),
  ].join("\n");
}

// weekly updates: snapshots compared with the one before, the run's counts, the maintainers' notes
const updDir = join(repo, "data", "updates");
const notesDir = join(here, "..", "updates");
const validatedKeys = (s) =>
  new Set((s?.rows ?? []).filter((r) => r.status === "validated").map((r) => r.pattern_key));
function updatesBody(lang) {
  const t = L[lang];
  const u = t.up;
  const weeks = [
    ...new Set([
      ...snaps.map((f) => f.replace(".json", "")),
      ...(existsSync(notesDir)
        ? readdirSync(notesDir)
            .filter((f) => /^\d{4}-W\d{2}(\.es)?\.md$/.test(f))
            .map((f) => f.slice(0, 8))
        : []),
    ]),
  ]
    .sort()
    .reverse();
  const list = (xs) => (xs.length ? xs.map((x) => `\`${x}\``).join(", ") : u.none);
  const parts = [t.updatesIntro];
  for (const w of weeks) {
    const i = snaps.indexOf(`${w}.json`);
    const cur = i >= 0 ? JSON.parse(readFileSync(join(snapDir, snaps[i]), "utf8")) : null;
    const prev = i > 0 ? JSON.parse(readFileSync(join(snapDir, snaps[i - 1]), "utf8")) : null;
    const upd = existsSync(join(updDir, `${w}.json`))
      ? JSON.parse(readFileSync(join(updDir, `${w}.json`), "utf8"))
      : null;
    const lines = [];
    if (upd) {
      const s = upd.seeds;
      const src = [
        s.hooks_page !== null && `${s.hooks_page} ${u.hooksPage}`,
        s.ugcformats !== null && `${s.ugcformats} ${u.ugcformats}`,
        s.store_charts != null && `${s.store_charts} ${u.charts}`,
        s.keyword_search !== null &&
          `${s.keyword_search} ${u.keywords}${upd.markets_searched.length ? ` (${u.markets}: ${upd.markets_searched.join(", ")})` : ""}`,
      ].filter(Boolean);
      lines.push(`- ${u.seeds}: ${src.join(", ")}`);
      lines.push(`- ${u.accounts}: ${upd.accounts}`);
    }
    if (cur) {
      const now = validatedKeys(cur);
      const before = validatedKeys(prev);
      lines.push(`- ${u.videos}: ${cur.n_videos}`);
      lines.push(`- ${u.validated}: ${now.size}`);
      lines.push(`- ${u.added}: ${list([...now].filter((k) => !before.has(k)).sort())}`);
      if (prev)
        lines.push(`- ${u.dropped}: ${list([...before].filter((k) => !now.has(k)).sort())}`);
    }
    if (upd && upd.spent_usd !== null) lines.push(`- ${u.spent}: US$${upd.spent_usd.toFixed(2)}`);
    const noteFile = [
      join(notesDir, `${w}${lang === "es" ? ".es" : ""}.md`),
      join(notesDir, `${w}.md`),
    ].find((f) => existsSync(f));
    const note = noteFile ? readFileSync(noteFile, "utf8").trim() : "";
    parts.push(`## ${w}\n\n${lines.join("\n")}${note ? `\n\n### ${u.notes}\n\n${note}` : ""}`);
  }
  return `${parts.join("\n\n")}\n`;
}

function fill(file, name, content) {
  const text = readFileSync(file, "utf8");
  const re = new RegExp(`(<!-- gen:start ${name} -->)[\\s\\S]*?(<!-- gen:end -->)`);
  if (!re.test(text)) throw new Error(`${file}: no gen block ${name}`);
  writeFileSync(file, text.replace(re, `$1\n${content.trim()}\n$2`));
}

for (const lang of ["en", "es"]) {
  const t = L[lang];
  const formats = TAX.formats.filter((f) => f.id !== "other");
  writeFileSync(
    path(lang, "formats"),
    fm(...t.formats) +
      formats.map((f) => `## ${label(f, lang)}\n\n\`${f.id}\`: ${def(f, lang)}\n`).join("\n") +
      `\n## ${lang === "es" ? "Datos en vivo" : "Live data"}\n\n${dataBlock(lang)}\n`,
  );
  writeFileSync(
    path(lang, "hooks"),
    fm(...t.hooks) +
      `${t.hooksIntro}\n\n` +
      TAX.hooks
        .filter((h) => h.id !== "other")
        .map(
          (h) =>
            `## ${label(h, lang)}\n\n\`${h.id}\`: ${def(h, lang)}\n\n${t.templates}:\n\n${templates(
              h,
              lang,
            )
              .map((x) => `- ${x}`)
              .join("\n")}\n`,
        )
        .join("\n"),
  );
  const contributing = readFileSync(
    join(repo, lang === "es" ? "docs/CONTRIBUTING.es.md" : "CONTRIBUTING.md"),
    "utf8",
  )
    .replace(/^# .*\n+/, "")
    .replace(
      /\]\((PRIVACY\.md|AGENTS\.md|docs\/spec\/)\)/g,
      "](https://github.com/ugcscale/notafluke/blob/main/$1)",
    );
  writeFileSync(path(lang, "contribute"), fm(...t.contribute) + contributing);
  writeFileSync(path(lang, "open-data"), `${fm(...t.openData, dataset(lang))}${t.openDataBody}\n`);
  writeFileSync(path(lang, "updates"), fm(...t.updates) + updatesBody(lang));

  // blocks inside hand-written pages
  for (const f of formats) {
    const file = path(lang, `formats/${f.id}`);
    if (!existsSync(file)) continue;
    fill(
      file,
      "definition",
      `${def(f, lang)}\n\n- ${t.signals}: ${f.signals.join(", ")}\n- ${t.not}: ${f.counterexample}`,
    );
    const hookIds = (snap?.rows ?? []).filter((r) => r.format === f.id).map((r) => r.hook_type);
    const hooks = TAX.hooks.filter((h) => hookIds.includes(h.id));
    fill(
      file,
      "hooks",
      (hooks.length ? hooks : TAX.hooks.filter((h) => h.id !== "other").slice(0, 3))
        .flatMap((h) =>
          templates(h, lang)
            .slice(0, 3)
            .map((x) => `- ${x} (\`${h.id}\`)`),
        )
        .slice(0, 3)
        .join("\n"),
    );
    fill(file, "data", dataBlock(lang, f.id));
  }
  fill(
    path(lang, "brief-and-creators"),
    "brief",
    `${t.briefIntro}\n\n\`\`\`markdown\n${brief(lang).trim()}\n\`\`\``,
  );
  fill(path(lang, "about"), "about", t.aboutData);
}
console.log(`pages generated (${snap ? `data ${snap.week}` : "no snapshot: no data yet"})`);
