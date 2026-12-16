import { readFileSync } from "node:fs";
import { afterEach, describe, expect, test } from "vitest";
import { fixturesProvider } from "../src/adapters/fixtures.ts";
import { DEMO, runDemo } from "../src/ops/demo.ts";
import { formatsForRun, storeDemoLabels } from "../src/ops/formats.ts";
import { runReal } from "../src/ops/run.ts";
import { runScore } from "../src/ops/score.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("demo", () => {
  test("runs in under 10 s with a fetch that throws", async () => {
    globalThis.fetch = (() => {
      throw new Error("network used in demo");
    }) as typeof fetch;
    const t = performance.now();
    const out = await runDemo();
    expect(performance.now() - t).toBeLessThan(10_000);
    expect(out.scored.length).toBeGreaterThan(50);
  });

  test("dataset is synthetic and under 300 KB", () => {
    expect(readFileSync("fixtures/demo/dataset.json").length).toBeLessThan(300 * 1024);
    const handles = Object.keys(DEMO.profiles);
    expect(handles).toHaveLength(40);
    expect(handles.every((h) => h.startsWith("nf_demo_"))).toBe(true);
    expect(DEMO.apps).toHaveLength(8);
  });

  test("4 formats are outliers on 3 or more accounts, and 2 flukes on one account", async () => {
    const out = await runDemo();
    const byFormat = new Map<string, Set<string>>();
    for (const s of out.scored) {
      const l = DEMO.labels[s.video.id];
      if (!l || s.result.status !== "outlier") continue;
      const set = byFormat.get(l.format) ?? new Set();
      set.add(s.video.author_id);
      byFormat.set(l.format, set);
    }
    const counts = [...byFormat.values()].map((s) => s.size).sort((a, b) => b - a);
    expect(counts.filter((c) => c >= 3)).toHaveLength(4);
    expect(counts.filter((c) => c === 1)).toHaveLength(2);
  });

  test("the demo shows every case of the method", async () => {
    const out = await runDemo();
    storeDemoLabels(out.db, DEMO.labels, DEMO.apps, DEMO.captured_at);
    const { clusters } = formatsForRun(out.db, out.runId);
    const by = Object.fromEntries(clusters.map((c) => [c.format_id, c]));
    expect(clusters.map((c) => [c.format_id, c.status, c.hits, c.units])).toEqual([
      ["pov_skit.pov_scenario", "validated", 4, 7],
      ["demo_magic_moment.result_first", "validated", 3, 4],
      ["green_screen.curiosity_gap", "validated", 3, 5],
      ["slideshow_transformation.result_first", "single_app", 3, 3],
      ["ai_avatar.disbelief", "candidate", 1, 1],
      ["text_dm_format.contrarian", "candidate", 1, 1],
    ]);
    expect(by["green_screen.curiosity_gap"]?.merges.map((m) => m.reason)).toEqual(["same_audio"]);
  });

  test("HookScore test 15: golden output of the demo dataset", async () => {
    const out = await runDemo();
    const golden = out.scored.map((s) => ({
      id: s.video.id,
      status: s.result.status,
      z: s.result.z,
      multiple: s.result.multiple,
      n: s.result.n,
    }));
    await expect(`${JSON.stringify(golden, null, 1)}\n`).toMatchFileSnapshot(
      "golden/demo-scores.json",
    );
  });

  test("score --stdin reproduces the run's scores exactly", async () => {
    const out = await runDemo();
    const jsonl = out.inputs.map((i) => JSON.stringify(i)).join("\n");
    const again = runScore(jsonl, {}, "2000-01-01T00:00:00Z").lines.map((l) => JSON.parse(l));
    const byId = new Map(again.map((r) => [r.id, r]));
    for (const s of out.scored) expect(byId.get(s.video.id)).toEqual(s.result);
  });
});

describe("run", () => {
  test("real cost stays at or under the estimate (fixture responses through the paid client)", async () => {
    const provider = fixturesProvider(DEMO);
    let calls = 0;
    const fakeFetch = (async (url: string) => {
      calls++;
      const u = new URL(url);
      const page = u.pathname.includes("search")
        ? await provider.searchTop({ query: u.searchParams.get("query") ?? "" })
        : await provider.profileVideos({
            handle: u.searchParams.get("handle") ?? "",
            max_cursor: u.searchParams.get("max_cursor") ?? undefined,
          });
      const body = u.pathname.includes("search")
        ? { items: page.items, cursor: null, credits_charged: 1 }
        : {
            aweme_list: page.items,
            has_more: page.cursor ? 1 : 0,
            max_cursor: page.cursor,
            credits_charged: 1,
          };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as typeof fetch;
    const opts = {
      market: "US" as const,
      maxUsd: 0.5,
      pages: 1,
      maxAccounts: 5,
      historyPages: 2,
      db: ":memory:",
    };
    const out = await runReal(DEMO.keywords, opts, "sc_test_key", fakeFetch);
    expect(out.credits).toBe(calls);
    expect(out.spentUsd).toBeLessThanOrEqual(out.estimatedUsd + 1e-12);
    expect(out.historyAccounts).toBe(5);
  });
});
