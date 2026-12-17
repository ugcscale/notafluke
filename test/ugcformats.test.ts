import { describe, expect, it } from "vitest";
import { seedsFromHooksPage } from "../src/index/seeds.ts";
import { rowsFromUgcFormats } from "../src/index/ugcformats.ts";

// synthetic items in the shape of /api/formats (no real handles or IDs)
const item = (o: Record<string, unknown>) => ({
  platform: "TikTok",
  brandKind: "App",
  topic: "Study tools",
  category: "Alpha",
  publishedAt: "2026-12-10",
  views: 120_000,
  ...o,
  source: {
    brand: "Alpha",
    url: "https://www.tiktok.com/@example_creator/video/1000000000000000001",
    ...((o.source as object) ?? {}),
  },
});

describe("UGC Formats seeds", () => {
  it("keeps app posts on TikTok since the date, mapped to the hooks page shape", () => {
    const rows = rowsFromUgcFormats(
      [
        item({}),
        item({ brandKind: "Product", source: { url: "https://www.tiktok.com/@b/video/2" } }),
        item({ platform: "Instagram", source: { url: "https://www.instagram.com/p/x/" } }),
        item({ publishedAt: "2026-11-01", source: { url: "https://www.tiktok.com/@c/video/3" } }),
      ],
      "2026-12-01T00:00:00Z",
    );
    expect(rows).toEqual([
      {
        category: "education",
        company: "Alpha",
        date: "2026-12-10T00:00:00Z",
        link: "https://www.tiktok.com/@example_creator/video/1000000000000000001",
        views: 120_000,
      },
    ]);
  });

  it("feeds seedsFromHooksPage with the taxonomy category as is", () => {
    const rows = rowsFromUgcFormats(
      [
        item({ topic: "Language learning", views: 9 }),
        item({ topic: "Something new", source: { url: "https://www.tiktok.com/@d/video/4" } }),
      ],
      "2026-12-01T00:00:00Z",
    );
    const seeds = seedsFromHooksPage({ hooks: rows }, "2026-12-01T00:00:00Z");
    expect(seeds.map((x) => [x.handle, x.app_category])).toEqual([
      ["d", "other"],
      ["example_creator", "language_learning"],
    ]);
  });
});
