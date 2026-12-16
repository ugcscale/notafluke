import { describe, expect, test } from "vitest";
import { fixturesProvider } from "../src/adapters/fixtures.ts";
import { openDb } from "../src/db/index.ts";
import { checkPublic } from "../src/index/public.ts";
import { IndexDoc } from "../src/index/schema.ts";
import { PAGE_CATEGORIES, pageCategory, seedsFromHooksPage } from "../src/index/seeds.ts";
import { DEMO } from "../src/ops/demo.ts";
import { exportDerived, exportDump, storeDemoLabels } from "../src/ops/formats.ts";
import { estimateCalls, runPipeline } from "../src/pipeline/run.ts";
import { COHORT_V0 } from "../src/score/v0.ts";

const link = (h: string, id: string) => `https://www.tiktok.com/@${h}/video/${id}`;

const handleOf = new Map<string, string>();
for (const [h, vids] of Object.entries(DEMO.profiles))
  for (const v of vids) handleOf.set(v.id as string, h);
const page = {
  hooks: Object.entries(DEMO.labels).map(([id, l]) => ({
    link: link(handleOf.get(id) as string, id),
    date: "2026-10-30T00:00:00Z",
    views: 1000,
    company: l.app,
    category: "Productivity & Organization",
  })),
};

describe("hooks page seeds", () => {
  test("keeps rows after the date, one per video, most viewed first", () => {
    const seeds = seedsFromHooksPage(
      {
        hooks: [
          {
            link: link("nf_a", "7100000000000000001"),
            date: "2026-12-10T00:00:00Z",
            views: 10,
            company: "DemoApp",
            category: "Finance & Money",
          },
          {
            link: link("nf_b", "7100000000000000002"),
            date: "2026-12-12T00:00:00Z",
            views: 90,
            company: "",
            category: "Unknown",
          },
          { link: link("nf_b", "7100000000000000002"), date: "2026-12-12T00:00:00Z", views: 90 },
          { link: link("nf_c", "7100000000000000003"), date: "2026-11-01T00:00:00Z", views: 999 },
          { link: "https://www.tiktok.com/@nf_d", date: "2026-12-12T00:00:00Z", views: 5 },
        ],
      },
      "2026-12-09T00:00:00Z",
    );
    expect(seeds.map((s) => [s.handle, s.app, s.app_category])).toEqual([
      ["nf_b", null, "other"],
      ["nf_a", "DemoApp", "finance"],
    ]);
  });

  test("every category of the hooks page maps to a taxonomy category", () => {
    expect(Object.keys(PAGE_CATEGORIES)).toHaveLength(15);
    expect(pageCategory("Photo & Video Editing")).toBe("photo_video");
    expect(Object.values(PAGE_CATEGORIES)).not.toContain("other");
  });

  test("rejects a document that is not the hooks page", () => {
    expect(() => seedsFromHooksPage({ rows: [] }, "2026-01-01")).toThrow(/hooks page/);
  });
});

// the demo's labeled videos, written as the hooks page lists them
describe("index mode and export --dump", () => {
  const runIndex = async () => {
    const seeds = seedsFromHooksPage(page, "2026-10-01T00:00:00Z");
    const db = openDb(":memory:");
    const out = await runPipeline(fixturesProvider(DEMO), db, COHORT_V0, {
      keywords: [],
      market: "US",
      pages: 1,
      maxAccounts: 100,
      historyPages: 3,
      capturedAt: DEMO.captured_at,
      runId: "01INDEXTEST0000000000000000",
      command: "index",
      seeds,
    });
    storeDemoLabels(db, DEMO.labels, DEMO.apps, DEMO.captured_at);
    return { seeds, out };
  };

  test("scores only the listed videos, each against its account's history", async () => {
    const { seeds, out } = await runIndex();
    expect(out.scored.map((s) => s.video.id).sort()).toEqual(seeds.map((s) => s.video_id).sort());
    expect(out.calls).toBeLessThanOrEqual(
      estimateCalls({ keywords: [], pages: 1, maxAccounts: 100, historyPages: 3, seeds }),
    );
    expect(out.scored.every((s) => s.result.n > 0)).toBe(true);
    expect(out.scored.every((s) => s.app_hint)).toBe(true);
  });

  test("the dump has the same patterns as export --derived, as provenance index", async () => {
    const { out } = await runIndex();
    const dump = exportDump(out.db, out.runId);
    const derived = exportDerived(out.db, out.runId);
    expect(IndexDoc.parse(dump).kind).toBe("dump");
    expect(dump.rows.every((r) => r.provenance === "index")).toBe(true);
    expect(dump.rows.map((r) => r.format_id)).toEqual(derived.rows.map((r) => r.format_id));
    expect(dump.rows.map((r) => [r.format_id, r.status])).toEqual([
      ["pov_skit.pov_scenario", "validated"],
      ["demo_magic_moment.result_first", "validated"],
      ["green_screen.curiosity_gap", "validated"],
      ["slideshow_transformation.result_first", "single_app"],
    ]);
    expect(checkPublic(dump)).toEqual([]);
    expect(JSON.stringify(dump)).not.toMatch(/nf_demo|7\d{18}/);
  });

  test("a removal list drops the app from the dump", async () => {
    const { out } = await runIndex();
    const env = { NOTAFLUKE_EXCLUSIONS_JSON: JSON.stringify(["DemoApp Alpha"]) };
    const dump = exportDump(out.db, out.runId, env);
    expect(dump.rows.flatMap((r) => r.app_names)).not.toContain("DemoApp Alpha");
  });
});

describe("index paging and the 28-day window", () => {
  test("pages an account until its listed video shows up, plus one page of earlier videos", async () => {
    const base = DEMO.profiles.nf_demo_02 as Record<string, unknown>[];
    const t0 = Date.parse("2026-10-31T12:00:00Z");
    const vids = Array.from({ length: 45 }, (_, i) => ({
      ...(base[0] as Record<string, unknown>),
      id: String(7200000000000000000n + BigInt(i)),
      create_time: new Date(t0 - i * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z"),
    }));
    const data = { ...DEMO, profiles: { nf_deep: vids } };
    const target = vids[25]?.id as string; // on the third page of 10
    const seeds = seedsFromHooksPage(
      { hooks: [{ link: link("nf_deep", target), date: "2026-10-06T00:00:00Z", views: 1 }] },
      "2026-01-01",
    );
    const out = await runPipeline(fixturesProvider(data), openDb(":memory:"), COHORT_V0, {
      keywords: [],
      market: "US",
      pages: 1,
      maxAccounts: 10,
      historyPages: 1,
      maxHistoryPages: 6,
      capturedAt: DEMO.captured_at,
      runId: "01INDEXDEEP000000000000000",
      command: "index",
      seeds,
    });
    expect(out.calls).toBe(4);
    expect(out.scored.map((s) => s.video.id)).toEqual([target]);
    expect(out.scored[0]?.result.n).toBeGreaterThan(0);
  });

  test("the dump adds up every run of the window; --derived reads one run", async () => {
    const all = seedsFromHooksPage(page, "2026-10-01T00:00:00Z");
    const db = openDb(":memory:");
    const half = Math.ceil(all.length / 2);
    for (const [i, part] of [all.slice(0, half), all.slice(half)].entries())
      await runPipeline(fixturesProvider(DEMO), db, COHORT_V0, {
        keywords: [],
        market: "US",
        pages: 1,
        maxAccounts: 100,
        historyPages: 3,
        capturedAt: `2026-11-0${2 + i}T00:00:00Z`,
        runId: `01INDEXWEEK${i}000000000000000`,
        command: "index",
        seeds: part,
      });
    storeDemoLabels(db, DEMO.labels, DEMO.apps, DEMO.captured_at);
    const last = "01INDEXWEEK1000000000000000";
    expect(exportDump(db, last).rows).toHaveLength(4);
    expect(exportDump(db, last, {}, 0).rows.length).toBeLessThan(4);
    expect(exportDerived(db, last).rows.length).toBeLessThan(4);
  });
});

describe("exclusions by first words", () => {
  test("matches a listed app under a longer store name, not a different app that shares letters", async () => {
    const { isExcluded } = await import("../src/index/public.ts");
    const list = [{ app: "Alphanote" }, { app: "Beta" }];
    expect(isExcluded("Alpha Note AI", list)).toBe(true);
    expect(isExcluded("Beta: Habit Tracker", list)).toBe(true);
    expect(isExcluded("Betamax", list)).toBe(false);
    expect(isExcluded("Gamma", list)).toBe(false);
  });
});
