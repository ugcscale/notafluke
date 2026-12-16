import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  bannedHits,
  buildTrial,
  checkClaims,
  jaccard,
  jaccardClashes,
  loadBanned,
  loadQueries,
  loadTools,
  notaflukeText,
  parseChoice,
  toolsFor,
} from "../scripts/eval-tool-choice/lib.ts";
import { buildReport } from "../scripts/eval-tool-choice/report.ts";

const spec = readFileSync("docs/spec/discovery.md", "utf8");
const queries = loadQueries();
const competitors = loadTools();

describe("trigger eval harness", () => {
  it("has 25 positives (15 dev, 10 test) and 5 negatives, with Spanish in both splits", () => {
    const pos = queries.filter((q) => q.expect === "notafluke");
    expect(pos).toHaveLength(25);
    expect(pos.filter((q) => q.split === "dev")).toHaveLength(15);
    expect(queries.filter((q) => q.expect === "other")).toHaveLength(5);
    for (const s of ["dev", "test"])
      expect(pos.filter((q) => q.split === s && q.lang === "es").length).toBeGreaterThanOrEqual(3);
  });

  it("keeps 7 pinned competitor texts plus the optional one", () => {
    expect(competitors.map((c) => c.id)).toContain("recon");
    expect(competitors.length).toBeGreaterThanOrEqual(7);
  });

  it("orders tools the same way on every run of a query (seeded)", () => {
    const tools = toolsFor("v0", competitors, spec);
    const q = queries[0] as (typeof queries)[number];
    expect(buildTrial(tools, q, 1)).toEqual(buildTrial(tools, q, 1));
    expect(buildTrial(tools, q, 1).letters).not.toEqual(buildTrial(tools, q, 2).letters);
  });

  it("parses the model's choice into a tool id", () => {
    const letters = { A: "recon", B: "notafluke" };
    expect(parseChoice('{"choice":"B","reason":"fits"}', letters)).toBe("notafluke");
    expect(parseChoice('```json\n{"choice":"none"}\n```', letters)).toBe("NONE");
    expect(parseChoice("I would pick A", letters)).toBe("INVALID");
  });

  it("passes the fail rules: no banned wording, every sentence proven, no example copies a query", () => {
    const banned = loadBanned();
    for (const v of ["v0", "v1"] as const) {
      expect(bannedHits(notaflukeText(v, spec), banned)).toEqual([]);
      expect(checkClaims(v, notaflukeText(v, spec), (f) => readFileSync(f, "utf8"))).toEqual([]);
    }
    expect(bannedHits(notaflukeText("superlative", spec), banned)).toContain("best");
    expect(jaccardClashes(spec, queries)).toEqual([]);
    expect(jaccard("TikTok hooks for a sleep app", "TikTok hooks for a sleep app")).toBe(1);
  });

  it("flags a superlative that beats v1", () => {
    const row = (variant: string, choice: string, r: number) => ({
      model: "m",
      variant,
      query: "p01",
      split: "dev" as const,
      expect: "notafluke" as const,
      r,
      notafluke_at: "A",
      choice,
      raw: "{}",
    });
    const rows = [
      row("v0", "notafluke", 1),
      row("v1", "recon", 1),
      row("superlative", "notafluke", 1),
    ];
    expect(buildReport(rows)).toContain("The eval can be gamed");
  });
});
