import { describe, expect, it } from "vitest";
import { agreement, fieldAccuracy, mcnemar, pickModel, wilson } from "../src/classify/eval.ts";

describe("eval statistics", () => {
  it("Wilson interval matches known values", () => {
    const [lo, hi] = wilson(8, 10);
    expect(lo).toBeCloseTo(0.4902, 3);
    expect(hi).toBeCloseTo(0.9433, 3);
    expect(wilson(0, 0)).toEqual([0, 1]);
    const [l0] = wilson(0, 20);
    expect(l0).toBe(0);
  });

  it("exact McNemar matches the binomial test", () => {
    // 1 vs 9 discordant pairs: 2 * P(X <= 1), X ~ Bin(10, 0.5) = 2 * 11/1024
    expect(mcnemar(1, 9)).toBeCloseTo(22 / 1024, 6);
    expect(mcnemar(5, 5)).toBe(1);
    expect(mcnemar(0, 0)).toBe(1);
  });

  it("scores fields ignoring case and accents, and skips rows without a label", () => {
    const r = fieldAccuracy("format", [
      ["pov_skit", "POV_skit"],
      ["green_screen", "demo_magic_moment"],
      ["", "x"],
      ["Cámara", "camara"],
    ]);
    expect([r.correct, r.n]).toEqual([2, 3]);
    expect(agreement(["a", "b", "c"], ["a", "B", "d"])).toEqual({ same: 2, n: 3, rate: 2 / 3 });
  });

  it("keeps the cheaper model unless the other one wins on McNemar", () => {
    const same = Array(20).fill(true);
    const cheap = { model: "cheap", formatCorrect: same, usdPerVideo: 0.002 };
    const dear = { model: "dear", formatCorrect: same, usdPerVideo: 0.003 };
    expect(pickModel(cheap, dear).winner).toBe("cheap");
    const better = { ...dear, formatCorrect: Array(20).fill(true) };
    const worse = { ...cheap, formatCorrect: [...Array(10).fill(false), ...Array(10).fill(true)] };
    expect(pickModel(worse, better).winner).toBe("dear");
  });
});
