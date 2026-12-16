import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addWeeks,
  brier,
  canonicalJson,
  Forecast,
  forecasterV0,
  issueForecast,
  resolve,
  sealHash,
} from "../src/forecast/forecast.ts";
import { OTS_MAGIC, otsFile } from "../src/forecast/ots.ts";
import type { IndexDoc, PatternRow } from "../src/index/schema.ts";
import { issue, verify } from "../src/ops/forecast.ts";

const row = (
  key: string,
  units: PatternRow["units_bucket"],
  views: PatternRow["views_range"] = "100k-500k",
  status: PatternRow["status"] = "validated",
): PatternRow => ({
  pattern_key: `${key}.US`,
  format_id: key,
  format: key.split(".")[0] as string,
  hook_type: key.split(".")[1] as string,
  market: "US",
  week: "2027-W04",
  status,
  units_bucket: units,
  tried_bucket: units,
  apps: 2,
  app_names: ["Alpha", "Beta"],
  app_categories: ["health_fitness"],
  views_range: views,
  lift_range: "10-30x",
  followers_range: "1k-10k",
  hook_template: null,
  paid_disclosure: false,
  provenance: "index",
  verification: "unverified",
  sources: { scans: 1 },
  discovered_by: null,
});
const dump = (week: string, rows: PatternRow[]): IndexDoc => ({
  schema_version: "index-0.1.0",
  kind: "dump",
  week,
  generated_at: "2027-01-25T06:17:00Z",
  scorer_version: "0.3.0",
  model: "m",
  prompt_version: "p",
  taxonomy_version: "t",
  n_videos: 100,
  license: "CC-BY-4.0",
  rows: rows.map((r) => ({ ...r, week })),
});
const NONCE = "ab".repeat(32);

describe("sealed calls (forecast-0.1.0)", () => {
  it("hashes canonical JSON: key order and whitespace do not change the seal", () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: 0 }] })).toBe('{"a":[2,{"c":0,"d":1}],"b":1}');
    expect(sealHash({ b: 1, a: 2 })).toBe(sealHash(JSON.parse('{ "a": 2,  "b": 1 }')));
  });

  it("adds ISO weeks across a year boundary", () => {
    expect(addWeeks("2027-W04", 1)).toBe("2027-W05");
    expect(addWeeks("2026-W52", 3)).toBe("2027-W02");
    expect(addWeeks("2026-W53", 1)).toBe("2027-W01");
  });

  it("issues one item per validated row, with the v0 prior per units bucket", () => {
    const f = issueForecast(
      dump("2027-W04", [row("a.b", "3"), row("c.d", "10+"), row("e.f", "4", "1M+", "single_app")]),
      [],
      [],
      NONCE,
      "2027-01-25T07:00:00Z",
    );
    expect(Forecast.parse(f).items.map((i) => [i.pattern_key, i.p, i.p_base])).toEqual([
      ["a.b.US", 0.35, 0.5],
      ["c.d.US", 0.7, 0.5],
    ]);
    expect(f.window).toEqual(["2027-W05", "2027-W08"]);
    expect(f.reveal_week).toBe("2027-W09");
  });

  it("moves p by 0.10 for new units and for units up while views fell", () => {
    const prev = [[row("a.b", "3", "1M+")]];
    expect(forecasterV0(row("a.b", "4", "1M+"), [], prev).p).toBe(0.55);
    expect(forecasterV0(row("a.b", "4", "100k-500k"), [], prev).p).toBe(0.45);
    const resolved = Array.from({ length: 10 }, () => ({
      units_bucket: "3" as const,
      outcome: 1 as const,
    }));
    expect(forecasterV0(row("x.y", "3"), resolved, []).p).toBe(0.7);
  });

  it("resolves YES when the pattern grows inside the window, and scores with Brier", () => {
    const f = issueForecast(dump("2027-W04", [row("a.b", "3"), row("c.d", "3")]), [], [], NONCE);
    const later = [dump("2027-W06", [row("a.b", "4")]), dump("2027-W10", [row("c.d", "10+")])];
    const res = resolve(f, later);
    expect(res.map((r) => r.outcome)).toEqual([1, 0]);
    const s = brier(res);
    expect(s.n).toBe(2);
    expect(s.brier).toBeCloseTo(((0.35 - 1) ** 2 + 0.35 ** 2) / 2, 4);
  });

  it("issues once per week into the ledger and verifies the hash from the plaintext", () => {
    const dir = mkdtempSync(join(tmpdir(), "nf-forecast-"));
    const dumpFile = join(dir, "dump.json");
    writeFileSync(dumpFile, JSON.stringify(dump("2027-W04", [row("a.b", "3")])));
    const o = {
      dumpFile,
      dumpsDir: join(dir, "snapshots"),
      revealedDir: join(dir, "forecasts"),
      ledgerFile: join(dir, "ledger.json"),
      outFile: join(dir, "private.json"),
    };
    const { entry } = issue(o);
    expect(() => issue(o)).toThrow(/never reissued/);
    const v = verify({ plaintextFile: o.outFile, ledgerFile: o.ledgerFile, dumpsDir: o.dumpsDir });
    expect(v.hash_matches).toBe(true);
    expect(v.sha256).toBe(entry.forecast_sha256);
  });

  it("writes a detached OpenTimestamps proof with the standard header", () => {
    const f = otsFile(Buffer.alloc(32, 1), Buffer.alloc(16, 2), Buffer.from([0x00]));
    expect(f.subarray(0, OTS_MAGIC.length).equals(OTS_MAGIC)).toBe(true);
    expect(f[OTS_MAGIC.length]).toBe(1);
    expect(f[OTS_MAGIC.length + 1]).toBe(0x08);
  });
});
