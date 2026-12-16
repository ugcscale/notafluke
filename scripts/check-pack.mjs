// Fails if the npm package would ship anything outside the allowlist or anything private:
// keys, .env files, databases, raw recordings, real TikTok links or emails.
// Run after `npm run build`: node scripts/check-pack.mjs
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const out = execSync("npm pack --dry-run --json", { encoding: "utf8" });
const [pack] = JSON.parse(out.slice(out.indexOf("[")));
const files = pack.files.map((f) => f.path);

const allowed = [
  /^dist\/[\w.-]+\.(mjs|d\.mts)$/,
  /^taxonomy\/(formats|hooks)\.yaml$/,
  /^cohorts\/v\d+\.json$/,
  /^(package\.json|README\.md|LICENSE)$/,
  /^site\/src\/content\/docs\/[\w/-]+\.md$/,
];
const forbidden = [
  [/(sk-or-v1-|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,})/, "an API key"],
  [/(SCRAPECREATORS_API_KEY|OPENROUTER_API_KEY)\s*=(?!=)\s*["']?[\w-]{12,}/, "a key assignment"],
  [/tiktok\.com\/@(?!nf_)[\w.]+\/video\/\d+/, "a real TikTok video link"],
  [/[\w.+-]+@(gmail|hotmail|outlook|yahoo)\.com/i, "a personal email"],
];

const problems = [];
for (const f of files) {
  if (!allowed.some((re) => re.test(f))) problems.push(`${f}: not in the package allowlist`);
  const text = readFileSync(f, "utf8");
  for (const [re, what] of forbidden) if (re.test(text)) problems.push(`${f}: contains ${what}`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  `npm pack: ${files.length} files, ${(pack.size / 1024).toFixed(0)} KB, nothing private`,
);
