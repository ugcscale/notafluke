// Writes data/updates/<week>.json: what this week's run looked at (seeds by source, accounts,
// markets searched, spend) and what changed against the previous snapshot. Counts and pattern keys
// only. Run by scripts/weekly-index.sh before the new snapshot replaces data/latest.json.
//
//   node --experimental-strip-types scripts/weekly-update.ts --dump <dump.json> --snapshots <dir> \
//     --seeds <seeds.json> [--stats <stats.json>] [--db <index.sqlite>] --out <file> [--summary <file>]
// The previous week is the newest snapshot in <dir> older than the dump's week.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { UPDATE_SCHEMA_VERSION, UpdateDoc } from "../src/index/schema.ts";

const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const read = (p: string | undefined) =>
  p && existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>) : null;
const dumpPath = arg("dump");
const out = arg("out");
if (!dumpPath || !out) {
  console.error(
    "usage: weekly-update.ts --dump <dump.json> --out <file> [--prev --seeds --stats --db]",
  );
  process.exit(2);
}
type Row = { pattern_key: string; status: string };
const dump = read(dumpPath) as { week: string; n_videos: number; rows: Row[] };
const snapDir = arg("snapshots");
const prevFile =
  snapDir && existsSync(snapDir)
    ? readdirSync(snapDir)
        .filter((f) => /^\d{4}-W\d{2}\.json$/.test(f) && f < `${dump.week}.json`)
        .sort()
        .at(-1)
    : undefined;
const prev = (prevFile ? read(join(snapDir as string, prevFile)) : null) as { rows?: Row[] } | null;
const stats = read(arg("stats")) ?? {};
const seeds = (read(arg("seeds"))?.hooks ?? []) as { link?: string }[];

const keys = (rows: Row[] | undefined) =>
  new Set((rows ?? []).filter((r) => r.status === "validated").map((r) => r.pattern_key));
const now = keys(dump.rows);
const before = keys(prev?.rows);
const num = (v: unknown) => (typeof v === "number" ? v : null);

let spent: number | null = null;
const dbPath = arg("db");
if (dbPath && existsSync(dbPath)) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const r = db
    .prepare(
      "SELECT spent_usd FROM runs WHERE command IN ('index', 'run') ORDER BY started_at DESC LIMIT 1",
    )
    .get() as { spent_usd?: number } | undefined;
  db.close();
  if (typeof r?.spent_usd === "number") spent = Math.round(r.spent_usd * 100) / 100;
}

const doc = UpdateDoc.parse({
  schema_version: UPDATE_SCHEMA_VERSION,
  week: dump.week,
  generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  seeds: {
    hooks_page: num(stats.hooks_page),
    ugcformats: num(stats.ugcformats),
    keyword_search: num(stats.keyword_search),
    store_charts: num(stats.store_charts),
  },
  markets_searched: Array.isArray(stats.markets_searched) ? stats.markets_searched : [],
  accounts: new Set(seeds.map((s) => String(s.link ?? "").split("/")[3])).size,
  n_videos: dump.n_videos,
  pattern_rows: dump.rows.length,
  validated: now.size,
  new_patterns: [...now].filter((k) => !before.has(k)).sort(),
  dropped_patterns: [...before].filter((k) => !now.has(k)).sort(),
  spent_usd: spent,
  license: "CC-BY-4.0",
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(doc, null, 2)}\n`);
const summaryPath = arg("summary");
if (summaryPath) {
  const sd = doc.seeds;
  const list = (xs: string[]) => (xs.length ? xs.join(", ") : "none");
  writeFileSync(
    summaryPath,
    `Seeds: ${sd.hooks_page ?? "-"} hooks page, ${sd.ugcformats ?? "-"} UGC Formats, ${sd.keyword_search ?? "-"} keyword search, ${sd.store_charts ?? "-"} Apple charts (markets ${doc.markets_searched.join(", ") || "-"}); ${doc.accounts} accounts. ${doc.validated} validated; new: ${list(doc.new_patterns)}; dropped: ${list(doc.dropped_patterns)}. Spent US$${doc.spent_usd ?? "?"}.`,
  );
}
console.error(
  `update ${doc.week}: ${doc.validated} validated, ${doc.new_patterns.length} new, ${doc.dropped_patterns.length} dropped`,
);
