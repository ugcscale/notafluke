// Picks 10 rows of a dump deterministically for the 15-minute re-identification check
// (docs/spec/data-rules.md). The same week always gives the same sample.
//   npm run reid-sample -- --seed 2026-W51 [--file data/snapshots/2026-W51.json]
import { readFileSync } from "node:fs";
import { IndexDoc } from "../src/index/schema.ts";

const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const seed = arg("seed");
if (!seed) throw new Error("pass --seed <week>, for example 2026-W51");
const doc = IndexDoc.parse(
  JSON.parse(readFileSync(arg("file") ?? `data/snapshots/${seed}.json`, "utf8")),
);

// FNV-1a of seed + pattern_key: a stable order that does not depend on the row order
const h = (s: string) => {
  let x = 0x811c9dc5;
  for (const c of s) x = Math.imul(x ^ (c.codePointAt(0) as number), 0x01000193) >>> 0;
  return x;
};
const sample = [...doc.rows]
  .sort((a, b) => h(seed + a.pattern_key) - h(seed + b.pattern_key))
  .slice(0, 10);

console.log(`Re-identification check, ${doc.week} (seed ${seed}), ${sample.length} of ${doc.rows.length} rows

For 15 minutes, try to reach one specific video or account from each row using only what it
shows (TikTok search, Google, the apps' own pages). If you can, the dump does not ship: write
down which field made it possible and tighten that field before the next dump.
`);
for (const [i, r] of sample.entries())
  console.log(
    `${String(i + 1).padStart(2)}. ${r.pattern_key}  ${r.status}  units ${r.units_bucket} of ${r.tried_bucket}  apps ${r.app_names.join(", ") || "(none shown)"}  views ${r.views_range}  lift ${r.lift_range}  followers ${r.followers_range}`,
  );
console.log(`
Checklist
[ ] no row leads to a single video
[ ] no row leads to a single account
[ ] app names are businesses, not people
[ ] result written in the dump's PR (pass or what failed)`);
