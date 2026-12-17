// Validates every published index file: the strict schema plus the public guard (no TikTok
// links, handles, long IDs, emails or URLs, no cell under 3 units) and, when
// NOTAFLUKE_EXCLUSIONS_JSON is set, no app from the removal list.
//   npm run check-public                 every file in data/snapshots, data/updates and data/latest.json
//   npm run check-public -- <file>...    only these files
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkPublic, isExcluded, parseExclusions } from "../src/index/public.ts";
import { IndexDoc, UpdateDoc } from "../src/index/schema.ts";

const args = process.argv.slice(2);
const files = args.length
  ? args
  : [
      ...(existsSync("data/snapshots") ? readdirSync("data/snapshots") : [])
        .filter((f) => f.endsWith(".json"))
        .map((f) => join("data/snapshots", f)),
      ...(existsSync("data/updates") ? readdirSync("data/updates") : [])
        .filter((f) => f.endsWith(".json"))
        .map((f) => join("data/updates", f)),
      ...(existsSync("data/latest.json") ? ["data/latest.json"] : []),
    ];
const exclusions = parseExclusions(process.env.NOTAFLUKE_EXCLUSIONS_JSON);
let bad = 0;
for (const f of files) {
  const problems: string[] = [];
  const doc = JSON.parse(readFileSync(f, "utf8")) as unknown;
  if (f.replace(/\\/g, "/").includes("data/updates/")) {
    const u = UpdateDoc.safeParse(doc);
    if (!u.success)
      problems.push(
        `schema: ${u.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`,
      );
    else if (!f.endsWith(`${u.data.week}.json`))
      problems.push(`file name does not match week ${u.data.week}`);
    problems.push(...checkPublic(doc));
    if (problems.length) {
      bad++;
      console.error(`${f}: ${problems.join(", ")}`);
    }
    continue;
  }
  const parsed = IndexDoc.safeParse(doc);
  if (!parsed.success)
    problems.push(
      `schema: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`,
    );
  problems.push(...checkPublic(doc));
  if (parsed.success) {
    const name = f.replace(/\\/g, "/").split("/").pop() as string;
    if (/^\d{4}-W\d{2}\.json$/.test(name) && name !== `${parsed.data.week}.json`)
      problems.push(`file name ${name} does not match week ${parsed.data.week}`);
    const hits = parsed.data.rows
      .flatMap((r) => r.app_names)
      .filter((a) => isExcluded(a, exclusions));
    // never print the name of an app on the removal list
    if (hits.length) problems.push(`${hits.length} app name(s) on the removal list`);
  }
  if (problems.length) {
    bad++;
    console.error(`${f}: ${problems.join(", ")}`);
  }
}
console.log(`check-public: ${files.length} file(s), ${bad} refused`);
if (bad) process.exit(1);
