// Data drop for a launch or an index edition (tareas/05, prompt 4): the headline number (fluke
// rate) with its n and period, and 3 images with no handles, video links or IDs. No cut is shown
// with n under 10. Reads the maintainers' local database and writes to a folder of your choice;
// the maintainer reviews before anything is posted.
//
//   node --experimental-strip-types scripts/drop.ts --db <index.sqlite> --dump <dump.json> --out <dir> [--days 120]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openDb } from "../src/db/index.ts";
import { flukeBy, flukeRate, MIN_CUT_N } from "../src/index/fluke.ts";
import { IndexDoc } from "../src/index/schema.ts";
import { labeledRows, latestRunId, runsInWindow } from "../src/pipeline/labeled.ts";

const arg = (n: string, d?: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? (process.argv[i + 1] as string) : d;
};
const dbPath = arg("db");
const dumpPath = arg("dump");
const outDir = arg("out");
if (!dbPath || !dumpPath || !outDir) {
  console.error("usage: drop.ts --db <index.sqlite> --dump <dump.json> --out <dir> [--days 120]");
  process.exit(2);
}
const db = openDb(dbPath);
const last = latestRunId(db);
if (!last) throw new Error("no runs in this database");
const videos = labeledRows(db, runsInWindow(db, last, Number(arg("days", "120"))));
const asOf = (
  db.prepare("SELECT MAX(captured_at) AS t FROM video_snapshots").get() as { t: string }
).t;
const dump = IndexDoc.parse(JSON.parse(readFileSync(dumpPath, "utf8")));

const head = flukeRate(videos, asOf);
const byMarket = flukeBy(videos, asOf, (v) => v.market);
const byCategory = flukeBy(videos, asOf, (v) => v.app_category);

// ---- SVG helpers (no fonts or scripts from outside; plain shapes and text) -------------------
const W = 1200;
const H = 675;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const svg = (
  title: string,
  sub: string,
  body: string,
  foot: string,
) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><title>${esc(title)}</title>
<rect width="${W}" height="${H}" fill="#fafaf7"/>
<text x="60" y="90" font-family="system-ui, sans-serif" font-size="40" font-weight="700" fill="#111">${esc(title)}</text>
<text x="60" y="135" font-family="system-ui, sans-serif" font-size="24" fill="#555">${esc(sub)}</text>
${body}
<text x="60" y="${H - 40}" font-family="system-ui, sans-serif" font-size="18" fill="#777">${esc(foot)}</text>
</svg>
`;
const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
const day = (s: string) => s.slice(0, 10);
const period = head.period
  ? `${day(head.period[0])} to ${day(head.period[1])}`
  : "no closed windows yet";
const foot = `notafluke, CC BY 4.0. Outlier = z >= 3 against the account's own baseline. Period ${period}.`;

function bars(rows: [string, number, number][], max = 1): string {
  const top = 190;
  const h = Math.min(70, (H - top - 110) / Math.max(rows.length, 1));
  return rows
    .map(([label, value, n], i) => {
      const y = top + i * h;
      const w = Math.max(2, (value / max) * 700);
      return `<text x="60" y="${y + h * 0.6}" font-family="system-ui, sans-serif" font-size="22" fill="#111">${esc(label)}</text>
<rect x="400" y="${y + h * 0.15}" width="${w}" height="${h * 0.6}" fill="#111"/>
<text x="${410 + w}" y="${y + h * 0.6}" font-family="system-ui, sans-serif" font-size="22" fill="#111">${esc(`${pct(value)} (n = ${n})`)}</text>`;
    })
    .join("\n");
}

mkdirSync(outDir, { recursive: true });
const images: string[] = [];

// 1. the headline
images.push("1-fluke-rate.svg");
writeFileSync(
  join(outDir, "1-fluke-rate.svg"),
  svg(
    head.rate === null
      ? "Fluke rate: not enough closed windows yet"
      : `${pct(head.rate)} of app TikTok outliers were flukes`,
    `Outlier videos whose format did not reach 3 independent accounts within 28 days (n = ${head.n})`,
    head.n >= MIN_CUT_N
      ? bars([
          ["fluke", head.rate ?? 0, head.n],
          ["repeated on 3+ units", 1 - (head.rate ?? 0), head.n],
        ])
      : `<text x="60" y="300" font-family="system-ui, sans-serif" font-size="28" fill="#111">n = ${head.n}: under ${MIN_CUT_N}, not shown</text>`,
    foot,
  ),
);

// 2. validated formats this week: hits over units
const validated = dump.rows.filter((r) => r.status === "validated");
const rows = validated.slice(0, 6);
const days = Number(arg("days", "120"));
images.push("2-validated-formats.svg");
writeFileSync(
  join(outDir, "2-validated-formats.svg"),
  svg(
    `${validated.length} validated format${validated.length === 1 ? "" : "s"}${validated.length > rows.length ? ` (top ${rows.length} shown)` : ""}`,
    `Units that hit over units that tried, from ${dump.n_videos} classified app promos in the ${days} days to ${day(asOf)}`,
    rows
      .map((r, i) => {
        const y = 210 + i * 70;
        return `<text x="60" y="${y}" font-family="system-ui, sans-serif" font-size="24" fill="#111">${esc(`${r.format_id} (${r.market})`)}</text>
<text x="700" y="${y}" font-family="system-ui, sans-serif" font-size="24" fill="#111">${esc(`${r.units_bucket} of ${r.tried_bucket} units, ${r.apps} apps, lift ${r.lift_range}`)}</text>`;
      })
      .join("\n") ||
      `<text x="60" y="300" font-family="system-ui, sans-serif" font-size="28">No validated format this week</text>`,
    `notafluke, CC BY 4.0. Validated: 3+ independent accounts from 2+ apps. Ranges only; no handles or links.`,
  ),
);

// 3. a cut with n >= 10 per group: markets if 2+ known ones qualify, else app categories
const knownMarkets = Object.fromEntries(Object.entries(byMarket).filter(([k]) => k !== "unknown"));
const cut =
  Object.keys(knownMarkets).length >= 2 ? ["market", knownMarkets] : ["app category", byCategory];
const cutRows = Object.entries(cut[1] as Record<string, ReturnType<typeof flukeRate>>)
  .sort((a, b) => b[1].n - a[1].n)
  .slice(0, 6)
  .map(([k, r]) => [k, r.rate ?? 0, r.n] as [string, number, number]);
images.push("3-fluke-by-group.svg");
writeFileSync(
  join(outDir, "3-fluke-by-group.svg"),
  svg(
    `Fluke rate by ${cut[0]}`,
    cutRows.length
      ? `Only groups with ${MIN_CUT_N} or more outliers`
      : `No ${cut[0]} has ${MIN_CUT_N} or more outliers yet`,
    bars(cutRows),
    foot,
  ),
);

const drop = {
  headline: {
    fluke_rate: head.rate,
    n: head.n,
    censored: head.censored,
    period: head.period,
    as_of: asOf,
  },
  by_market: byMarket,
  by_category: byCategory,
  index_week: dump.week,
  validated_formats: rows.map((r) => r.pattern_key),
  min_cut_n: MIN_CUT_N,
  images,
};
writeFileSync(join(outDir, "drop.json"), `${JSON.stringify(drop, null, 2)}\n`);
console.log(
  `fluke rate ${pct(head.rate)} (n = ${head.n}, ${head.censored} still open), period ${period}; ${images.length} images in ${outDir}`,
);
