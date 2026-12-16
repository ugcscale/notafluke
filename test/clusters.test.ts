import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  appKey,
  clusterFormats,
  evidenceLine,
  formatStatus,
  type Labeled,
  mergeReason,
  nearIdenticalHook,
} from "../src/cluster/formats.ts";

let seq = 0;
function v(p: Partial<Labeled> & { author_id: string; app: string }): Labeled {
  seq++;
  return {
    id: String(7_200_000_000_000_000_000n + BigInt(seq)),
    author_handle: null,
    app_category: "productivity",
    market: "US",
    format: "pov_skit",
    hook_type: "pov_scenario",
    hook_text: `unique hook number ${seq} about something`,
    music_id: `m${seq}`,
    duration_ms: 10_000 + seq,
    create_time: `2026-11-${String(1 + (seq % 20)).padStart(2, "0")}T12:00:00Z`,
    status: "outlier",
    multiple: 10,
    views: 120_000,
    followers: 5000,
    paid_disclosure: false,
    ...p,
  };
}

describe("near-identical hooks and app names", () => {
  it("compares words, not punctuation, case or accents", () => {
    expect(
      nearIdenticalHook("POV: you finally fixed your sleep", "pov you finally fixed your sleep!"),
    ).toBe(true);
    expect(nearIdenticalHook("Nadie habla de esta app", "nadie habla de esta APP")).toBe(true);
    expect(
      nearIdenticalHook("POV: you finally fixed your sleep", "this app fixed my budget in a week"),
    ).toBe(false);
    expect(nearIdenticalHook(null, "x")).toBe(false);
    expect(appKey("Sleepy AI App")).toBe(appKey("sleepy"));
  });
});

describe("independence: one network, one vote", () => {
  it("6 accounts of one app with the same audio within 72 h give one unit", () => {
    const vs = Array.from({ length: 6 }, (_, i) =>
      v({
        author_id: `acc${i}`,
        app: "Same App",
        music_id: "shared",
        duration_ms: 9000 + i,
        create_time: `2026-11-02T0${i}:00:00Z`,
      }),
    );
    const [c] = clusterFormats(vs);
    expect(c?.units).toBe(1);
    expect(c?.hits).toBe(1);
    expect(c?.status).toBe("candidate");
    expect(c?.merges.every((m) => m.reason === "same_audio")).toBe(true);
  });

  it("the same file uploaded on several apps' accounts is a repost and does not validate", () => {
    const vs = ["A", "B", "C"].map((app, i) =>
      v({
        author_id: `r${i}`,
        app,
        music_id: "file",
        duration_ms: 15_000,
        create_time: `2026-11-0${1 + i * 3}T00:00:00Z`,
      }),
    );
    const [c] = clusterFormats(vs);
    expect(c?.units).toBe(1);
    expect(c?.status).not.toBe("validated");
    expect(c?.merges.map((m) => m.reason)).toEqual(["repost", "repost"]);
  });

  it("different apps merge only on audio plus hook within 72 h", () => {
    const a = v({
      author_id: "x1",
      app: "A",
      music_id: "s",
      hook_text: "nobody talks about this app",
      create_time: "2026-11-02T00:00:00Z",
    });
    const b = v({
      author_id: "x2",
      app: "B",
      music_id: "s",
      hook_text: "Nobody talks about this app!",
      create_time: "2026-11-03T00:00:00Z",
    });
    const c = v({
      author_id: "x3",
      app: "B",
      music_id: "s",
      hook_text: "a different hook entirely here",
      create_time: "2026-11-03T00:00:00Z",
    });
    const late = v({
      author_id: "x4",
      app: "B",
      music_id: "s",
      hook_text: "nobody talks about this app",
      create_time: "2026-11-09T00:00:00Z",
    });
    expect(mergeReason(a, b)).toBe("same_audio_and_hook");
    expect(mergeReason(a, c)).toBeNull();
    expect(mergeReason(a, late)).toBeNull();
  });

  it("one author promoting two apps is one unit and the merge is explained", () => {
    const vs = [
      v({ author_id: "same", app: "A" }),
      v({ author_id: "same", app: "B" }),
      v({ author_id: "other", app: "C" }),
    ];
    const [c] = clusterFormats(vs);
    expect(c?.units).toBe(2);
    expect(c?.merges).toContainEqual({ a: "same", b: "same", reason: "same_author" });
  });
});

describe("format status", () => {
  it("validates 3 independent units from 2 apps and shows the denominator", () => {
    const vs = [
      v({ author_id: "a1", app: "A" }),
      v({ author_id: "a2", app: "A" }),
      v({ author_id: "b1", app: "B" }),
      v({ author_id: "b2", app: "B", status: "below_floor" }),
      v({ author_id: "c1", app: "C", status: "normal" }),
    ];
    const [c] = clusterFormats(vs);
    expect(c?.status).toBe("validated");
    expect([c?.hits, c?.units, c?.hit_apps]).toEqual([3, 5, 2]);
    expect(evidenceLine(c as never)).toBe("3 of 5 units, 2 apps");
  });

  it("three hits from one app are 'x3, single app', not validated", () => {
    const vs = [1, 2, 3].map((i) => v({ author_id: `s${i}`, app: "Only App" }));
    const [c] = clusterFormats(vs);
    expect(c?.status).toBe("single_app");
    expect(evidenceLine(c as never)).toMatch(/^x3, single app/);
  });

  it("a low hit rate keeps it a candidate: (hits + 1) / (n + 10) >= 0.25", () => {
    expect(formatStatus(3, 2, 6)).toBe("validated");
    expect(formatStatus(3, 2, 7)).toBe("candidate");
    expect(formatStatus(0, 0, 9)).toBeNull();
  });

  it("the leftover format `other` is never a cluster", () => {
    const vs = ["A", "B", "C"].map((app, i) => v({ author_id: `o${i}`, app, format: "other" }));
    expect(clusterFormats(vs)).toEqual([]);
  });

  it("too_early and anomaly videos are not attempts", () => {
    const vs = [
      v({ author_id: "t1", app: "A", status: "too_early" }),
      v({ author_id: "t2", app: "B", status: "anomaly" }),
    ];
    expect(clusterFormats(vs)).toEqual([]);
  });
});

describe("determinism", () => {
  it("two runs on the same input, in any order, give identical clusters", () => {
    const apps = ["A", "B", "C", "D"];
    const base = Array.from({ length: 40 }, (_, i) =>
      v({
        author_id: `d${i % 13}`,
        app: apps[i % 4] as string,
        format: i % 3 ? "pov_skit" : "green_screen",
        music_id: i % 5 === 0 ? "shared" : `m${i}`,
        status: i % 4 === 0 ? "below_floor" : "outlier",
      }),
    );
    const first = JSON.stringify(clusterFormats(base));
    fc.assert(
      fc.property(
        fc.shuffledSubarray(base, { minLength: base.length, maxLength: base.length }),
        (shuffled) => {
          expect(JSON.stringify(clusterFormats(shuffled))).toBe(first);
        },
      ),
      { numRuns: 50, seed: 7 },
    );
  });
});
