import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readConfig } from "../src/config.ts";
import { VERSION } from "../src/core/version.ts";
import { privacyNotice, writeConfig } from "../src/ops/init.ts";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const pkg = JSON.parse(read("package.json")) as { version: string; description?: string };

function frontmatter(md: string): Record<string, string> {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) throw new Error("no frontmatter");
  return parse(m[1] as string) as Record<string, string>;
}

describe("skill, plugin and marketplace", () => {
  const skill = read("skills/notafluke/SKILL.md");
  const fm = frontmatter(skill);
  const discovery = read("docs/spec/discovery.md");

  it("SKILL.md frontmatter is the v0 text of docs/spec/discovery.md", () => {
    const v0 = discovery.match(/v0:\n\n```yaml\n---\n([\s\S]*?)\n---\n```/);
    expect(v0).not.toBeNull();
    expect(fm).toEqual(parse(v0?.[1] as string));
    expect(fm.description?.length).toBeLessThan(1024);
    expect((fm.description?.length ?? 0) + (fm.when_to_use?.length ?? 0)).toBeLessThan(1536);
    expect(skill.split("\n").length).toBeLessThan(500);
  });

  it("every install command is pinned to the package version", () => {
    const plugin = JSON.parse(read(".claude-plugin/plugin.json"));
    const market = JSON.parse(read(".claude-plugin/marketplace.json"));
    expect(VERSION).toBe(pkg.version);
    expect(plugin.version).toBe(pkg.version);
    expect(market.plugins[0].version).toBe(pkg.version);
    expect(plugin.mcpServers.notafluke.args).toEqual(["-y", `notafluke@${pkg.version}`, "mcp"]);
    for (const m of skill.matchAll(/notafluke@([\w.-]+)/g)) expect(m[1]).toBe(pkg.version);
    expect(skill).toMatch(/notafluke@\d+\.\d+\.\d+/);
  });

  it("the plugin has its MCP server inline, no key settings and no bin/ at the root", () => {
    const plugin = JSON.parse(read(".claude-plugin/plugin.json"));
    expect(plugin.description).toBe(
      discovery.match(/`plugin\.json` description: (.+)/)?.[1]?.trim(),
    );
    expect(plugin.userConfig).toBeUndefined();
    expect(JSON.stringify(plugin)).not.toMatch(/API_KEY/);
    expect(existsSync(join(root, "bin"))).toBe(false);
  });

  it("no CTA in the skill or the plugin", () => {
    for (const f of [
      "skills/notafluke/SKILL.md",
      ".claude-plugin/plugin.json",
      ".claude-plugin/marketplace.json",
    ])
      expect(read(f)).not.toMatch(/(?<!notafluke\.)ugcscale\.app|ugcraid|utm_/i);
  });
});

describe("init", () => {
  it("writes the config readable only by its owner and keeps keys already saved", () => {
    const file = join(mkdtempSync(join(tmpdir(), "nf-init-")), "nested", "config.json");
    writeConfig({ SCRAPECREATORS_API_KEY: " sc_test " }, file);
    writeConfig({ OPENROUTER_API_KEY: "or_test" }, file);
    expect(readConfig(file).keys).toEqual({
      SCRAPECREATORS_API_KEY: "sc_test",
      OPENROUTER_API_KEY: "or_test",
    });
    if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it("shows the privacy routing it sends", () => {
    expect(privacyNotice()).toContain('"data_collection":"deny"');
    expect(privacyNotice()).toContain('"zdr":true');
  });
});
