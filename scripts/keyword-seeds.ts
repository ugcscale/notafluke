// Adds TikTok keyword search posts (src/index/keywords.ts) to the week's seeds. One search page per
// keyword (1 ScrapeCreators credit each), rotating through the private list by week. Accounts already
// in the seeds are skipped, so each keyword row brings a new account. If the key is missing or every
// search fails, the seeds are written unchanged and the week goes on.
//
//   node --experimental-strip-types scripts/keyword-seeds.ts --in <seeds.json> --out <seeds.json> \
//     --keywords <file> --since <iso> --week <n> [--n 30] [--max 30] [--min-views 10000] [--stats <file>]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  parseKeywords,
  pickKeywords,
  rowsFromKeywordSearch,
  topPerAccount,
} from "../src/index/keywords.ts";
import type { HooksPageRow } from "../src/index/ugcformats.ts";

const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const inPath = arg("in");
const out = arg("out");
const kwPath = arg("keywords");
const since = arg("since");
const week = Number(arg("week") ?? 0);
const n = Number(arg("n") ?? 30);
const max = Number(arg("max") ?? 30);
const minViews = Number(arg("min-views") ?? 10000);
const statsPath = arg("stats");
if (!inPath || !out || !kwPath || !since) {
  console.error(
    "usage: keyword-seeds.ts --in <seeds> --out <seeds> --keywords <file> --since <iso>",
  );
  process.exit(2);
}

const seeds = JSON.parse(readFileSync(inPath, "utf8")) as { hooks: Record<string, unknown>[] };
const handleOf = (link: unknown) => String(link ?? "").split("/")[3] ?? "";
const known = new Set(seeds.hooks.map((h) => handleOf(h.link)));
const key = process.env.SCRAPECREATORS_API_KEY;
const keywords = existsSync(kwPath)
  ? pickKeywords(parseKeywords(readFileSync(kwPath, "utf8")), week, n)
  : [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rows: HooksPageRow[] = [];
let answered = 0;
let credits = 0;
for (const k of key ? keywords : []) {
  const url = new URL("https://api.scrapecreators.com/v1/tiktok/search/keyword");
  url.searchParams.set("query", k.keyword);
  url.searchParams.set("date_posted", "this-week");
  url.searchParams.set("region", k.region);
  url.searchParams.set("trim", "true");
  try {
    const res = await fetch(url, {
      headers: { "x-api-key": key as string },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { search_item_list?: unknown[]; credits_charged?: number };
    credits += typeof body.credits_charged === "number" ? body.credits_charged : 1;
    answered++;
    rows.push(...rowsFromKeywordSearch(body.search_item_list ?? [], k, since, minViews));
  } catch (e) {
    // never print the keyword list: it stays on the server
    console.error(`keyword search ${answered + 1}: ${(e as Error).message}`);
  }
  await sleep(500);
}
const fresh = topPerAccount(
  rows.filter((r) => !known.has(handleOf(r.link))),
  max,
);
writeFileSync(out, JSON.stringify({ hooks: [...seeds.hooks, ...fresh] }));
if (statsPath) {
  const prev = existsSync(statsPath) ? JSON.parse(readFileSync(statsPath, "utf8")) : {};
  writeFileSync(
    statsPath,
    JSON.stringify({
      ...prev,
      keyword_search: fresh.length,
      keywords_searched: answered,
      keyword_credits: credits,
      markets_searched: [...new Set(keywords.map((k) => k.region))].sort(),
    }),
  );
}
console.error(
  `seeds: ${fresh.length} from keyword search (${answered} of ${keywords.length} keywords answered, ${credits} credits)`,
);
