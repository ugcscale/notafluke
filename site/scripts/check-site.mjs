// Checks of the playbook (docs/spec/playbook.md, docs/spec/cta.md). Run: npm run check (in site/).
//   --release   also fail on any TODO (the docs-v1 tag)
// rules-guard  no TikTok links or handles, no numbers near "per day" / "per account"
// cta-check    ugcscale.app only with UTMs and only on pages with cta: true; never on start-here,
//              method or play-by-the-rules; no links to ugcraid.com
// parity       every page exists in English and in Spanish; Portuguese (pt-br/) is partial, but each
//              page there needs its English page
// length       hand-written pages up to 700 words
// trace-check  with a dictation in .dictation/<page>.txt, 70% of the page's word trigrams come from it
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const docs = join(here, "..", "src", "content", "docs");
const dictations = join(here, "..", "..", ".dictation");
const release = process.argv.includes("--release");
const GENERATED = new Set(["formats", "hooks", "contribute", "for-agents", "open-data", "updates"]);
const NO_CTA = new Set(["start-here", "method", "play-by-the-rules", "index"]);

const walk = (d) =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".md") || p.endsWith(".mdx") ? [p] : [];
  });

const problems = [];
const pages = walk(docs).map((p) => {
  const rel = relative(docs, p).replace(/\\/g, "/");
  const lang = /^(es|pt-br)\//.exec(rel)?.[1] ?? "en";
  const slug = rel.replace(/^(es|pt-br)\//, "").replace(/\.mdx?$/, "");
  const text = readFileSync(p, "utf8");
  const [, front = "", body = text] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? [];
  return { rel, lang, slug, front, body };
});

const prose = (body) =>
  body
    .replace(/<!-- gen:start [\s\S]*?<!-- gen:end -->/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

for (const p of pages) {
  const where = `${p.rel}`;
  // rules-guard
  // policy pages (community-guidelines, legal) are the only TikTok links allowed
  if (/tiktok\.com(?!\/(community-guidelines|legal)\/)/i.test(p.body))
    problems.push(`${where}: TikTok link`);
  if (/(^|[^\w.@/])@[A-Za-z0-9_.]{2,}/m.test(p.body)) problems.push(`${where}: @handle`);
  if (
    /\d[\d.,]*\s*([\p{L}\p{N}_]+\s+){0,3}(per|a|each|por|al|ao|cada)\s+(day|account|día|dia|cuenta|conta)\b/iu.test(
      p.body,
    )
  )
    problems.push(`${where}: a number near "per day" or "per account"`);
  // cta-check
  const cta = /^cta:\s*true\s*$/m.test(p.front);
  if (cta && NO_CTA.has(p.slug)) problems.push(`${where}: cta is not allowed on this page`);
  for (const m of p.body.matchAll(/https?:\/\/(www\.)?ugcscale\.app[^\s)"']*/g))
    if (!/utm_source=notafluke/.test(m[0]))
      problems.push(`${where}: ugcscale.app link without UTMs`);
  if (/ugcraid\.com/i.test(p.body))
    problems.push(`${where}: link to ugcraid.com (only the landing may link it)`);
  // length
  if (!GENERATED.has(p.slug) && words(prose(p.body)).length > 700)
    problems.push(`${where}: ${words(prose(p.body)).length} words (max 700)`);
  // release
  if (release && /TODO/.test(p.body)) problems.push(`${where}: TODO left`);
  // trace-check, only where the maintainer's dictation is on this machine
  const dict = join(
    dictations,
    `${p.lang === "en" ? "" : `${p.lang}-`}${p.slug.replace(/\//g, "-")}.txt`,
  );
  if (!GENERATED.has(p.slug) && existsSync(dict)) {
    const tri = (ws) => new Set(ws.slice(2).map((w, i) => `${ws[i]} ${ws[i + 1]} ${w}`));
    const page = [...tri(words(prose(p.body)))];
    const src = tri(words(readFileSync(dict, "utf8")));
    const share = page.length ? page.filter((t) => src.has(t)).length / page.length : 1;
    if (share < 0.7)
      problems.push(
        `${where}: ${Math.round(share * 100)}% of trigrams come from the dictation (min 70%)`,
      );
  }
}

// removal list (main only, as a CI secret): never print the names
if (process.env.NOTAFLUKE_EXCLUSIONS_JSON?.trim()) {
  const norm = (x) => x.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const list = JSON.parse(process.env.NOTAFLUKE_EXCLUSIONS_JSON).flatMap((e) =>
    typeof e === "string" ? [e] : [e.app, ...(e.aliases ?? [])],
  );
  const all = norm(pages.map((p) => p.body).join("\n"));
  const hits = list.filter(
    (n) => n && new RegExp(`\\b${norm(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(all),
  );
  if (hits.length)
    problems.push(`${hits.length} name(s) from the removal list appear in the playbook`);
}

// parity
const key = (p) => p.slug;
const en = new Set(pages.filter((p) => p.lang === "en").map(key));
const es = new Set(pages.filter((p) => p.lang === "es").map(key));
for (const s of en) if (!es.has(s)) problems.push(`es/${s}.md: missing Spanish page`);
for (const p of pages)
  if (p.lang !== "en" && !en.has(p.slug)) problems.push(`${p.rel}: missing English page`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
const todos = pages.filter((p) => /TODO\(maintainer\)/.test(p.body)).length;
console.log(
  `site checks: ${pages.length} pages ok${todos ? `, ${todos} with TODO(maintainer)` : ""}`,
);
