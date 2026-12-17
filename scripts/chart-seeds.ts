// Adds posts about apps from the Apple top free charts (src/index/charts.ts) to the week's seeds.
// 3 free calls to Apple's public RSS, then one TikTok keyword search per picked app (1 ScrapeCreators
// credit each), from that app's country. Apps on the removal list are never searched. If anything
// fails, the seeds are written unchanged and the week goes on. Prints counts only.
//
//   node --experimental-strip-types scripts/chart-seeds.ts --in <seeds.json> --out <seeds.json> \
//     --since <iso> --week <n> [--n 15] [--max 15] [--min-views 5000] [--stores-db <stores.sqlite>] \
//     [--stats <file>]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  CHART_COUNTRIES,
  type ChartApp,
  chartUrl,
  cleanAppName,
  genreCategory,
  parseChart,
  pickChartApps,
} from "../src/index/charts.ts";
import { rowsFromKeywordSearch, topPerAccount } from "../src/index/keywords.ts";
import { isExcluded, parseExclusions } from "../src/index/public.ts";
import type { HooksPageRow } from "../src/index/ugcformats.ts";

const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const inPath = arg("in");
const out = arg("out");
const since = arg("since");
const week = Number(arg("week") ?? 0);
const n = Number(arg("n") ?? 15);
const max = Number(arg("max") ?? 15);
const minViews = Number(arg("min-views") ?? 5000);
const storesDb = arg("stores-db");
const statsPath = arg("stats");
if (!inPath || !out || !since) {
  console.error("usage: chart-seeds.ts --in <seeds> --out <seeds> --since <iso> --week <n>");
  process.exit(2);
}

const seeds = JSON.parse(readFileSync(inPath, "utf8")) as { hooks: Record<string, unknown>[] };
const handleOf = (link: unknown) => String(link ?? "").split("/")[3] ?? "";
const known = new Set(seeds.hooks.map((h) => handleOf(h.link)));
const exclusions = parseExclusions(process.env.NOTAFLUKE_EXCLUSIONS_JSON);
const key = process.env.SCRAPECREATORS_API_KEY;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const current: ChartApp[] = [];
for (const c of CHART_COUNTRIES) {
  try {
    const res = await fetch(chartUrl(c), { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    current.push(...parseChart(c, await res.json()));
  } catch (e) {
    console.error(`apple chart ${c}: ${(e as Error).message}`);
  }
  await sleep(3000);
}

// last week's ranks from the daily snapshots: the newest capture at least 6 days old
let before: Map<string, number> | null = null;
if (storesDb && existsSync(storesDb)) {
  const db = new DatabaseSync(storesDb, { readOnly: true });
  const cutoff = new Date(Date.now() - 6 * 86_400_000).toISOString();
  const at = (
    db.prepare("SELECT MAX(captured_at) AS at FROM charts WHERE captured_at <= ?").get(cutoff) as {
      at?: string | null;
    }
  )?.at;
  if (at) {
    before = new Map();
    for (const r of db
      .prepare(
        "SELECT country, app_id, rank FROM charts WHERE captured_at = ? AND chart = 'top-free'",
      )
      .all(at) as { country: string; app_id: string; rank: number }[])
      before.set(`${r.country.toUpperCase()}:${r.app_id}`, r.rank);
  }
  db.close();
}

const picked = pickChartApps(current, before, n, week, (name) => isExcluded(name, exclusions));
const rows: HooksPageRow[] = [];
let answered = 0;
let credits = 0;
for (const a of key ? picked : []) {
  const name = cleanAppName(a.name);
  const url = new URL("https://api.scrapecreators.com/v1/tiktok/search/keyword");
  url.searchParams.set("query", name);
  url.searchParams.set("date_posted", "this-month");
  url.searchParams.set("region", a.country);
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
    rows.push(
      ...rowsFromKeywordSearch(
        body.search_item_list ?? [],
        { category: genreCategory(a.genreId), keyword: name, region: a.country },
        since,
        minViews,
        { company: name, mentions: name },
      ),
    );
  } catch (e) {
    console.error(`app search ${answered + 1}: ${(e as Error).message}`);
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
      store_charts: fresh.length,
      chart_apps_searched: answered,
      chart_credits: credits,
      chart_risers: before !== null,
      markets_searched: [
        ...new Set([...(prev.markets_searched ?? []), ...picked.map((a) => a.country)]),
      ].sort(),
    }),
  );
}
console.error(
  `seeds: ${fresh.length} from the Apple charts (${answered} of ${picked.length} apps searched, ${credits} credits, ${before ? "risers first" : "no history yet, rotation"})`,
);
