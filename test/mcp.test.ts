import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IndexDoc } from "../src/index/schema.ts";
import { createMcpServer, INSTRUCTIONS, TOOLS } from "../src/mcp/server.ts";
import { DEMO, runDemo } from "../src/ops/demo.ts";
import { exportDerived, storeDemoLabels } from "../src/ops/formats.ts";

async function connect(deps: Parameters<typeof createMcpServer>[0]) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer(deps);
  await server.connect(a);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(b);
  return client;
}

async function demoIndex(): Promise<IndexDoc> {
  const out = await runDemo();
  storeDemoLabels(out.db, DEMO.labels, DEMO.apps, DEMO.captured_at);
  return { ...exportDerived(out.db, out.runId, {}), kind: "dump" };
}

const text = (r: unknown) => JSON.stringify(r);
// the GitHub org is named ugcscale: a repo link is not a CTA, a ugcscale.app link is
const CTA = /(?<!notafluke\.)ugcscale\.app|ugcraid|utm_/i;

describe("MCP server", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => {
      throw new Error("network is not allowed in this test");
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists 5 read-only tools with the names, titles and descriptions of the spec", async () => {
    const c = await connect({
      dbPath: join(mkdtempSync(join(tmpdir(), "nf-mcp-")), "none.sqlite"),
      env: {},
    });
    const { tools } = await c.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(TOOLS).sort());
    for (const t of tools) {
      const spec = TOOLS[t.name as keyof typeof TOOLS];
      expect(t.description).toBe(spec.description);
      expect(t.title).toBe(spec.title);
      expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      expect(t.description).toMatch(/Use when|Use after/);
    }
    expect(INSTRUCTIONS.length).toBeLessThan(2048);
    expect(text(tools)).not.toMatch(CTA);
  });

  it("answers every tool without keys or network, and no output has a CTA", async () => {
    const c = await connect({
      dbPath: join(mkdtempSync(join(tmpdir(), "nf-mcp-")), "none.sqlite"),
      env: {},
    });
    const calls = [
      { name: "notafluke_list_tiktok_formats", arguments: {} },
      { name: "notafluke_list_tiktok_formats", arguments: { source: "local" } },
      { name: "notafluke_get_format", arguments: { format_id: "pov_skit.pov_scenario" } },
      {
        name: "notafluke_search_ugc_playbook",
        arguments: { query: "green screen hook", lang: "en" },
      },
      {
        name: "notafluke_search_ugc_playbook",
        arguments: { query: "carrusel antes y después", lang: "es", limit: 2 },
      },
      {
        name: "notafluke_estimate_scan_cost",
        arguments: { keywords: ["habit tracker app"], days: 30, max_videos: 60 },
      },
      {
        name: "notafluke_draft_creator_brief",
        arguments: {
          format_id: "green_screen.curiosity_gap",
          product: "a budget app",
          language: "es",
        },
      },
    ];
    for (const call of calls) {
      const r = await c.callTool(call);
      expect(r.isError, call.name).toBeFalsy();
      expect(text(r), call.name).not.toMatch(CTA);
      expect(text(r).length, call.name).toBeLessThan(8000);
    }
    const search = await c.callTool({
      name: "notafluke_search_ugc_playbook",
      arguments: { query: "carrusel antes y después", lang: "es", limit: 2 },
    });
    expect((search.structuredContent as { passages: unknown[] }).passages.length).toBeGreaterThan(
      0,
    );
    const est = await c.callTool({
      name: "notafluke_estimate_scan_cost",
      arguments: { keywords: ["a", "b"], days: 7, max_videos: 120 },
    });
    expect(
      (est.structuredContent as { usd_total_upper_bound: number }).usd_total_upper_bound,
    ).toBeGreaterThan(0);
    const bad = await c.callTool({
      name: "notafluke_get_format",
      arguments: { format_id: "nope.none" },
    });
    expect(bad.isError).toBe(true);
  });

  it("reads the public index on use and keeps handles and links out of it", async () => {
    const index = await demoIndex();
    const fetchIndex = vi.fn(async () => index);
    const c = await connect({
      fetchIndex,
      dbPath: join(mkdtempSync(join(tmpdir(), "nf-mcp-")), "none.sqlite"),
      env: {},
    });
    expect(fetchIndex).not.toHaveBeenCalled();
    const r = await c.callTool({
      name: "notafluke_list_tiktok_formats",
      arguments: { source: "index", status: "validated" },
    });
    const s = r.structuredContent as { formats: { format_id: string; evidence: string }[] };
    expect(s.formats.map((f) => f.format_id)).toContain("pov_skit.pov_scenario");
    expect(text(r)).not.toMatch(/nf_demo_|tiktok\.com|\d{15,}/);
    const g = await c.callTool({
      name: "notafluke_get_format",
      arguments: { format_id: "pov_skit.pov_scenario" },
    });
    expect(text(g)).not.toMatch(/nf_demo_|\d{15,}/);
    expect(fetchIndex).toHaveBeenCalledTimes(1);
  });

  it("returns the playbook page of a format and searches the playbook, never with a CTA", async () => {
    const c = await connect({
      fetchIndex: async () => {
        throw new Error("offline");
      },
      dbPath: join(mkdtempSync(join(tmpdir(), "nf-mcp-")), "none.sqlite"),
      env: {},
    });
    const g = await c.callTool({
      name: "notafluke_get_format",
      arguments: { format_id: "talking_head_story.pain_callout" },
    });
    const s = g.structuredContent as {
      playbook_md: string | null;
      canonical_url: string;
      license: string;
    };
    expect(s.playbook_md).toMatch(/to camera/);
    expect(s.playbook_md).not.toMatch(/TODO|<!--/);
    expect(s.canonical_url).toMatch(/\/formats\/talking_head_story\/$/);
    expect(s.license).toMatch(/CC BY 4\.0/);
    expect(text(g)).not.toMatch(CTA);
    const other = await c.callTool({
      name: "notafluke_get_format",
      arguments: { format_id: "pov_skit.pov_scenario" },
    });
    expect((other.structuredContent as { playbook_md: string | null }).playbook_md).toBeNull();
    const q = await c.callTool({
      name: "notafluke_search_ugc_playbook",
      arguments: { query: "brief template paid partnership label", limit: 5 },
    });
    expect(text(q)).toMatch(/Brief and creators/);
    expect(text(q)).not.toMatch(CTA);
  });

  it("paginates with a cursor", async () => {
    const index = await demoIndex();
    const rows = Array.from({ length: 23 }, (_, i) => ({
      ...(index.rows[0] as IndexDoc["rows"][number]),
      week: `2026-W${String(10 + i).padStart(2, "0")}`,
    }));
    const c = await connect({
      fetchIndex: async () => ({ ...index, rows }),
      dbPath: join(mkdtempSync(join(tmpdir(), "nf-mcp-")), "none.sqlite"),
      env: {},
    });
    const p1 = (await c.callTool({ name: "notafluke_list_tiktok_formats", arguments: {} }))
      .structuredContent as { formats: unknown[]; next_cursor: string };
    const p3 = (
      await c.callTool({ name: "notafluke_list_tiktok_formats", arguments: { cursor: "20" } })
    ).structuredContent as { formats: unknown[]; next_cursor: string | null };
    expect(p1.formats).toHaveLength(10);
    expect(p1.next_cursor).toBe("10");
    expect(p3.formats).toHaveLength(3);
    expect(p3.next_cursor).toBeNull();
  });
});
