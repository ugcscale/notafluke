import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Labeled } from "../src/cluster/formats.ts";
import {
  checkPublic,
  isExcluded,
  isoWeek,
  parseExclusions,
  publicView,
  safeAppName,
} from "../src/index/public.ts";
import { IndexDoc } from "../src/index/schema.ts";
import { DEMO, runDemo } from "../src/ops/demo.ts";
import { exportDerived, formatsForRun, storeDemoLabels } from "../src/ops/formats.ts";
import { buildProgram } from "../src/program.ts";

let seq = 0;
function v(p: Partial<Labeled> & { author_id: string; app: string }): Labeled {
  seq++;
  return {
    id: String(7_300_000_000_000_000_000n + BigInt(seq)),
    author_handle: `nf_test_${p.author_id}`,
    app_category: "productivity",
    market: "US",
    format: "pov_skit",
    hook_type: "pov_scenario",
    hook_text: `a planted verbatim hook ${seq}`,
    music_id: `m${seq}`,
    duration_ms: 10_000 + seq,
    create_time: "2026-11-02T00:00:00Z",
    status: "outlier",
    multiple: 12.3,
    views: 123_456,
    followers: 4321,
    paid_disclosure: false,
    ...p,
  };
}

const ctx = { week: "2026-W45", provenance: "local_scan" as const };

describe("publicView", () => {
  it("keeps patterns on 3+ units only, in ranges, without IDs, handles, URLs or hooks", () => {
    const vs = [
      v({ author_id: "a1", app: "Fictional Notes" }),
      v({ author_id: "a2", app: "@nf_test_planted" }),
      v({ author_id: "a3", app: "https://www.tiktok.com/@nf_test_x/video/7100642235000000001" }),
      v({ author_id: "a4", app: "Other App 7100642235000000002" }),
      v({ author_id: "b1", app: "Single", format: "green_screen" }),
    ];
    const rows = publicView(vs, ctx);
    expect(rows).toHaveLength(1);
    const text = JSON.stringify(rows);
    for (const leak of [
      "nf_test_",
      "tiktok.com",
      "7100642235",
      "7300000000",
      "planted verbatim",
      "123456",
      "4321",
      "12.3",
    ])
      expect(text).not.toContain(leak);
    expect(rows[0]).toMatchObject({
      units_bucket: "4",
      views_range: "100k-500k",
      lift_range: "10-30x",
      followers_range: "1k-10k",
      app_names: ["Fictional Notes"],
    });
    expect(checkPublic({ rows })).toEqual([]);
  });

  it("a removal list drops the app before clustering", () => {
    const vs = ["A", "B", "C"].map((app, i) => v({ author_id: `e${i}`, app: `${app} Fit` }));
    expect(publicView(vs, ctx)).toHaveLength(1);
    const ex = parseExclusions(JSON.stringify(["a fit", { app: "x", aliases: ["B-Fit"] }]));
    expect(isExcluded("A Fit", ex)).toBe(true);
    expect(publicView(vs, { ...ctx, exclusions: ex })).toHaveLength(0);
  });

  it("splits markets: two markets never add up to one validated row", () => {
    const vs = [
      v({ author_id: "m1", app: "A" }),
      v({ author_id: "m2", app: "B" }),
      v({ author_id: "m3", app: "C", market: "BR" }),
    ];
    expect(publicView(vs, ctx)).toEqual([]);
  });

  it("the guard catches planted identifiers", () => {
    expect(checkPublic({ rows: [], x: "see @nf_test_someone" })).toContain("handle");
    expect(checkPublic({ rows: [], x: "tiktok.com/x" })).toContain("tiktok url");
    expect(checkPublic({ rows: [], x: "7100642235000000001" })).toContain(
      "long digit run (possible ID)",
    );
    expect(checkPublic({ rows: [{ units_bucket: "2" }] })).toContain("cell under 3 units");
    expect(safeAppName("Sleep Better")).toBe("Sleep Better");
    expect(safeAppName("@someone")).toBeNull();
    expect(isoWeek("2026-11-02T10:00:00Z")).toBe("2026-W45");
    expect(isoWeek("2027-01-01T00:00:00Z")).toBe("2026-W53");
  });
});

describe("export --derived", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => {
      throw new Error("network is not allowed in this test");
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("exports the demo in the index schema with model and prompt version, identically twice", async () => {
    const a = await runDemo();
    storeDemoLabels(a.db, DEMO.labels, DEMO.apps, DEMO.captured_at);
    const b = await runDemo();
    storeDemoLabels(b.db, DEMO.labels, DEMO.apps, DEMO.captured_at);
    const doc = IndexDoc.parse(exportDerived(a.db, a.runId, {}));
    expect(doc.kind).toBe("derived");
    expect(doc.model).toBe("demo-labels");
    expect(doc.prompt_version).toBe("demo");
    expect(doc.rows.map((r) => [r.format_id, r.status])).toEqual([
      ["pov_skit.pov_scenario", "validated"],
      ["demo_magic_moment.result_first", "validated"],
      ["green_screen.curiosity_gap", "validated"],
      ["slideshow_transformation.result_first", "single_app"],
    ]);
    expect(JSON.stringify(exportDerived(b.db, b.runId, {}))).toBe(JSON.stringify(doc));
    expect(checkPublic(doc)).toEqual([]);
    expect(JSON.stringify(doc)).not.toMatch(/nf_demo_|\d{15,}/);
  });

  it("a video flagged apparent_minor leaves every output", async () => {
    const out = await runDemo();
    storeDemoLabels(out.db, DEMO.labels, DEMO.apps, DEMO.captured_at);
    const before = formatsForRun(out.db, out.runId).clusters.find(
      (c) => c.format_id === "pov_skit.pov_scenario",
    );
    const id = before?.unit_list[0]?.videos[0] as string;
    const row = out.db.prepare("SELECT output FROM classifications WHERE video_id = ?").get(id) as {
      output: string;
    };
    const c = JSON.parse(row.output);
    c.flags.apparent_minor = true;
    out.db
      .prepare("UPDATE classifications SET output = ? WHERE video_id = ?")
      .run(JSON.stringify(c), id);
    const after = formatsForRun(out.db, out.runId);
    expect(after.labeled.some((l) => l.id === id)).toBe(false);
    expect(after.clusters.find((x) => x.format_id === "pov_skit.pov_scenario")?.hits).toBe(
      (before?.hits ?? 0) - 1,
    );
  });

  it("--dry-run writes nothing and uses no network", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nf-export-"));
    const file = join(dir, "out.json");
    const out: string[] = [];
    const err: string[] = [];
    await buildProgram({ out: (s) => out.push(s), err: (s) => err.push(s) }).parseAsync(
      ["export", "--derived", "--demo", "--dry-run", "--out", file],
      { from: "user" },
    );
    expect(existsSync(file)).toBe(false);
    expect(err.join("\n")).toMatch(/dry run: 4 pattern rows, would write/);
    expect(IndexDoc.parse(JSON.parse(out.join("\n"))).rows).toHaveLength(4);
  });
});

describe("publicView and other", () => {
  it("never publishes a pattern whose format or hook type is other", async () => {
    const { publicView } = await import("../src/index/public.ts");
    const base = {
      author_handle: null,
      app_category: "photo_video",
      market: "US" as const,
      hook_text: null,
      duration_ms: 20000,
      status: "outlier" as const,
      multiple: 20,
      views: 200_000,
      followers: 1000,
      paid_disclosure: false,
    };
    const vs = ["a", "b", "c", "d"].map((x, i) => ({
      ...base,
      id: x,
      author_id: x,
      app: i % 2 ? "Alpha" : "Beta",
      format: "app_output_showcase",
      hook_type: "other",
      music_id: `m${x}`,
      create_time: `2026-12-0${i + 1}T00:00:00Z`,
    }));
    expect(publicView(vs, { week: "2026-W51", provenance: "index" })).toEqual([]);
  });
});
