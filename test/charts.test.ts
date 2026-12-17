import { describe, expect, it } from "vitest";
import {
  type ChartApp,
  cleanAppName,
  genreCategory,
  parseChart,
  pickChartApps,
} from "../src/index/charts.ts";
import { rowsFromKeywordSearch } from "../src/index/keywords.ts";

const app = (
  country: string,
  rank: number,
  id: string,
  name: string,
  genreId = "6008",
): ChartApp => ({
  country,
  rank,
  id,
  name,
  genreId,
});

describe("store chart seeds", () => {
  it("cleans store names into the name people write", () => {
    expect(cleanAppName("CapCut: Video & Photo Editor")).toBe("CapCut");
    expect(cleanAppName("Walmart: Shopping & Savings")).toBe("Walmart");
    expect(cleanAppName("Claude by Anthropic")).toBe("Claude");
    expect(cleanAppName("frenzy - friends only")).toBe("frenzy");
    expect(cleanAppName("X")).toBe("X");
  });

  it("parses the Apple RSS and maps genres", () => {
    const apps = parseChart("mx", {
      feed: {
        results: [
          { id: "1", name: "A", genres: [{ genreId: "6015" }] },
          { id: "2", name: "B" },
        ],
      },
    });
    expect(apps).toEqual([
      { country: "MX", rank: 1, id: "1", name: "A", genreId: "6015" },
      { country: "MX", rank: 2, id: "2", name: "B", genreId: null },
    ]);
    expect(genreCategory("6015")).toBe("finance");
    expect(genreCategory(null)).toBe("other");
  });

  it("puts risers first, takes turns between countries and skips games and removed apps", () => {
    const current = [
      app("US", 5, "u1", "Household App"),
      app("US", 30, "u2", "Riser One"),
      app("US", 40, "u3", "Steady"),
      app("US", 50, "u4", "Some Game", "6014"),
      app("US", 60, "u5", "Client App"),
      app("MX", 25, "m1", "Nueva App"),
      app("BR", 70, "b1", "Aplicativo"),
    ];
    const before = new Map([
      ["US:u1", 4],
      ["US:u2", 90],
      ["US:u3", 41],
      ["MX:m1", 30],
    ]);
    const picked = pickChartApps(current, before, 4, 1, (n) => n === "Client App");
    const names = picked.map((a) => a.name);
    expect(names[0]).toBe("Riser One");
    expect(names).toEqual(expect.arrayContaining(["Nueva App", "Aplicativo"]));
    expect(names).not.toContain("Some Game");
    expect(names).not.toContain("Client App");
    expect(names).not.toContain("Household App");
  });

  it("keeps only captions that name the app", () => {
    const now = Date.parse("2026-12-15T00:00:00Z") / 1000;
    const item = (id: string, desc: string) => ({
      aweme_info: {
        aweme_id: id,
        author: { unique_id: `u${id.slice(-1)}` },
        create_time: now,
        desc,
        statistics: { play_count: 20_000 },
      },
    });
    const rows = rowsFromKeywordSearch(
      [
        item("7000000000000000001", "trying #capcut templates"),
        item("7000000000000000002", "my morning"),
      ],
      { category: "photo_video", keyword: "CapCut", region: "US" },
      "2026-12-01T00:00:00Z",
      5000,
      { company: "CapCut", mentions: "CapCut" },
    );
    expect(rows.map((r) => r.company)).toEqual(["CapCut"]);
  });
});
