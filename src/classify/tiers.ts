import type { Budget } from "../adapters/budget.ts";
import type { GetJson } from "../adapters/http.ts";
import type { ScoreStatus, Video } from "../core/schema.ts";
import type { Db } from "../db/index.ts";
import { type MediaOptions, withMedia } from "./media.ts";
import { estimateUsd, type ModelId, SYSTEM_TOKENS, VIDEO_TOKENS_PER_SECOND } from "./models.ts";
import { classifyCall, type Part } from "./openrouter.ts";
import { PROMPT_VERSION, SYSTEM_PROMPT, textInput } from "./prompt.ts";
import type { Classification } from "./schema.ts";

export interface ClassifyItem {
  video: Video;
  caption: string | null;
  app_hint?: string | null;
  media_url: string | null;
  status: ScoreStatus;
}

export interface Classified {
  video_id: string;
  tier: 1 | 2;
  output: Classification | null;
  error: string | null;
  /** apparent_minor: the video is removed from every output. */
  removed: boolean;
  cost_usd: number;
  prompt_tokens: number;
  cached: boolean;
}

export interface ClassifyOptions {
  apiKey: string;
  http: GetJson;
  model: ModelId;
  budget?: Budget;
  db?: Db;
  media?: MediaOptions;
  /** At most this many videos go to the video tier in one run. */
  maxVideoTier: number;
  now?: () => string;
  onProgress?: (done: number, total: number) => void;
}

export const expectedTokens = (durationMs: number | null) =>
  SYSTEM_TOKENS + 150 + Math.ceil(((durationMs ?? 30_000) / 1000) * VIDEO_TOKENS_PER_SECOND);

export const isPromo = (c: Classification | null) =>
  c !== null && c.app.name !== null && c.app.confidence >= 0.5;
const VIDEO_STATUSES = new Set<ScoreStatus>(["outlier", "candidate"]);

/** `sensitive` keeps no verbatim hook, transcript or evidence text. */
export function sanitize(c: Classification): Classification {
  if (!c.flags.sensitive) return c;
  return {
    ...c,
    evidence: "(not stored: sensitive)",
    hook: { ...c.hook, spoken_verbatim: null, on_screen_verbatim: null, translation_en: null },
    cta: { ...c.cta, text: null },
  };
}

/** Upper bound for a run: text tier for every candidate plus the video tier cap. */
export function estimateClassifyUsd(
  model: ModelId,
  candidates: number,
  maxVideoTier: number,
  avgDurationMs = 30_000,
): number {
  return (
    candidates * estimateUsd(model, 1, null) +
    Math.min(maxVideoTier, candidates) * estimateUsd(model, 2, avgDurationMs)
  );
}

function cached(db: Db | undefined, id: string, model: string, tier: number): Classified | null {
  if (!db) return null;
  const row = db
    .prepare(
      "SELECT output, error, prompt_tokens FROM classifications WHERE video_id = ? AND model = ? AND prompt_version = ? AND tier = ?",
    )
    .get(id, model, PROMPT_VERSION, tier) as
    | { output: string | null; error: string | null; prompt_tokens: number }
    | undefined;
  if (!row) return null;
  const output = row.output ? (JSON.parse(row.output) as Classification) : null;
  return {
    video_id: id,
    tier: tier as 1 | 2,
    output,
    error: row.error,
    removed: output?.flags.apparent_minor ?? false,
    cost_usd: 0,
    prompt_tokens: row.prompt_tokens,
    cached: true,
  };
}

function store(
  db: Db | undefined,
  c: Classified,
  model: string,
  now: string,
  completionTokens: number,
): void {
  db?.prepare(
    `INSERT OR REPLACE INTO classifications (video_id, model, prompt_version, tier, output, error, prompt_tokens, completion_tokens, cost_usd, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    c.video_id,
    model,
    PROMPT_VERSION,
    c.tier,
    c.output ? JSON.stringify(c.output) : null,
    c.error,
    c.prompt_tokens,
    completionTokens,
    c.cost_usd,
    now,
  );
}

async function one(o: ClassifyOptions, item: ClassifyItem, tier: 1 | 2): Promise<Classified> {
  const hit = cached(o.db, item.video.id, o.model, tier);
  if (hit) return hit;
  const text: Part = {
    type: "text",
    text: textInput(item.caption, { ...item.video, app_hint: item.app_hint }),
  };
  const run = (parts: Part[]) =>
    classifyCall(
      o,
      o.model,
      SYSTEM_PROMPT,
      parts,
      estimateUsd(o.model, tier, item.video.duration_ms),
    );
  const r =
    tier === 1
      ? await run([text])
      : await withMedia(
          item.media_url as string,
          (dataUrl) =>
            run([
              {
                type: "text",
                text: `${textInput(item.caption, { ...item.video, app_hint: item.app_hint }).replace("Only the text above is available (no video).", "The video follows.")}`,
              },
              { type: "video_url", video_url: { url: dataUrl, processing: "static" } },
            ]),
          o.media,
        );
  let output = r.output ? sanitize(r.output) : null;
  // the spec: more than 2x the expected input tokens means the video was not what we thought
  if (output && tier === 2 && r.promptTokens > 2 * expectedTokens(item.video.duration_ms))
    output = { ...output, needs_review: true };
  const c: Classified = {
    video_id: item.video.id,
    tier,
    output,
    error: r.error,
    removed: output?.flags.apparent_minor ?? false,
    cost_usd: r.costUsd,
    prompt_tokens: r.promptTokens,
    cached: false,
  };
  store(o.db, c, o.model, (o.now ?? (() => new Date().toISOString()))(), r.completionTokens);
  return c;
}

/**
 * Tier 1 (text) for every candidate; tier 2 (video) only for app promos with status outlier or
 * candidate and a media URL from this run, most extreme first, up to `maxVideoTier`.
 */
export async function classifyAll(
  items: ClassifyItem[],
  o: ClassifyOptions,
): Promise<Map<string, Classified>> {
  const out = new Map<string, Classified>();
  let done = 0;
  for (const item of items) {
    out.set(item.video.id, await one(o, item, 1));
    o.onProgress?.(++done, items.length);
  }
  const toVideo = items
    .filter(
      (i) =>
        VIDEO_STATUSES.has(i.status) && i.media_url && isPromo(out.get(i.video.id)?.output ?? null),
    )
    .slice(0, o.maxVideoTier);
  for (const item of toVideo) {
    try {
      const v = await one(o, item, 2);
      if (v.output) out.set(item.video.id, v);
    } catch (e) {
      // media failures keep the text result and flag it for review
      const t = out.get(item.video.id);
      if (t?.output)
        out.set(item.video.id, {
          ...t,
          output: { ...t.output, needs_review: true },
          error: (e as Error).message,
        });
    }
  }
  return out;
}
