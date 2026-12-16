// Classifier eval (docs/spec/pipeline.md, "Eval protocol"). Reads the maintainer's labels from a
// private CSV, fetches each video once, classifies it with both candidate models (video tier,
// text tier as fallback) and writes aggregates only to RESULTS.md. Raw outputs go next to the
// labels file, never into the repo.
//
//   npm run eval -- --labels ~/notafluke-private/eval/etiquetas.csv --split dev          (estimate)
//   npm run eval -- --labels ~/notafluke-private/eval/etiquetas.csv --split dev --yes    (spends)
//
// CSV columns: n, split (dev|test), relabel (yes|no), link, app, category, format, hook_type,
// format_2, hook_type_2, notes. format_2 and hook_type_2 are the blind relabel.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Budget } from "../src/adapters/budget.ts";
import { parseCsv } from "../src/adapters/csv.ts";
import { createHttp } from "../src/adapters/http.ts";
import { normalizeItem } from "../src/adapters/normalize.ts";
import { createScrapeCreators, DEFAULT_USD_PER_CREDIT } from "../src/adapters/scrapecreators.ts";
import { agreement, fieldAccuracy, norm, pickModel, wilson } from "../src/classify/eval.ts";
import { withMedia } from "../src/classify/media.ts";
import { estimateUsd, MODELS, type ModelId } from "../src/classify/models.ts";
import { classifyCall } from "../src/classify/openrouter.ts";
import { PROMPT_VERSION, SYSTEM_PROMPT, textInput } from "../src/classify/prompt.ts";
import type { Classification } from "../src/classify/schema.ts";
import { loadDotEnv } from "../src/config.ts";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const labelsPath = arg("labels");
const split = arg("split") ?? "dev";
if (!labelsPath) throw new Error("pass --labels <csv>");
const rows = parseCsv(readFileSync(labelsPath, "utf8")).filter((r) => r.split === split);
const missing = rows.filter((r) => !r.format?.trim() || !r.hook_type?.trim());
if (missing.length) {
  console.error(
    `${missing.length} of ${rows.length} ${split} rows have no format or hook_type label yet (rows ${missing.map((r) => r.n).join(", ")})`,
  );
  process.exit(2);
}

// relabel agreement needs no API call
const relabeled = parseCsv(readFileSync(labelsPath, "utf8")).filter((r) => r.format_2?.trim());
const testRetest = {
  format: agreement(
    relabeled.map((r) => r.format as string),
    relabeled.map((r) => r.format_2 as string),
  ),
  hook: agreement(
    relabeled.map((r) => r.hook_type as string),
    relabeled.map((r) => r.hook_type_2 as string),
  ),
};

const models = Object.keys(MODELS) as ModelId[];
const perVideo = (m: ModelId) => estimateUsd(m, 1, null) + estimateUsd(m, 2, 40_000);
const est = rows.length * (DEFAULT_USD_PER_CREDIT + models.reduce((s, m) => s + perVideo(m), 0));
console.error(
  `${split}: ${rows.length} videos, ${models.length} models, up to ${rows.length} ScrapeCreators credits; estimate US$${est.toFixed(2)}`,
);
if (!process.argv.includes("--yes")) process.exit(0);

loadDotEnv(process.env);
const budget = new Budget(Math.max(1, est * 1.5));
const http = createHttp();
const sc = createScrapeCreators({
  apiKey: process.env.SCRAPECREATORS_API_KEY as string,
  http,
  budget,
});
const or = { apiKey: process.env.OPENROUTER_API_KEY as string, http, budget };
const captured = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

interface Out {
  n: string;
  model: ModelId;
  tier: 1 | 2;
  output: Classification | null;
  error: string | null;
  cost: number;
}
const outs: Out[] = [];
let unavailable = 0;
for (const r of rows) {
  const raw = await sc.videoInfo({ url: r.link as string }).catch(() => null);
  const n = raw ? normalizeItem(raw, { captured_at: captured, keyword_market: "US" }) : null;
  if (!n) {
    unavailable++;
    continue;
  }
  const text = textInput(n.caption, n.video);
  for (const model of models) {
    let o: Out;
    try {
      const res = n.media_url
        ? await withMedia(n.media_url, (url) =>
            classifyCall(
              or,
              model,
              SYSTEM_PROMPT,
              [
                {
                  type: "text",
                  text: text.replace(
                    "Only the text above is available (no video).",
                    "The video follows.",
                  ),
                },
                { type: "video_url", video_url: { url, processing: "static" } },
              ],
              estimateUsd(model, 2, n.video.duration_ms),
            ),
          )
        : await classifyCall(
            or,
            model,
            SYSTEM_PROMPT,
            [{ type: "text", text }],
            estimateUsd(model, 1, null),
          );
      o = {
        n: r.n as string,
        model,
        tier: n.media_url ? 2 : 1,
        output: res.output,
        error: res.error,
        cost: res.costUsd,
      };
    } catch (e) {
      o = { n: r.n as string, model, tier: 1, output: null, error: (e as Error).message, cost: 0 };
    }
    outs.push(o);
    process.stderr.write(".");
  }
}
writeFileSync(
  join(dirname(labelsPath), `resultados-${split}-${captured.slice(0, 10)}.json`),
  JSON.stringify(outs, null, 1),
);

const byN = new Map(rows.map((r) => [r.n as string, r]));
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const lines = [
  `## Classifier eval (${split} split)`,
  "",
  `Prompt ${PROMPT_VERSION}, run ${captured.slice(0, 10)}. ${rows.length} labeled videos, ${unavailable} no longer available. Labels: format and hook type by one maintainer; app from the maintainers' sheet. Aggregates only.`,
  "",
  "| Model | Field | Correct | Accuracy | 95% Wilson interval |",
  "| --- | --- | --- | --- | --- |",
];
const formatCorrect: Record<string, boolean[]> = {};
const cost: Record<string, number> = {};
for (const m of models) {
  const mine = outs.filter((o) => o.model === m);
  const pairs = (
    f: (c: Classification) => string | null,
    truth: (r: Record<string, string>) => string,
  ) =>
    mine.map(
      (o) =>
        [truth(byN.get(o.n) as Record<string, string>), o.output ? f(o.output) : null] as [
          string,
          string | null,
        ],
    );
  const appPairs = mine.map((o) => {
    const t = norm((byN.get(o.n) as Record<string, string>).app ?? "");
    const p = o.output?.app.name ? norm(o.output.app.name) : "";
    return [t || null, t && p && (p.includes(t) || t.includes(p)) ? t : p] as [
      string | null,
      string | null,
    ];
  });
  for (const res of [
    fieldAccuracy("app name", appPairs),
    fieldAccuracy(
      "format",
      pairs(
        (c) => c.format,
        (r) => r.format as string,
      ),
    ),
    fieldAccuracy(
      "hook type",
      pairs(
        (c) => c.hook.type,
        (r) => r.hook_type as string,
      ),
    ),
  ])
    lines.push(
      `| ${m} | ${res.field} | ${res.correct}/${res.n} | ${pct(res.accuracy)} | ${pct(res.ci[0])} to ${pct(res.ci[1])} |`,
    );
  const flags = mine.filter(
    (o) => o.output && (o.output.flags.apparent_minor || o.output.flags.sensitive),
  ).length;
  lines.push(`| ${m} | flagged minor or sensitive | ${flags}/${mine.length} | - | - |`);
  formatCorrect[m] = rows.map((r) => {
    const o = mine.find((x) => x.n === r.n);
    return Boolean(o?.output && norm(o.output.format) === norm(r.format as string));
  });
  cost[m] = mine.reduce((s, o) => s + o.cost, 0) / Math.max(1, mine.length);
}
const [a, b] = models as [ModelId, ModelId];
const pick = pickModel(
  { model: a, formatCorrect: formatCorrect[a] ?? [], usdPerVideo: cost[a] ?? 0 },
  { model: b, formatCorrect: formatCorrect[b] ?? [], usdPerVideo: cost[b] ?? 0 },
);
lines.push(
  "",
  `Average cost per video: ${models.map((m) => `${m} US$${(cost[m] ?? 0).toFixed(4)}`).join(", ")}.`,
  "",
  `Model: ${pick.winner}. ${pick.reason}.`,
);
if (testRetest.format.n)
  lines.push(
    "",
    `Test-retest (same labeler, blind relabel of ${testRetest.format.n} videos): format ${pct(testRetest.format.rate)} (${pct(wilson(testRetest.format.same, testRetest.format.n)[0])} to ${pct(wilson(testRetest.format.same, testRetest.format.n)[1])}), hook type ${pct(testRetest.hook.rate)}.${testRetest.format.rate < 0.6 ? " Under 0.6: merge format classes before trusting format labels." : ""}`,
  );
lines.push("", `Spent: US$${budget.spentUsd.toFixed(3)}.`);

const results = readFileSync("RESULTS.md", "utf8");
const start = `<!-- classifier-eval-${split}:start -->`;
const end = `<!-- classifier-eval-${split}:end -->`;
const block = `${start}\n${lines.join("\n")}\n${end}`;
writeFileSync(
  "RESULTS.md",
  results.includes(start)
    ? results.replace(new RegExp(`${start}[\\s\\S]*?${end}`), block)
    : `${results.trimEnd()}\n\n${block}\n`,
);
console.log(`\n${lines.join("\n")}`);
console.log(`\nwinner: ${pick.winner}`);
