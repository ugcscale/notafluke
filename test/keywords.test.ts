import { describe, expect, it } from "vitest";
import {
  parseKeywords,
  pickKeywords,
  rowsFromKeywordSearch,
  topPerAccount,
} from "../src/index/keywords.ts";

const item = (id: string, handle: string, views: number, t: number, extra = {}) => ({
  aweme_info: {
    aweme_id: id,
    author: { unique_id: handle },
    create_time: t,
    statistics: { play_count: views },
    url: `https://www.tiktok.com/@${handle}/video/${id}`,
    ...extra,
  },
});

describe("keyword seeds", () => {
  it("parses the private list and defaults the region to US", () => {
    const k = parseKeywords(
      "Category,Keyword\nphoto & video editing,photo editing app\nfinance,app para ahorrar,mx\n\n# note\n",
    );
    expect(k).toEqual([
      { category: "photo & video editing", keyword: "photo editing app", region: "US" },
      { category: "finance", keyword: "app para ahorrar", region: "MX" },
    ]);
  });

  it("rotates by week and always includes the other markets", () => {
    const list = [
      ...Array.from({ length: 9 }, (_, i) => ({ category: "c", keyword: `us${i}`, region: "US" })),
      { category: "c", keyword: "mx0", region: "MX" },
      { category: "c", keyword: "br0", region: "BR" },
    ];
    const w1 = pickKeywords(list, 1, 4).map((k) => k.keyword);
    const w2 = pickKeywords(list, 2, 4).map((k) => k.keyword);
    expect(w1).toHaveLength(4);
    expect(w1).toEqual(expect.arrayContaining(["mx0", "br0"]));
    expect(w1.filter((k) => k.startsWith("us"))).not.toEqual(w2.filter((k) => k.startsWith("us")));
  });

  it("keeps organic, recent posts above the views floor", () => {
    const now = Date.parse("2026-12-15T00:00:00Z") / 1000;
    const k = { category: "finance", keyword: "budget app", region: "US" };
    const rows = rowsFromKeywordSearch(
      [
        item("7000000000000000001", "a", 50_000, now),
        item("7000000000000000002", "b", 50_000, now, { is_ad: true }),
        item("7000000000000000003", "c", 500, now),
        item("7000000000000000004", "d", 50_000, now - 30 * 86400),
        { aweme_info: { aweme_id: "x", author: { unique_id: "e" } } },
      ],
      k,
      "2026-12-08T00:00:00Z",
      10_000,
    );
    expect(rows).toEqual([
      {
        category: "finance",
        company: "",
        date: "2026-12-15",
        link: "https://www.tiktok.com/@a/video/7000000000000000001",
        views: 50_000,
      },
    ]);
  });

  it("keeps one post per account, most viewed first", () => {
    const r = (h: string, id: string, views: number) => ({
      category: "c",
      company: "",
      date: "2026-12-15",
      link: `https://www.tiktok.com/@${h}/video/${id}`,
      views,
    });
    const out = topPerAccount([r("a", "1", 10), r("a", "2", 30), r("b", "3", 20)], 5);
    expect(out.map((x) => x.views)).toEqual([30, 20]);
  });
});
