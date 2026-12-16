// Copies each competitor's text verbatim from a pinned source into tools/<id>.yaml
// (docs/spec/eval-tool-choice.md). Fails if a pinned source no longer matches its stored sha256:
// the maintainer decides whether to re-pin. A competitor text is never edited.
//
//   node --experimental-strip-types scripts/eval-tool-choice/fetch_tools.ts [--repin <id>]
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parse, stringify } from "yaml";

const DIR = "scripts/eval-tool-choice/tools";
interface Source {
  id: string;
  surface: string;
  source_url: string;
  extractor: "skill_description" | "json_description" | "registry_description";
}
const raw = (repo: string, sha: string, path: string) =>
  `https://raw.githubusercontent.com/${repo}/${sha}/${path}`;
const SOURCES: Source[] = [
  {
    id: "scrapecreators",
    surface: "SKILL.md description",
    source_url: raw(
      "ScrapeCreators/social-media-research-skills",
      "20905ed",
      "skills/outlier-post-finder/SKILL.md",
    ),
    extractor: "skill_description",
  },
  {
    id: "openshortform",
    surface: "plugin.json description",
    source_url: raw("Virlo-AI/openshortform", "3f9e8eb", ".claude-plugin/plugin.json"),
    extractor: "json_description",
  },
  {
    id: "rossark",
    surface: "SKILL.md description",
    source_url: raw("rossark0/rossark-viral-scout", "311f4d0", "SKILL.md"),
    extractor: "skill_description",
  },
  {
    id: "recon",
    surface: "SKILL.md description",
    source_url: raw("ottiwroteit/recon-skills", "0a74320", "recon-research/SKILL.md"),
    extractor: "skill_description",
  },
  {
    id: "lazyreel",
    surface: "MCP package description",
    source_url: raw("dylanpakd-cyber/lazyreel", "42b055d", "mcp/package.json"),
    extractor: "json_description",
  },
  {
    id: "viralapp",
    surface: "registry description",
    source_url:
      "https://registry.modelcontextprotocol.io/v0/servers?search=io.github.fmd-labs/viral-app&version=latest",
    extractor: "registry_description",
  },
  {
    id: "ugcmaxx",
    surface: "registry description",
    source_url:
      "https://registry.modelcontextprotocol.io/v0/servers?search=com.ugcmaxx/ugc-library&version=latest",
    extractor: "registry_description",
  },
  {
    id: "viral-format-research",
    surface: "SKILL.md description",
    source_url: raw(
      "arrrtem22/viral-format-research",
      "04d684a",
      "skills/viral-format-research/SKILL.md",
    ),
    extractor: "skill_description",
  },
];

function extract(kind: Source["extractor"], body: string): string {
  if (kind === "skill_description") {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(body)?.[1];
    if (!fm) throw new Error("no frontmatter");
    const d = parse(fm)?.description;
    if (typeof d !== "string") throw new Error("no description in frontmatter");
    return d.trim();
  }
  const j = JSON.parse(body);
  if (kind === "json_description") return String(j.description).trim();
  const s = j.servers?.at(-1);
  const d = (s?.server ?? s)?.description;
  if (typeof d !== "string") throw new Error("registry entry not found");
  return d.trim();
}

const repin = process.argv.includes("--repin")
  ? process.argv[process.argv.indexOf("--repin") + 1]
  : undefined;
let failed = 0;
for (const s of SOURCES) {
  const file = `${DIR}/${s.id}.yaml`;
  const r = await fetch(s.source_url);
  if (!r.ok) {
    console.error(`${s.id}: ${r.status} at ${s.source_url}`);
    failed++;
    continue;
  }
  const text = extract(s.extractor, await r.text());
  const sha256 = createHash("sha256").update(text).digest("hex");
  if (existsSync(file) && repin !== s.id) {
    const old = parse(readFileSync(file, "utf8"));
    if (old.sha256 !== sha256) {
      console.error(
        `${s.id}: source changed (stored ${old.sha256.slice(0, 12)}, now ${sha256.slice(0, 12)}). Re-pin with --repin ${s.id} after reading it.`,
      );
      failed++;
    }
    continue;
  }
  writeFileSync(
    file,
    stringify(
      {
        id: s.id,
        surface: s.surface,
        source_url: s.source_url,
        extractor: s.extractor,
        fetched_at: new Date().toISOString().slice(0, 10),
        sha256,
        text,
      },
      { lineWidth: 0 },
    ),
  );
  console.log(`${s.id}: saved (${text.length} characters)`);
}
process.exit(failed ? 1 : 0);
