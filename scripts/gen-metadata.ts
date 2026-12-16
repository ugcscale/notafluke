// Generates every name and description an agent reads from docs/spec/discovery.md, the single
// source. Never edit the outputs by hand: edit the spec and run `npm run gen-metadata`.
// CI: npm run gen-metadata && git diff --exit-code (drift fails the build).
//
// Outputs: src/generated/discovery.json (MCP server instructions and tool descriptions),
// .claude-plugin/marketplace.json,
// server.json (MCP Registry), package.json description, keywords and mcpName,
// .claude-plugin/plugin.json, skills/notafluke/SKILL.md frontmatter, context7.json,
// .devin/wiki.json, glama.json, CITATION.cff and .github/about.json (GitHub About and topics,
// applied by the maintainer at launch).
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const spec = readFileSync("docs/spec/discovery.md", "utf8").replace(/\r\n/g, "\n");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const version: string = pkg.version;
const REPO = "https://github.com/ugcscale/notafluke";
const SITE = "https://notafluke.ugcscale.app";

const section = (title: string): string => {
  const m = new RegExp(`\\n## ${title}\\n([\\s\\S]*?)(?=\\n## |$)`).exec(spec);
  if (!m) throw new Error(`discovery.md: no section "${title}"`);
  return (m[1] as string).trim();
};
const tick = (text: string, label: string): string => {
  const m = new RegExp(`^- \`${label}\`[^:]*: \`([^\`]+)\``, "m").exec(text);
  if (!m) throw new Error(`discovery.md: no \`${label}\``);
  return m[1] as string;
};
const bullet = (text: string, label: string): string => {
  const line = text.split("\n").find((l) => l.startsWith(`- ${label}`));
  if (!line) throw new Error(`discovery.md: no bullet "${label}"`);
  return line.slice(line.indexOf(":") + 1).trim();
};

const pitch = section("One-line pitch");
const registry = section("MCP Registry");
const instructions = section("Server instructions");
const surfaces = section("package.json, GitHub and other surfaces");
const tools = Object.fromEntries(
  [...section("Tools").matchAll(/^- `(notafluke_[a-z_]+)`: (.+)$/gm)].map((m) => [m[1], m[2]]),
);
const skillV0 = /v0:\n\n```yaml\n(---\n[\s\S]*?\n---)\n```/.exec(
  section("SKILL.md frontmatter"),
)?.[1];
if (!skillV0) throw new Error("discovery.md: no SKILL.md v0 frontmatter");

const npmDescription = bullet(surfaces, "npm `description`");
const keywords = bullet(surfaces, "npm `keywords`").split(/,\s*/);
const about = bullet(surfaces, "GitHub About").replace(/^the one-line pitch plus /, "");
const topics = bullet(surfaces, "GitHub topics (20)").split(/,\s*/);
const pluginDescription = bullet(surfaces, "`plugin.json` description");
const registryName = tick(registry, "name");
const registryTitle = tick(registry, "title");
const registryDescription = tick(registry, "description");

// the rules of the spec, checked on what is generated
const problems: string[] = [];
if (instructions.length > 2048)
  problems.push(`server instructions: ${instructions.length} > 2048 characters`);
if (registryDescription.length > 100) problems.push("registry description over 100 characters");
if (Object.keys(tools).length !== 5)
  problems.push(`expected 5 tools, found ${Object.keys(tools).length}`);
const banned = /\b(best|#1|the only|official|you must|always call)\b/i;
for (const [k, v] of Object.entries({
  pitch,
  instructions,
  npmDescription,
  registryDescription,
  pluginDescription,
  ...tools,
}))
  if (banned.test(v as string))
    problems.push(`${k}: wording the spec does not allow (${(v as string).match(banned)?.[0]})`);
// known in the spec (get_format says "Use after" at character ~290): a warning until the
// trigger eval decides a new wording
for (const [name, d] of Object.entries(tools))
  if (!/Use (when|after)/.test((d as string).slice(0, 250)))
    console.warn(`warning: ${name} says when to use it after character 250`);
const skillDescription =
  /description: >-\n([\s\S]*?)\n[a-z_]+:/.exec(skillV0)?.[1]?.replace(/\s+/g, " ").trim() ?? "";
if (skillDescription.length > 1024) problems.push("SKILL.md description over 1,024 characters");
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

const out = (path: string, content: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};
const json = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`;

out("src/generated/discovery.json", json({ pitch, instructions, tools }));

out(
  "server.json",
  json({
    $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
    name: registryName,
    title: registryTitle,
    description: registryDescription,
    websiteUrl: SITE,
    repository: { url: REPO, source: "github" },
    version,
    packages: [
      {
        registryType: "npm",
        registryBaseUrl: "https://registry.npmjs.org",
        identifier: "notafluke",
        version,
        transport: { type: "stdio" },
        packageArguments: [{ type: "positional", value: "mcp" }],
        environmentVariables: [
          {
            name: "NOTAFLUKE_INDEX_URL",
            description: "Public index URL (default: the latest weekly dump on GitHub)",
            isRequired: false,
            isSecret: false,
          },
        ],
      },
    ],
  }),
);

const nextPkg = { ...pkg, description: npmDescription, keywords, mcpName: registryName };
out("package.json", json(nextPkg));

const plugin = JSON.parse(readFileSync(".claude-plugin/plugin.json", "utf8"));
out(
  ".claude-plugin/plugin.json",
  json({
    ...plugin,
    version,
    description: pluginDescription,
    mcpServers: { notafluke: { command: "npx", args: ["-y", `notafluke@${version}`, "mcp"] } },
  }),
);

const market = JSON.parse(readFileSync(".claude-plugin/marketplace.json", "utf8"));
out(
  ".claude-plugin/marketplace.json",
  json({
    ...market,
    metadata: {
      ...market.metadata,
      description: `${registryTitle}, as a Claude Code plugin with a skill and a read-only MCP server`,
    },
    plugins: market.plugins.map((p: Record<string, unknown>) =>
      p.name === "notafluke" ? { ...p, description: pluginDescription, version } : p,
    ),
  }),
);

const skill = readFileSync("skills/notafluke/SKILL.md", "utf8").replace(/\r\n/g, "\n");
out("skills/notafluke/SKILL.md", skill.replace(/^---\n[\s\S]*?\n---/, skillV0));

out(
  "context7.json",
  json({
    $schema: "https://context7.com/schema/context7.json",
    projectTitle: "notafluke",
    description: `${npmDescription} (CC BY 4.0)`,
    folders: ["site/src/content/docs", "docs/spec"],
    excludeFolders: ["site/src/content/docs/es", "data", "src", "test", "fixtures"],
    rules: [
      `The MCP server is installed pinned: npx -y notafluke@${version} mcp`,
      "Scans of a niche print a cost estimate before any paid call (notafluke run --dry-run)",
      "Format status (validated, single_app, candidate) is reported as the tools return it",
      "Index results carry no handles, video links or IDs",
      "Every tool is read-only: nothing is posted, downloaded or generated",
    ],
  }),
);

out(
  ".devin/wiki.json",
  json({
    repo_notes: [
      {
        content:
          "notafluke is read-only: it scores TikTok videos that promote apps against their own account's baseline (HookScore) and calls a format validated only when it repeats on 3+ independent accounts from 2+ apps. It does not predict virality. Specs of record are in docs/spec/.",
      },
    ],
    pages: [
      {
        title: "Overview",
        purpose: "What notafluke is, the CLI, the MCP server, the skill and the open index",
      },
      {
        title: "HookScore and independence",
        purpose:
          "docs/spec/hookscore.md and the independence and validation rules in docs/spec/pipeline.md",
      },
      {
        title: "MCP server and skill",
        purpose: "The five read-only tools, the skill and the plugin (docs/spec/discovery.md)",
      },
      {
        title: "Open weekly index",
        purpose:
          "How the weekly dump is built and what it never contains (docs/spec/data-rules.md, DATA.md)",
      },
    ],
  }),
);

out(
  "glama.json",
  json({ $schema: "https://glama.ai/mcp/schemas/server.json", maintainers: ["ugcscale"] }),
);

out(
  "CITATION.cff",
  `cff-version: 1.2.0
message: "If you use notafluke or its index, please cite it as below."
title: "notafluke"
abstract: ${JSON.stringify(pitch)}
type: software
authors:
  - name: "UGC Scale"
repository-code: "${REPO}"
url: "${SITE}"
license: MIT
version: "${version}"
keywords:
${keywords.map((k) => `  - ${k}`).join("\n")}
`,
);

out(".github/about.json", json({ description: `${pitch} ${about}`, homepage: SITE, topics }));

// the same formatting Biome would apply, so lint and the drift check agree
execSync(
  "npx biome format --write src/generated/discovery.json server.json package.json .claude-plugin/plugin.json .claude-plugin/marketplace.json context7.json .devin/wiki.json glama.json .github/about.json",
  { stdio: "ignore" },
);
console.log(
  `metadata generated from docs/spec/discovery.md (v${version}, ${Object.keys(tools).length} tools)`,
);
