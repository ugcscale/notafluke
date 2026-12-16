import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { HistoryItem, ScoreInput } from "../src/core/schema.ts";
import {
  COHORT_V0 as C,
  mad,
  median,
  score,
  scoreDetail,
  scorerVersion,
  simulate,
} from "../src/score/index.ts";

const T0 = Date.parse("2026-11-02T00:00:00Z");
const H = 3_600_000;
const iso = (t: number) => new Date(t).toISOString().replace(".000Z", "Z");

function hist(views: number[]): HistoryItem[] {
  return views.map((v, k) => ({
    id: String(500 + k),
    views: v,
    create_time: iso(T0 - (k + 4) * 24 * H),
    kind: "video" as const,
    is_pinned: false,
    is_ad: false,
  }));
}

function inp(over: Partial<ScoreInput> = {}): ScoreInput {
  return {
    schema_version: "score-input-0.1.0",
    id: "7110642235061947123",
    author_id: "1",
    create_time: iso(T0),
    observed_at: iso(T0 + 96 * H),
    kind: "video",
    views: 100_000,
    likes: null,
    comments: null,
    shares: null,
    saves: null,
    followers: 1000,
    market: "US",
    history: [],
    ...over,
  };
}

describe("HookScore 0.3 spec tests", () => {
  test("1. median and MAD for even, odd and single arrays; empty throws", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([7])).toBe(7);
    expect(mad([1, 2, 3, 4, 100])).toBe(1);
    expect(mad([1, 2, 3, 4])).toBe(1);
    expect(mad([5])).toBe(0);
    expect(() => median([])).toThrow();
    expect(() => mad([])).toThrow();
  });

  test("2. n = 0 gives a finite z and is never outlier", () => {
    for (const views of [0, 1e3, 1e5, 1e7, 1e9]) {
      const r = score(inp({ views }), C);
      expect(Number.isFinite(r.z)).toBe(true);
      expect(r.n).toBe(0);
      expect(r.status).not.toBe("outlier");
    }
  });

  test("3. identical history gives scale >= 0.2", () => {
    const r = score(inp({ history: hist(Array(20).fill(1000)) }), C);
    expect(r.scale).toBeGreaterThanOrEqual(0.2);
  });

  test("4. history in the prior: |delta z| <= 0.35 between n and n + 1", () => {
    for (const followers of [0, 5000, 200_000]) {
      const prior = C.a + C.b * Math.log10(followers + 1000);
      const atPrior = Math.round(10 ** prior) - 1;
      for (const lift of [0.6, 1, 1.5]) {
        const views = Math.round(10 ** (prior + lift));
        let last: number | null = null;
        for (let n = 0; n <= 20; n++) {
          const z = score(inp({ followers, views, history: hist(Array(n).fill(atPrior)) }), C).z;
          if (last !== null) expect(Math.abs(z - last)).toBeLessThanOrEqual(0.35);
          last = z;
        }
      }
    }
  });

  test("5. 80k views with 4 vs 5 previous videos of 500: difference < 0.5", () => {
    const z4 = score(inp({ views: 80_000, history: hist(Array(4).fill(500)) }), C).z;
    const z5 = score(inp({ views: 80_000, history: hist(Array(5).fill(500)) }), C).z;
    expect(Math.abs(z4 - z5)).toBeLessThan(0.5);
  });

  test("6. more views never lowers z (fast-check)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 5_000_000 }), { maxLength: 20 }),
        fc.integer({ min: 0, max: 50_000_000 }),
        fc.integer({ min: 0, max: 50_000_000 }),
        fc.option(fc.integer({ min: 0, max: 5_000_000 }), { nil: null }),
        (h, a, b, followers) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          const base = { history: hist(h), followers };
          expect(score(inp({ ...base, views: hi }), C).z).toBeGreaterThanOrEqual(
            score(inp({ ...base, views: lo }), C).z,
          );
        },
      ),
      { numRuns: 300, seed: 42 },
    );
  });

  test("7. every outlier has multiple >= 3.98", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 2_000_000 }), { minLength: 3, maxLength: 20 }),
        fc.integer({ min: 20_000, max: 80_000_000 }),
        (h, views) => {
          const r = score(inp({ history: hist(h), views }), C);
          if (r.status === "outlier") expect(r.multiple).toBeGreaterThanOrEqual(3.98);
        },
      ),
      { numRuns: 500, seed: 7 },
    );
  });

  test("8. null followers gives a finite result", () => {
    const r = score(inp({ followers: null, history: hist([100, 200, 300]) }), C);
    expect(Number.isFinite(r.z) && Number.isFinite(r.base) && Number.isFinite(r.multiple)).toBe(
      true,
    );
  });

  test("9. V = 0 is never outlier", () => {
    const r = score(inp({ views: 0, history: hist([0, 0, 0, 0]), market: "unknown" }), {
      ...C,
      min_views: { US: 0, MX: 0, BR: 0, unknown: 0 },
    });
    expect(r.status).not.toBe("outlier");
  });

  test("10. count > V gives anomaly", () => {
    expect(score(inp({ views: 50_000, likes: 60_000 }), C).status).toBe("anomaly");
    expect(score(inp({ views: 50_000, saves: 50_001 }), C).status).toBe("anomaly");
  });

  test("11. too_early and provisional boundaries", () => {
    const at = (h: number) => score(inp({ observed_at: iso(T0 + h * H) }), C);
    expect(at(23.99).status).toBe("too_early");
    expect(at(24).status).not.toBe("too_early");
    expect(at(71.99).provisional).toBe(true);
    expect(at(72).provisional).toBe(false);
  });

  test("12. market floors", () => {
    const at = (market: ScoreInput["market"], views: number) =>
      score(inp({ market, views }), C).status;
    expect(at("US", 19_999)).toBe("below_floor");
    expect(at("US", 20_000)).not.toBe("below_floor");
    expect(at("MX", 9_999)).toBe("below_floor");
    expect(at("MX", 10_000)).not.toBe("below_floor");
    expect(at("BR", 10_000)).not.toBe("below_floor");
    expect(at("unknown", 19_999)).toBe("below_floor");
  });

  test("13. determinism, and changing the cohort changes scorer_version", () => {
    const i = inp({ history: hist([1000, 2000, 1500, 900]) });
    expect(score(i, C)).toEqual(score(structuredClone(i), C));
    expect(scorerVersion(C)).toMatch(/^0\.3\.0\+[0-9a-f]{8}$/);
    expect(scorerVersion({ ...C, a: 1.21 })).not.toBe(scorerVersion(C));
    expect(scorerVersion(structuredClone(C))).toBe(scorerVersion(C));
  });

  test("14. null simulation: false positives <= 1.5%, 30x with n = 10 detected >= 85%", {
    timeout: 60_000,
  }, () => {
    const r = simulate(C, 20261216, 20000);
    expect(r.hookscore_false_positive_rate).toBeLessThanOrEqual(0.015);
    expect(r.hookscore_detection_30x_n10).toBeGreaterThanOrEqual(0.85);
    expect(r.rules).toHaveLength(4);
  });

  // 15. golden output of the demo dataset: test/demo.test.ts
});

describe("history selection", () => {
  test("drops pinned, ads, too recent, too old, later videos; keeps 20 most recent", () => {
    const h = hist(Array(25).fill(1000));
    h[0] = { ...(h[0] as HistoryItem), is_pinned: true };
    h[1] = { ...(h[1] as HistoryItem), is_ad: true };
    const later = { ...(h[2] as HistoryItem), id: "999", create_time: iso(T0 + H) };
    const old = { ...(h[3] as HistoryItem), id: "998", create_time: iso(T0 - 121 * 24 * H) };
    const d = scoreDetail(inp({ history: [...h, later, old] }), C);
    expect(d.n).toBe(20);
    expect(d.history_used).not.toContain("500");
    expect(d.history_used).not.toContain("501");
    expect(d.history_used).not.toContain("999");
    expect(d.history_used).not.toContain("998");
  });

  test("same kind only when there are 3 or more of it", () => {
    const h = hist([1, 2, 3, 4]).map((x, k) => ({
      ...x,
      kind: k < 3 ? ("slideshow" as const) : ("video" as const),
    }));
    expect(scoreDetail(inp({ kind: "slideshow", history: h }), C).n).toBe(3);
    expect(scoreDetail(inp({ kind: "video", history: h }), C).n).toBe(4);
  });
});
