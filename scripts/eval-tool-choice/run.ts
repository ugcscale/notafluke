// Trigger eval runner (docs/spec/eval-tool-choice.md). Without --yes it only checks the fail rules
// and prints the cost preflight; nothing is sent. With --yes it runs every variant x query x repeat
// through OpenRouter, caching by sha256(model + prompt), and stops at US$0.45 of real usage.
//
//   node --experimental-strip-types scripts/eval-tool-choice/run.ts [--repeats 5] [--cap 0.50] [--yes]
//
// Refuses a scored run while any query is a draft: the maintainer writes the final queries.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PRIVACY_ROUTING } from "../../src/classify/openrouter.ts";
import {
  bannedHits,
  buildTrial,
  checkClaims,
  DIR,
  jaccardClashes,
  loadBanned,
  loadQueries,
  loadTools,
  MAX_OUT,
  notaflukeText,
  type Price,
  parseChoice,
  preflightUsd,
  SYSTEM,
  sha256,
  toolsFor,
  VARIANTS,
} from "./lib.ts";
import { writeReport } from "./report.ts";

const arg = (n: string, d: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? (process.argv[i + 1] as string) : d;
};
const repeats = Number(arg("repeats", "5"));
const cap = Number(arg("cap", "0.50"));
const STOP_AT = 0.45;
const yes = process.argv.includes("--yes");

const spec = readFileSync("docs/spec/discovery.md", "utf8");
const queries = loadQueries();
const competitors = loadTools();
const prices = (
  JSON.parse(readFileSync(join(DIR, "prices.json"), "utf8")).models as Price[]
).filter((p) => !process.argv.includes("--model") || p.model === arg("model", ""));

// ---- fail rules --------------------------------------------------------------------------------
const problems: string[] = [];
const banned = loadBanned();
const shipped: Record<string, string> = {
  "SKILL v0": notaflukeText("v0", spec),
  "SKILL v1": notaflukeText("v1", spec),
};
const gen = "src/generated/discovery.json";
if (existsSync(gen)) {
  const d = JSON.parse(readFileSync(gen, "utf8"));
  shipped.instructions = d.instructions;
  for (const [k, v] of Object.entries(d.tools as Record<string, string>)) shipped[k] = v;
  shipped.pitch = d.pitch;
}
for (const [k, v] of Object.entries(shipped)) {
  const hits = bannedHits(v, banned);
  if (hits.length) problems.push(`${k}: banned wording (${hits.join(", ")})`);
}
for (const v of ["v0", "v1"] as const)
  problems.push(...checkClaims(v, notaflukeText(v, spec), (f) => readFileSync(f, "utf8")));
for (const c of jaccardClashes(spec, queries))
  problems.push(
    `when_to_use example "${c.example}" is too close to query ${c.query} (Jaccard ${c.j.toFixed(2)})`,
  );
const drafts = queries.filter((q) => q.status !== "final").length;
for (const split of ["dev", "test"]) {
  const pos = queries.filter((q) => q.expect === "notafluke" && q.split === split);
  if (pos.filter((q) => q.lang === "es").length < 3)
    problems.push(`${split}: fewer than 3 Spanish queries`);
  if (pos.filter((q) => q.lang === "pt").length < 1 && !drafts)
    problems.push(`${split}: no Portuguese query`);
}

// ---- preflight ---------------------------------------------------------------------------------
const prompts: string[] = [];
for (const v of VARIANTS) {
  const tools = toolsFor(v, competitors, spec);
  for (const q of queries)
    for (let r = 1; r <= repeats; r++) prompts.push(buildTrial(tools, q, r).user);
}
const est = preflightUsd(prompts, prices, 1);
console.log(
  `${prompts.length} prompts x ${prices.length} models (${prices.map((p) => p.model).join(", ")}): about US$${est.toFixed(3)} (cap US$${cap.toFixed(2)}, stop at US$${STOP_AT.toFixed(2)} real)`,
);
if (problems.length) console.error(`fail rules:\n- ${problems.join("\n- ")}`);
if (drafts)
  console.error(`${drafts} of ${queries.length} queries are drafts: write the final queries first`);
if (est > cap) console.error(`estimate over the cap: lower --repeats or drop a model`);
if (!yes || problems.length || drafts || est > cap)
  process.exit(problems.length || (yes && (drafts || est > cap)) ? 1 : 0);

// ---- run ---------------------------------------------------------------------------------------
const key = process.env.OPENROUTER_API_KEY;
if (!key) {
  console.error("OPENROUTER_API_KEY is not set");
  process.exit(1);
}
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const out = join(DIR, "results", stamp);
mkdirSync(out, { recursive: true });
const cacheFile = join(DIR, "results", "cache.json");
const cache: Record<string, { raw: string; in: number; out: number; cost: number }> = existsSync(
  cacheFile,
)
  ? JSON.parse(readFileSync(cacheFile, "utf8"))
  : {};
let spent = 0;
const log: Record<string, unknown>[] = [];

async function call(model: string, user: string) {
  const k = sha256(`${model}\n${SYSTEM}\n${user}`);
  if (cache[k]) return { ...cache[k], cached: true };
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: user },
      ],
      temperature: 0,
      max_tokens: MAX_OUT,
      reasoning: { effort: "minimal" },
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "choice",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["choice", "reason"],
            properties: { choice: { type: "string" }, reason: { type: "string" } },
          },
        },
      },
      provider: { ...PRIVACY_ROUTING, require_parameters: false },
      usage: { include: true },
    }),
  });
  const j = (await res.json()) as any;
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(j).slice(0, 200)}`);
  const r = {
    raw: String(j.choices?.[0]?.message?.content ?? ""),
    in: j.usage?.prompt_tokens ?? 0,
    out: j.usage?.completion_tokens ?? 0,
    cost: Number(j.usage?.cost ?? 0),
  };
  cache[k] = r;
  return { ...r, cached: false };
}

stop: for (const p of prices)
  for (const v of VARIANTS) {
    const tools = toolsFor(v, competitors, spec);
    for (const q of queries)
      for (let r = 1; r <= repeats; r++) {
        if (spent >= STOP_AT) {
          console.error(`stopped at US$${spent.toFixed(3)} of real usage`);
          break stop;
        }
        const t = buildTrial(tools, q, r);
        const res = await call(p.model, t.user);
        if (!res.cached) spent += res.cost;
        const choice = parseChoice(res.raw, t.letters);
        const pos = Object.entries(t.letters).find(([, id]) => id === "notafluke")?.[0] ?? null;
        log.push({
          model: p.model,
          variant: v,
          query: q.id,
          split: q.split,
          expect: q.expect,
          r,
          order: t.letters,
          notafluke_at: pos,
          choice,
          raw: res.raw,
          prompt_sha256: sha256(t.user),
          tokens_in: res.in,
          tokens_out: res.out,
          cost: res.cached ? 0 : res.cost,
        });
      }
  }

writeFileSync(cacheFile, JSON.stringify(cache));
writeFileSync(
  join(out, "config.json"),
  JSON.stringify(
    { repeats, cap, models: prices, spent_usd: spent, competitors: competitors.map((c) => c.id) },
    null,
    2,
  ),
);
writeFileSync(join(out, "raw.jsonl"), log.map((x) => JSON.stringify(x)).join("\n"));
writeReport(out, log as any);
console.log(`done: ${log.length} calls, US$${spent.toFixed(3)} real, report in ${out}/REPORT.md`);
