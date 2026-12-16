import { describe, expect, test } from "vitest";
import { Budget, SpendCapError } from "../src/adapters/budget.ts";
import { createHttp, HttpError } from "../src/adapters/http.ts";
import { newRunId } from "../src/adapters/ids.ts";
import { parseJsonLossless, ulid } from "../src/core/ids.ts";
import { possibleReposts } from "../src/core/reposts.ts";
import { ScoreInput, type Video } from "../src/core/schema.ts";
import { migrate, openDb, repostCandidates, upsertVideo, userVersion } from "../src/db/index.ts";

const BIG = "7110642235061947123";

function video(over: Partial<Video> = {}): Video {
  return {
    id: BIG,
    author_id: "6800000000000000001",
    author_handle: "nf_test_alpha",
    create_time: "2026-11-02T10:00:00Z",
    kind: "video",
    metrics: { views: 120000, likes: 9000, comments: 80, shares: 300, saves: 500 },
    captured_at: "2026-11-05T10:00:00Z",
    followers: 1200,
    music_id: "7000000000000000001",
    duration_ms: 14000,
    caption_hash: "abc",
    region: "US",
    market: { market: "US", confidence: 0.9, source: "region" },
    is_ad: false,
    is_pinned: false,
    ...over,
  };
}

describe("ids", () => {
  test("a 19-digit ID comes back identical from JSON and from the database", () => {
    expect(JSON.parse(JSON.stringify({ id: BIG })).id).toBe(BIG);
    expect((parseJsonLossless(`{"id": ${BIG}, "n": 5}`) as { id: string }).id).toBe(BIG);
    const db = openDb();
    upsertVideo(db, video());
    const row = db.prepare("SELECT id, typeof(id) AS t FROM videos").get() as {
      id: string;
      t: string;
    };
    expect(row).toEqual({ id: BIG, t: "text" });
  });

  test("ulid is 26 Crockford chars, time-sortable and deterministic", () => {
    const r = new Uint8Array(10).fill(7);
    expect(ulid(1_700_000_000_000, r)).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(ulid(1_700_000_000_000, r)).toBe(ulid(1_700_000_000_000, r));
    expect(ulid(1, r) < ulid(2, r)).toBe(true);
    expect(newRunId()).toHaveLength(26);
  });
});

describe("db", () => {
  test("migrating twice changes nothing", () => {
    const db = openDb();
    const v = userVersion(db);
    const schema = () => db.prepare("SELECT sql FROM sqlite_master ORDER BY name").all();
    const before = schema();
    migrate(db);
    expect(userVersion(db)).toBe(v);
    expect(schema()).toEqual(before);
  });

  test("ID columns are TEXT", () => {
    const db = openDb();
    for (const [t, c] of [
      ["videos", "id"],
      ["videos", "author_id"],
      ["accounts", "author_id"],
      ["runs", "run_id"],
    ]) {
      const cols = db.prepare(`PRAGMA table_info(${t})`).all() as { name: string; type: string }[];
      expect(cols.find((x) => x.name === c)?.type).toBe("TEXT");
    }
  });

  test("possibleReposts finds the same music_id and duration on two accounts", () => {
    const db = openDb();
    upsertVideo(db, video());
    upsertVideo(db, video({ id: "7110642235061947124", author_id: "6800000000000000002" }));
    upsertVideo(
      db,
      video({ id: "7110642235061947125", author_id: "6800000000000000003", duration_ms: 9000 }),
    );
    const rows = repostCandidates(db);
    expect(rows.map((r) => r.author_id).sort()).toEqual([
      "6800000000000000001",
      "6800000000000000002",
    ]);
    const groups = possibleReposts(rows);
    expect(groups).toHaveLength(1);
    // same author twice is not a repost across accounts
    expect(possibleReposts([video(), video({ id: "1" })])).toEqual([]);
  });
});

describe("schemas", () => {
  test("ScoreInput fills defaults and rejects numeric IDs", () => {
    const s = ScoreInput.parse({
      id: BIG,
      author_id: "1",
      create_time: "2026-11-02T10:00:00Z",
      observed_at: "2026-11-05T10:00:00Z",
      views: 10,
    });
    expect(s.history).toEqual([]);
    expect(s.market).toBe("unknown");
    expect(() => ScoreInput.parse({ ...s, id: 7110642235061947 })).toThrow();
  });
});

describe("budget", () => {
  test("stops before the cap, not after", () => {
    const b = new Budget(0.5);
    b.reserve(0.3).settle(0.28);
    expect(() => b.reserve(0.25)).toThrow(SpendCapError);
    const r = b.reserve(0.2);
    r.settle(0.21);
    expect(b.spentUsd).toBeCloseTo(0.49);
    expect(() => b.reserve(0.02)).toThrow(SpendCapError);
  });

  test("cancelled reservations free the room", () => {
    const b = new Budget(0.1);
    b.reserve(0.1).cancel();
    expect(b.remainingUsd).toBeCloseTo(0.1);
  });
});

describe("http", () => {
  const ok = (body: string) => new Response(body, { status: 200 });
  function harness(responses: (Response | Error)[]) {
    const calls: string[] = [];
    const sleeps: number[] = [];
    const get = createHttp({
      fetch: (async (url: string) => {
        calls.push(url);
        const r = responses.shift();
        if (r instanceof Error) throw r;
        return r as Response;
      }) as typeof fetch,
      sleep: async (ms) => void sleeps.push(ms),
      random: () => 0.5,
      now: () => 0,
    });
    return { get, calls, sleeps };
  }

  test("retries 500 and network errors, then succeeds with big IDs intact", async () => {
    const h = harness([new Response("", { status: 500 }), new Error("reset"), ok(`{"id":${BIG}}`)]);
    expect(await h.get("https://api.example.test/x")).toEqual({ id: BIG });
    expect(h.calls).toHaveLength(3);
  });

  test("honors Retry-After", async () => {
    const h = harness([
      new Response("", { status: 429, headers: { "retry-after": "7" } }),
      ok("{}"),
    ]);
    await h.get("https://api.example.test/x");
    expect(h.sleeps).toEqual([7000]);
  });

  test.each([400, 401, 402, 403])("never retries %i", async (status) => {
    const h = harness([new Response("no", { status }), ok("{}")]);
    await expect(h.get("https://api.example.test/x")).rejects.toBeInstanceOf(HttpError);
    expect(h.calls).toHaveLength(1);
  });

  test("404 returns null", async () => {
    expect(
      await harness([new Response("", { status: 404 })]).get("https://api.example.test/x"),
    ).toBeNull();
  });

  test("gives up after 4 retries", async () => {
    const h = harness(Array.from({ length: 6 }, () => new Response("", { status: 503 })));
    await expect(h.get("https://api.example.test/x")).rejects.toBeInstanceOf(HttpError);
    expect(h.calls).toHaveLength(5);
  });
});
