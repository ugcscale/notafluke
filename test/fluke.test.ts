import { describe, expect, it } from "vitest";
import type { Labeled } from "../src/cluster/formats.ts";
import { flukeBy, flukeRate } from "../src/index/fluke.ts";

let i = 0;
const v = (o: Partial<Labeled> & { day: number; author: string; app: string }): Labeled => ({
  id: String(++i),
  author_id: o.author,
  author_handle: null,
  app: o.app,
  app_category: o.app_category ?? "health_fitness",
  market: o.market ?? "US",
  format: o.format ?? "pov_skit",
  hook_type: o.hook_type ?? "pov_scenario",
  hook_text: null,
  music_id: `m${i}`,
  duration_ms: 20000,
  create_time: new Date(Date.UTC(2026, 8, 1) + o.day * 86_400_000).toISOString(),
  status: o.status ?? "outlier",
  multiple: 10,
  views: 100_000,
  followers: 1000,
  paid_disclosure: false,
});

describe("fluke rate", () => {
  it("counts an outlier as a fluke unless its format reaches 3 independent units in 28 days", () => {
    const repeated = [
      v({ day: 0, author: "a", app: "Alpha" }),
      v({ day: 5, author: "b", app: "Beta" }),
      v({ day: 9, author: "c", app: "Gamma" }),
    ];
    const lone = [
      v({ day: 0, author: "d", app: "Delta", format: "green_screen", hook_type: "bold_claim" }),
    ];
    const r = flukeRate([...repeated, ...lone], "2026-12-01T00:00:00Z");
    expect(r.n).toBe(4);
    expect(r.flukes).toBe(1);
    expect(r.rate).toBe(0.25);
  });

  it("leaves out outliers whose 28-day window is still open", () => {
    const r = flukeRate([v({ day: 80, author: "a", app: "Alpha" })], "2026-12-01T00:00:00Z");
    expect(r).toMatchObject({ n: 0, censored: 1, rate: null });
  });

  it("never shows a cut with fewer than 10 outliers", () => {
    const vs = Array.from({ length: 9 }, (_, k) =>
      v({ day: k, author: `x${k}`, app: "Alpha", market: "MX" }),
    );
    expect(flukeBy(vs, "2026-12-01T00:00:00Z", (x) => x.market)).toEqual({});
  });

  it("judges repetition on every video when cutting by group", () => {
    // 10 education outliers whose format also hits on 2 utilities accounts: none is a fluke
    const edu = Array.from({ length: 10 }, (_, k) =>
      v({ day: k, author: `e${k}`, app: "Alpha", app_category: "education" }),
    );
    const util = [
      v({ day: 3, author: "u1", app: "Beta", app_category: "utilities" }),
      v({ day: 4, author: "u2", app: "Gamma", app_category: "utilities" }),
    ];
    const cut = flukeBy([...edu, ...util], "2026-12-01T00:00:00Z", (x) => x.app_category);
    expect(cut.education).toMatchObject({ n: 10, flukes: 0 });
  });
});
