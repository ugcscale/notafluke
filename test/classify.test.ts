import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Budget } from "../src/adapters/budget.ts";
import { hostAllowed, MediaError, withMedia } from "../src/classify/media.ts";
import { estimateUsd } from "../src/classify/models.ts";
import { buildRequest, classifyCall, PRIVACY_ROUTING } from "../src/classify/openrouter.ts";
import { PROMPT_VERSION, SYSTEM_PROMPT } from "../src/classify/prompt.ts";
import { type Classification, classificationJsonSchema, TAXONOMY } from "../src/classify/schema.ts";
import {
  type ClassifyItem,
  classifyAll,
  estimateClassifyUsd,
  sanitize,
} from "../src/classify/tiers.ts";
import type { ScoreStatus, Video } from "../src/core/schema.ts";
import { openDb } from "../src/db/index.ts";

const base: Classification = {
  evidence: "A person films the app screen and says what it does.",
  language: "en",
  app: { name: "Fictional App", confidence: 0.9, seen_in: ["caption"] },
  app_category: "productivity",
  format: "pov_skit",
  hook: {
    spoken_verbatim: "POV: you finally",
    on_screen_verbatim: null,
    type: "pov_scenario",
    translation_en: null,
  },
  app_placement: "end_demo",
  cta: { type: "link_in_bio", text: "link in bio" },
  flags: { apparent_minor: false, sensitive: false, paid_disclosure: false },
  needs_review: false,
};

function video(i: number): Video {
  // only the fields the classifier reads
  return {
    id: String(7_100_000_000_000_000_000n + BigInt(i)),
    duration_ms: 20_000,
    kind: "video",
  } as unknown as Video;
}

/** Fake OpenRouter: answers with `reply(i)` for the i-th request and records each body. */
function fakeOpenRouter(reply: (body: Record<string, unknown>) => Classification) {
  const bodies: Record<string, unknown>[] = [];
  const http = async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    bodies.push(body);
    return {
      model: body.model,
      choices: [{ message: { content: JSON.stringify(reply(body)) } }],
      usage: { prompt_tokens: 3000, completion_tokens: 250, cost: 0.001 },
    };
  };
  return { http: http as never, bodies };
}

const okResponse = (bytes = 1000) =>
  new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { "content-length": String(bytes) },
  });

describe("request contract", () => {
  it("always denies data collection, asks for zero retention and never uses free models", () => {
    const r = buildRequest("google/gemini-3.1-flash-lite", "s", [{ type: "text", text: "t" }]);
    expect(r.provider).toEqual(PRIVACY_ROUTING);
    expect(PRIVACY_ROUTING).toMatchObject({ data_collection: "deny", zdr: true });
    expect(() => buildRequest("google/x:free" as never, "s", [])).toThrow(/free/);
  });

  it("sends a strict JSON schema with every field required", () => {
    const s = classificationJsonSchema() as {
      additionalProperties: boolean;
      required: string[];
      properties: object;
    };
    expect(s.additionalProperties).toBe(false);
    expect(s.required.sort()).toEqual(Object.keys(s.properties).sort());
  });

  it("the prompt lists every taxonomy id and has a stable version", () => {
    for (const f of TAXONOMY.formats) expect(SYSTEM_PROMPT).toContain(`- ${f.id}:`);
    for (const h of TAXONOMY.hooks) expect(SYSTEM_PROMPT).toContain(`- ${h.id}:`);
    expect(PROMPT_VERSION).toMatch(/^p1\+[0-9a-f]{8}$/);
  });

  it("settles the budget with the real cost and reports invalid output as an error", async () => {
    const budget = new Budget(1);
    const http = (async () => ({
      choices: [{ message: { content: '{"format":"not_a_format"}' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.0042 },
    })) as never;
    const r = await classifyCall(
      { apiKey: "k", http, budget },
      "google/gemini-3.1-flash-lite",
      "s",
      [],
      0.01,
    );
    expect(r.output).toBeNull();
    expect(r.error).toBeTruthy();
    expect(budget.spentUsd).toBeCloseTo(0.0042);
  });
});

describe("media", () => {
  const root = () => mkdtempSync(join(tmpdir(), "nf-media-test-"));

  it("only accepts https TikTok CDN hosts", () => {
    expect(hostAllowed("https://v16-webapp.tiktokcdn-us.com/a.mp4")).toBe(true);
    expect(hostAllowed("http://v16-webapp.tiktokcdn.com/a.mp4")).toBe(false);
    expect(hostAllowed("https://tiktokcdn.com.evil.example/a.mp4")).toBe(false);
    expect(hostAllowed("https://example.com/a.mp4")).toBe(false);
  });

  it("refuses a host outside the list without fetching", async () => {
    let called = false;
    const f = (async () => {
      called = true;
      return okResponse();
    }) as typeof fetch;
    await expect(
      withMedia("https://example.com/v.mp4", async () => 1, { fetch: f }),
    ).rejects.toBeInstanceOf(MediaError);
    expect(called).toBe(false);
  });

  it("never sends a Cookie and deletes the temp file on success and on failure", async () => {
    const tmpRoot = root();
    const seen: Headers[] = [];
    const f = (async (_u: string, init?: RequestInit) => {
      seen.push(new Headers(init?.headers));
      return okResponse();
    }) as typeof fetch;
    const n = await withMedia("https://a.tiktokcdn.com/v.mp4", async (d) => d.length, {
      fetch: f,
      tmpRoot,
    });
    expect(n).toBeGreaterThan(0);
    await expect(
      withMedia(
        "https://a.tiktokcdn.com/v.mp4",
        async () => {
          throw new Error("model failed");
        },
        { fetch: f, tmpRoot },
      ),
    ).rejects.toThrow("model failed");
    expect(seen.every((h) => !h.has("cookie"))).toBe(true);
    expect(readdirSync(tmpRoot)).toEqual([]);
    expect(existsSync(tmpRoot)).toBe(true);
  });

  it("refuses files above the size limit and redirects to other hosts", async () => {
    const tmpRoot = root();
    const big = (async () => okResponse(2048)) as typeof fetch;
    await expect(
      withMedia("https://a.tiktokcdn.com/v.mp4", async () => 1, {
        fetch: big,
        maxBytes: 1024,
        tmpRoot,
      }),
    ).rejects.toThrow(/size/);
    const redirected = (async () => {
      const r = okResponse();
      Object.defineProperty(r, "url", { value: "https://evil.example/v.mp4" });
      return r;
    }) as typeof fetch;
    await expect(
      withMedia("https://a.tiktokcdn.com/v.mp4", async () => 1, { fetch: redirected, tmpRoot }),
    ).rejects.toThrow(/redirected/);
    expect(readdirSync(tmpRoot)).toEqual([]);
  });
});

describe("tiers and flags", () => {
  const items = (statuses: ScoreStatus[]): ClassifyItem[] =>
    statuses.map((status, i) => ({
      video: video(i),
      caption: `caption ${i}`,
      media_url: "https://a.tiktokcdn.com/v.mp4",
      status,
    }));
  const media = {
    fetch: (async () => okResponse()) as typeof fetch,
    tmpRoot: mkdtempSync(join(tmpdir(), "nf-tier-")),
  };

  it("sends under 30% to the video tier on a typical run", async () => {
    const statuses: ScoreStatus[] = [
      ...Array<ScoreStatus>(4).fill("outlier"),
      ...Array<ScoreStatus>(6).fill("candidate"),
      ...Array<ScoreStatus>(20).fill("below_floor"),
      ...Array<ScoreStatus>(10).fill("too_early"),
    ];
    // half of the text results are not app promos
    const { http, bodies } = fakeOpenRouter((b) => {
      const text = JSON.stringify(b.messages);
      const i = Number(text.match(/caption (\d+)/)?.[1] ?? 0);
      return i % 2 === 0 ? base : { ...base, app: { name: null, confidence: 0, seen_in: [] } };
    });
    const out = await classifyAll(items(statuses), {
      apiKey: "k",
      http,
      model: "google/gemini-3.1-flash-lite",
      media,
      maxVideoTier: 50,
    });
    const videoCalls = bodies.filter((b) =>
      JSON.stringify(b.messages).includes("video_url"),
    ).length;
    expect(out.size).toBe(40);
    expect(videoCalls).toBe(5);
    expect(videoCalls / out.size).toBeLessThan(0.3);
    expect(readdirSync(media.tmpRoot)).toEqual([]);
  });

  it("marks apparent minors as removed and keeps no verbatim text for sensitive videos", async () => {
    const { http } = fakeOpenRouter((b) => {
      const text = JSON.stringify(b.messages);
      if (text.includes("caption 0"))
        return { ...base, flags: { ...base.flags, apparent_minor: true } };
      return { ...base, flags: { ...base.flags, sensitive: true } };
    });
    const out = await classifyAll(items(["below_floor", "below_floor"]), {
      apiKey: "k",
      http,
      model: "google/gemini-3.1-flash-lite",
      maxVideoTier: 0,
    });
    const [minor, sensitive] = [...out.values()];
    expect(minor?.removed).toBe(true);
    expect(sensitive?.removed).toBe(false);
    expect(sensitive?.output?.hook.spoken_verbatim).toBeNull();
    expect(sensitive?.output?.hook.on_screen_verbatim).toBeNull();
    expect(sensitive?.output?.evidence).not.toContain("person");
    expect(sanitize(base)).toBe(base);
  });

  it("caches by video, model and prompt version", async () => {
    const db = openDb(":memory:");
    const { http, bodies } = fakeOpenRouter(() => base);
    const o = {
      apiKey: "k",
      http,
      model: "google/gemini-3.1-flash-lite" as const,
      db,
      maxVideoTier: 0,
    };
    await classifyAll(items(["candidate"]), o);
    const again = await classifyAll(items(["candidate"]), o);
    expect(bodies).toHaveLength(1);
    expect([...again.values()][0]?.cached).toBe(true);
  });

  it("estimates the run cost as text for all plus the video cap", () => {
    const m = "google/gemini-3.1-flash-lite";
    expect(estimateClassifyUsd(m, 100, 10)).toBeCloseTo(
      100 * estimateUsd(m, 1, null) + 10 * estimateUsd(m, 2, 30_000),
    );
  });
});
