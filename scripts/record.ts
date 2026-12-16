// Records a few real ScrapeCreators responses into fixtures/raw/ (gitignored) to check field shapes.
// Spends at most 30 credits and asks first. Run: npm run record -- "habit tracker app" US
import { mkdirSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Budget } from "../src/adapters/budget.ts";
import { createHttp } from "../src/adapters/http.ts";
import {
  createScrapeCreators,
  DEFAULT_USD_PER_CREDIT,
  listOf,
} from "../src/adapters/scrapecreators.ts";
import { loadDotEnv } from "../src/config.ts";

const MAX_CREDITS = 30;
loadDotEnv(process.env);
const key = process.env.SCRAPECREATORS_API_KEY;
if (!key) throw new Error("SCRAPECREATORS_API_KEY is missing");
const query = process.argv[2] ?? "habit tracker app";
const region = process.argv[3] ?? "US";
const profiles = Number(process.argv[4] ?? 3);
const planned = 2 + profiles;
if (planned > MAX_CREDITS) throw new Error(`plan uses ${planned} credits, cap is ${MAX_CREDITS}`);

if (!process.argv.includes("--yes")) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(
    `Record "${query}" (${region}): about ${planned} credits, cap ${MAX_CREDITS}. Continue? [y/N] `,
  );
  rl.close();
  if (!/^y/i.test(a)) process.exit(1);
}

const calls: { endpoint: string; credits: number; items: number; ms: number }[] = [];
const budget = new Budget(MAX_CREDITS * DEFAULT_USD_PER_CREDIT);
const sc = createScrapeCreators({
  apiKey: key,
  http: createHttp(),
  budget,
  onCall: (c) => calls.push(c),
});
const dir = "fixtures/raw";
mkdirSync(dir, { recursive: true });
const save = (name: string, body: unknown) =>
  writeFileSync(`${dir}/${name}.json`, JSON.stringify(body, null, 2));

const before = await sc.creditBalance();
const kw = await sc.searchKeyword({ query, region, date_posted: "this-month" });
save("search-keyword", kw.raw);
const top = await sc.searchTop({ query, region, publish_time: "this-month" });
save("search-top", top.raw);
const authors = [
  ...new Set(
    [...kw.items, ...top.items]
      .map((i) => (i.author as Record<string, unknown>)?.unique_id)
      .filter(Boolean),
  ),
].slice(0, profiles);
for (const [n, handle] of authors.entries())
  save(`profile-videos-${n}`, (await sc.profileVideos({ handle: String(handle) })).raw);
const after = await sc.creditBalance();

const summary = {
  recorded_at: new Date().toISOString(),
  query_region: region,
  credits_before: before,
  credits_after: after,
  credits_used: before !== null && after !== null ? before - after : null,
  calls,
  page_sizes: { keyword: listOf(kw.raw as Record<string, unknown>).length, top: top.items.length },
};
save("summary", summary);
console.log(JSON.stringify(summary, null, 2));
