// Adds UGC Formats posts (src/index/ugcformats.ts) to the week's seeds, next to the hooks page feed.
// Signed out and keyless, one request every 3 s (their limit is 60 a minute). If the API fails, the
// feed alone is written and the week goes on.
//
//   node --experimental-strip-types scripts/ugcformats-seeds.ts --feed <hooks.json> \
//     --feed-since <iso> --since <iso> --out <seeds.json> [--max 80] [--stats <stats.json>]
// --max keeps the most viewed UGC Formats posts, so the week stays under its --max-usd cap.
import { readFileSync, writeFileSync } from "node:fs";
import {
  type HooksPageRow,
  rowsFromUgcFormats,
  UGCFORMATS_API,
  UGCFORMATS_QUERIES,
} from "../src/index/ugcformats.ts";

const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const feedPath = arg("feed");
const feedSince = arg("feed-since");
const since = arg("since");
const out = arg("out");
const max = Number(arg("max") ?? 80);
const statsPath = arg("stats");
if (!feedPath || !feedSince || !since || !out) {
  console.error(
    "usage: ugcformats-seeds.ts --feed <hooks.json> --feed-since <iso> --since <iso> --out <file>",
  );
  process.exit(2);
}

const feed = (JSON.parse(readFileSync(feedPath, "utf8")) as { hooks?: Record<string, unknown>[] })
  .hooks;
if (!Array.isArray(feed)) throw new Error("expected the hooks page JSON: { hooks: [...] }");
const from = Date.parse(feedSince);
const feedRows = feed.filter((h) => Date.parse(String(h.date ?? "")) >= from);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rows: HooksPageRow[] = [];
let failed = 0;
for (const q of UGCFORMATS_QUERIES) {
  const params = new URLSearchParams({
    kind: "app",
    platform: "TikTok",
    sort: "newest",
    posted: "30",
    limit: "24",
    ...q,
  });
  try {
    let res = await fetch(`${UGCFORMATS_API}?${params}`, {
      headers: { "user-agent": "notafluke (+https://github.com/ugcscale/notafluke)" },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 429) {
      await sleep(Math.min(Number(res.headers.get("retry-after")) || 60, 120) * 1000);
      res = await fetch(`${UGCFORMATS_API}?${params}`, {
        headers: { "user-agent": "notafluke (+https://github.com/ugcscale/notafluke)" },
        signal: AbortSignal.timeout(30_000),
      });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { formats?: unknown[] };
    rows.push(...rowsFromUgcFormats(body.formats ?? [], since));
  } catch (e) {
    failed++;
    console.error(`ugcformats ${params.toString()}: ${(e as Error).message}`);
  }
  await sleep(3000);
}
const unique = [...new Map(rows.map((r) => [r.link, r])).values()]
  .sort((a, b) => b.views - a.views)
  .slice(0, max);
writeFileSync(out, JSON.stringify({ hooks: [...feedRows, ...unique] }));
if (statsPath)
  writeFileSync(
    statsPath,
    JSON.stringify({
      hooks_page: feedRows.length,
      ugcformats: unique.length,
      ugcformats_queries: UGCFORMATS_QUERIES.length - failed,
    }),
  );
console.error(
  `seeds: ${feedRows.length} from the hooks page, ${unique.length} from UGC Formats (${UGCFORMATS_QUERIES.length - failed} of ${UGCFORMATS_QUERIES.length} queries answered)`,
);
