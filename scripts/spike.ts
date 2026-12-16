// Spike: 20 real videos, both candidate models, text tier and video tier. Writes aggregates to
// docs/spike.md (no IDs, handles or hooks) and the raw outputs to fixtures/raw/ (gitignored).
// Spends 2 ScrapeCreators credits and up to US$0.40 on OpenRouter. Run: npm run spike -- --yes
import { writeFileSync } from "node:fs";
import { Budget } from "../src/adapters/budget.ts";
import { createHttp } from "../src/adapters/http.ts";
import { type Normalized, normalizeItem } from "../src/adapters/normalize.ts";
import { createScrapeCreators } from "../src/adapters/scrapecreators.ts";
import { withMedia } from "../src/classify/media.ts";
import { estimateUsd, MODELS, type ModelId, OUTPUT_TOKENS } from "../src/classify/models.ts";
import { classifyCall } from "../src/classify/openrouter.ts";
import { PROMPT_VERSION, SYSTEM_PROMPT, textInput } from "../src/classify/prompt.ts";
import type { Classification } from "../src/classify/schema.ts";
import { loadDotEnv } from "../src/config.ts";

interface Row {
  model: ModelId;
  tier: 1 | 2;
  id: string;
  ok: boolean;
  error: string | null;
  pt: number;
  ct: number;
  cost: number;
  est: number;
  ms: number;
  output?: Classification | null;
}

loadDotEnv(process.env);
if (!process.argv.includes("--yes")) throw new Error("spends money: pass --yes");
const budget = new Budget(0.4);
const http = createHttp();
const sc = createScrapeCreators({ apiKey: process.env.SCRAPECREATORS_API_KEY as string, http });
const or = { apiKey: process.env.OPENROUTER_API_KEY as string, http, budget };
const captured = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const NO_VIDEO = "Only the text above is available (no video).";

const pool: Normalized[] = [];
for (const q of ["habit tracker app", "budget app"]) {
  const p = await sc.searchTop({ query: q, region: "US", publish_time: "this-month" });
  for (const i of p.items) {
    const n = normalizeItem(i, { captured_at: captured, keyword_market: "US" });
    if (n && !n.video.is_ad && n.media_url && n.video.kind === "video") pool.push(n);
  }
}
const sample = pool.slice(0, 20);
const rows: Row[] = [];
const models = Object.keys(MODELS) as ModelId[];
for (const model of models) {
  for (const n of sample) {
    for (const tier of [1, 2] as const) {
      const est = estimateUsd(model, tier, n.video.duration_ms);
      const t0 = Date.now();
      const text = textInput(n.caption, n.video);
      try {
        const r =
          tier === 1
            ? await classifyCall(or, model, SYSTEM_PROMPT, [{ type: "text", text }], est)
            : await withMedia(n.media_url as string, (url) =>
                classifyCall(
                  or,
                  model,
                  SYSTEM_PROMPT,
                  [
                    { type: "text", text: text.replace(NO_VIDEO, "The video follows.") },
                    { type: "video_url", video_url: { url, processing: "static" } },
                  ],
                  est,
                ),
              );
        rows.push({
          model,
          tier,
          id: n.video.id,
          ok: Boolean(r.output),
          error: r.error,
          pt: r.promptTokens,
          ct: r.completionTokens,
          cost: r.costUsd,
          est,
          ms: Date.now() - t0,
          output: r.output,
        });
      } catch (e) {
        rows.push({
          model,
          tier,
          id: n.video.id,
          ok: false,
          error: (e as Error).message,
          pt: 0,
          ct: 0,
          cost: 0,
          est,
          ms: Date.now() - t0,
        });
      }
      process.stderr.write(".");
    }
  }
}
writeFileSync("fixtures/raw/spike-rows.json", JSON.stringify(rows, null, 1));

function agg(m: ModelId, tier: 1 | 2) {
  const r = rows.filter((x) => x.model === m && x.tier === tier);
  const sum = (f: (x: Row) => number) => r.reduce((s, x) => s + f(x), 0);
  const p = MODELS[m];
  const estTokens = sum((x) => (x.est - OUTPUT_TOKENS * p.output) / p.input);
  return {
    n: r.length,
    ok: r.filter((x) => x.ok).length,
    avgPrompt: Math.round(sum((x) => x.pt) / r.length),
    avgOut: Math.round(sum((x) => x.ct) / r.length),
    avgCost: sum((x) => x.cost) / r.length,
    total: sum((x) => x.cost),
    ratio: estTokens > 0 ? sum((x) => x.pt) / estTokens : 0,
    avgMs: sum((x) => x.ms) / r.length,
  };
}

function agree(field: (o: Classification) => string): string {
  const [a, b] = models;
  let same = 0;
  let n = 0;
  for (const x of rows.filter((r) => r.model === a && r.tier === 2 && r.output)) {
    const y = rows.find((r) => r.model === b && r.tier === 2 && r.id === x.id && r.output);
    if (!y?.output || !x.output) continue;
    n++;
    if (field(x.output) === field(y.output)) same++;
  }
  return `${same} of ${n}`;
}

const lines = [
  "# Classifier spike",
  "",
  `Run ${captured.slice(0, 10)} on ${sample.length} real TikTok videos found with two app keywords (US, top search), prompt ${PROMPT_VERSION}, through OpenRouter with \`data_collection: deny\` and \`zdr: true\`. Aggregates only: no video IDs, handles or hooks.`,
  "",
  "| Model | Tier | Valid output | Avg input tokens | Avg output tokens | Input tokens vs estimate | Avg cost | Total | Avg latency |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
];
for (const m of models)
  for (const t of [1, 2] as const) {
    const a = agg(m, t);
    lines.push(
      `| ${m} | ${t === 1 ? "text" : "video"} | ${a.ok}/${a.n} | ${a.avgPrompt} | ${a.avgOut} | ${(a.ratio * 100).toFixed(0)}% | US$${a.avgCost.toFixed(5)} | US$${a.total.toFixed(4)} | ${(a.avgMs / 1000).toFixed(1)} s |`,
    );
  }
lines.push(
  "",
  `Video tier, agreement between the two models on the same videos: format ${agree((o) => o.format)}, hook type ${agree((o) => o.hook.type)}, app detected or not ${agree((o) => String(o.app.name !== null))}. Agreement is not accuracy; accuracy comes from the labeled eval.`,
  "",
  `Errors: ${
    rows
      .filter((r) => !r.ok)
      .map((r) => `${r.model} tier ${r.tier}: ${r.error}`)
      .join("; ") || "none"
  }.`,
  "",
  `Total spent on OpenRouter: US$${budget.spentUsd.toFixed(4)}.`,
);
writeFileSync("docs/spike.md", `${lines.join("\n")}\n`);
console.log(`\n${lines.join("\n")}`);
