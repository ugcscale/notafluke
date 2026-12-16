import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { Budget } from "../src/adapters/budget.ts";
import { createHttp } from "../src/adapters/http.ts";
import { captionHash, marketOf, normalizeItem } from "../src/adapters/normalize.ts";
import { createScrapeCreators } from "../src/adapters/scrapecreators.ts";
import { Video } from "../src/core/schema.ts";

const fx = (f: string) => readFileSync(`fixtures/scrapecreators/${f}`, "utf8");
const CAP = "2026-12-16T00:00:00Z";

function client(body: string) {
  const urls: string[] = [];
  const headers: Record<string, string>[] = [];
  const budget = new Budget(1);
  const sc = createScrapeCreators({
    apiKey: "sc_test_key",
    budget,
    usdPerCredit: 0.002,
    http: createHttp({
      fetch: (async (url: string, init: RequestInit) => {
        urls.push(url);
        headers.push(init.headers as Record<string, string>);
        return new Response(body, { status: 200 });
      }) as typeof fetch,
    }),
  });
  return { sc, urls, headers, budget };
}

describe("ScrapeCreators contract (offline fixtures)", () => {
  test("keyword search: request shape, cursor, normalized videos", async () => {
    const c = client(fx("search-keyword.json"));
    const p = await c.sc.searchKeyword({
      query: "habit tracker app",
      region: "US",
      date_posted: "this-month",
    });
    const u = new URL(c.urls[0] as string);
    expect(u.pathname).toBe("/v1/tiktok/search/keyword");
    expect(u.searchParams.get("trim")).toBe("false");
    expect(c.headers[0]?.["x-api-key"]).toBe("sc_test_key");
    expect(p.cursor).toBe("30");
    expect(c.budget.spentUsd).toBeCloseTo(0.002);
    const vids = p.items.map((i) => normalizeItem(i, { captured_at: CAP, keyword_market: "US" }));
    expect(vids.every((v) => v !== null)).toBe(true);
    for (const v of vids) {
      expect(Video.safeParse(v?.video).success).toBe(true);
      expect(v?.video.music_id).toMatch(/^\d{19}$/);
      expect(v?.video.duration_ms).toBeGreaterThan(0);
    }
  });

  test("top search: ISO create_time and `items` array", async () => {
    const c = client(fx("search-top.json"));
    const p = await c.sc.searchTop({ query: "habit tracker app" });
    expect(p.items.length).toBeGreaterThan(0);
    const v = normalizeItem(p.items[0] as Record<string, unknown>, { captured_at: CAP });
    expect(v?.video.create_time).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  });

  test("profile videos: v3 path, max_cursor, slideshows and pinned flags", async () => {
    const c = client(fx("profile-videos.json"));
    const p = await c.sc.profileVideos({ handle: "nf_test_1" });
    expect(new URL(c.urls[0] as string).pathname).toBe("/v3/tiktok/profile/videos");
    expect(p.cursor).not.toBeNull();
    const vids = p.items.map((i) => normalizeItem(i, { captured_at: CAP })?.video);
    expect(vids.some((v) => v?.kind === "slideshow")).toBe(true);
    expect(vids.every((v) => v?.is_pinned === false)).toBe(true);
  });

  test("has_more = 0 ends pagination", async () => {
    const c = client(
      JSON.stringify({ aweme_list: [], has_more: 0, max_cursor: 5, credits_charged: 1 }),
    );
    expect((await c.sc.profileVideos({ handle: "nf_test_1" })).cursor).toBeNull();
  });

  test("credit balance is free and reads creditCount", async () => {
    const c = client(JSON.stringify({ success: true, creditCount: 333 }));
    expect(await c.sc.creditBalance()).toBe(333);
    expect(c.budget.spentUsd).toBe(0);
  });
});

describe("normalizer", () => {
  test("market: region, then language, then keyword", () => {
    expect(marketOf("BR", "en", "US")).toEqual({ market: "BR", confidence: 0.8, source: "region" });
    expect(marketOf("TH", "en", "US").market).toBe("unknown");
    expect(marketOf(null, "pt", null).market).toBe("BR");
    expect(marketOf(null, null, "MX")).toEqual({
      market: "MX",
      confidence: 0.2,
      source: "keyword",
    });
    expect(marketOf(null, null, null).source).toBe("none");
  });

  test("caption hash ignores case and spacing", () => {
    expect(captionHash("Hello  World")).toBe(captionHash("hello world"));
    expect(captionHash(null)).toBeNull();
  });

  test("unusable items return null", () => {
    expect(normalizeItem({ id: 5 }, { captured_at: CAP })).toBeNull();
  });
});

describe("nothing raw is committed", () => {
  const committed = (dir: string): string[] =>
    existsSync(dir)
      ? readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
          d.isDirectory() ? committed(join(dir, d.name)) : [join(dir, d.name)],
        )
      : [];
  const files = [...committed("fixtures/scrapecreators"), ...committed("test")];

  test("fixtures carry only synthetic IDs, handles and URLs", () => {
    for (const f of committed("fixtures/scrapecreators")) {
      const t = readFileSync(f, "utf8");
      expect(t, f).not.toMatch(/tiktok|tiktokcdn|byteoversea|MS4wLjABAAAA/i);
      for (const id of t.match(/\d{15,20}/g) ?? []) expect(id, f).toMatch(/^7110642235/);
      for (const h of t.match(/"unique_id":\s*"([^"]+)"/g) ?? []) expect(h, f).toMatch(/nf_test_/);
    }
  });

  test.runIf(existsSync("fixtures/raw"))(
    "no value from the local raw recordings appears in committed files",
    () => {
      const raw = committed("fixtures/raw").filter((f) => f.endsWith(".json"));
      const needles = new Set<string>();
      for (const f of raw) {
        const t = readFileSync(f, "utf8");
        for (const m of t.matchAll(/"(?:aweme_id|uid|unique_id|id_str)":\s*"([^"]{6,})"/g))
          needles.add(m[1] as string);
      }
      expect(needles.size).toBeGreaterThan(0);
      for (const f of files) {
        const t = readFileSync(f, "utf8");
        for (const n of needles) expect(t.includes(n), `${f} contains a raw value`).toBe(false);
      }
    },
  );
});
