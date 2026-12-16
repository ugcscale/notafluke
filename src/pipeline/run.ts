import type { Budget } from "../adapters/budget.ts";
import type { Provider } from "../adapters/fixtures.ts";
import { normalizeItem } from "../adapters/normalize.ts";
import type { HistoryItem, Market, ScoreInput, ScoreResult, Video } from "../core/schema.ts";
import type { Db } from "../db/index.ts";
import { upsertVideo } from "../db/index.ts";
import type { Seed } from "../index/seeds.ts";
import type { Cohort } from "../score/cohort.ts";
import { score } from "../score/hookscore.ts";

export interface RunOptions {
  keywords: string[];
  market: Market;
  /** Search pages per keyword. */
  pages: number;
  /** Accounts whose history is fetched (the ones with the most-viewed candidates). */
  maxAccounts: number;
  /** Profile pages per account (about 10 videos each). */
  historyPages: number;
  capturedAt: string;
  runId: string;
  command: string;
  /** Index mode: start from these videos (the hooks page) instead of a keyword search. */
  seeds?: readonly Seed[];
  /** Index mode: keep paging an account until its listed videos are found, up to this many pages. */
  maxHistoryPages?: number;
}

export interface Scored {
  video: Video;
  result: ScoreResult;
  keywords: string[];
  caption: string | null;
  /** Download URL returned by the provider in this run: memory only, never stored. */
  media_url: string | null;
  /** App named by the source list (index mode), passed to the classifier as a hint. */
  app_hint?: string | null;
}

export interface RunOutput {
  db: Db;
  runId: string;
  scored: Scored[];
  inputs: ScoreInput[];
  calls: number;
  historyAccounts: number;
}

/** Upper bound of paid calls: every search page plus every history page of every account. */
export function estimateCalls(
  o: Pick<
    RunOptions,
    "keywords" | "pages" | "maxAccounts" | "historyPages" | "seeds" | "maxHistoryPages"
  >,
): number {
  if (o.seeds) {
    const accounts = new Set(o.seeds.map((s) => s.handle)).size;
    return Math.min(accounts, o.maxAccounts) * Math.max(o.historyPages, o.maxHistoryPages ?? 0);
  }
  return o.keywords.length * o.pages + o.maxAccounts * o.historyPages;
}

/** discover, dedupe, history, score, save. Same code for the demo and for real runs. */
export async function runPipeline(
  provider: Provider,
  db: Db,
  cohort: Cohort,
  o: RunOptions,
  budget?: Budget,
  estimatedUsd?: number,
): Promise<RunOutput> {
  db.prepare(
    "INSERT INTO runs (run_id, command, started_at, market, max_usd, estimated_usd) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(o.runId, o.command, o.capturedAt, o.market, budget?.capUsd ?? null, estimatedUsd ?? null);
  let calls = 0;
  const found = new Map<
    string,
    {
      video: Video;
      keywords: string[];
      rank: number;
      caption: string | null;
      media_url: string | null;
      app_hint?: string | null;
    }
  >();
  const discovery = db.prepare(
    "INSERT OR IGNORE INTO discoveries (run_id, video_id, keyword, endpoint, rank) VALUES (?, ?, ?, ?, ?)",
  );

  // 1. discover and dedupe by video ID (search is not deterministic; cursors are never mixed)
  for (const keyword of o.keywords) {
    let cursor: string | undefined;
    for (let p = 0; p < o.pages; p++) {
      const page = await provider.searchTop({
        query: keyword,
        region: o.market,
        publish_time: "this-month",
        cursor,
      });
      calls++;
      page.items.forEach((item, i) => {
        const n = normalizeItem(item, { captured_at: o.capturedAt, keyword_market: o.market });
        if (!n) return;
        discovery.run(o.runId, n.video.id, keyword, "search/top", p * 100 + i);
        const hit = found.get(n.video.id);
        if (hit) hit.keywords.push(keyword);
        else
          found.set(n.video.id, {
            video: n.video,
            keywords: [keyword],
            rank: found.size,
            caption: n.caption,
            media_url: n.media_url,
          });
      });
      if (!page.cursor) break;
      cursor = page.cursor;
    }
  }

  // 2. candidates: no ads, no pinned
  const candidates = [...found.values()].filter((c) => !c.video.is_ad && !c.video.is_pinned);
  for (const c of candidates) upsertVideo(db, c.video);

  // 3. history only for accounts with a candidate above the market floor, most viewed first
  const best = new Map<string, Video>();
  for (const { video } of candidates) {
    if (video.metrics.views < cohort.min_views[video.market.market]) continue;
    const b = best.get(video.author_id);
    if (!b || video.metrics.views > b.metrics.views) best.set(video.author_id, video);
  }
  const authors: { author_id: string | undefined; author_handle: string | null }[] = o.seeds
    ? [...new Set(o.seeds.map((s) => s.handle))]
        .slice(0, o.maxAccounts)
        .map((h) => ({ author_id: undefined, author_handle: h }))
    : [...best.values()]
        .sort((a, b) => b.metrics.views - a.metrics.views || (a.author_id < b.author_id ? -1 : 1))
        .slice(0, o.maxAccounts);
  const seedById = new Map((o.seeds ?? []).map((s) => [s.video_id, s]));
  const history = new Map<string, HistoryItem[]>();
  for (const a of authors) {
    if (!a.author_handle) continue;
    let authorId = a.author_id;
    const missing = new Set(
      (o.seeds ?? []).filter((s) => s.handle === a.author_handle).map((s) => s.video_id),
    );
    // keep one page after the last listed video, so it has previous videos to score against
    let lastSeedPage = -1;
    const cap = Math.max(o.historyPages, o.maxHistoryPages ?? o.historyPages);
    const items: HistoryItem[] = [];
    let cursor: string | undefined;
    for (let p = 0; p < cap; p++) {
      if (p >= o.historyPages && missing.size === 0 && p - 1 > lastSeedPage) break;
      const page = await provider.profileVideos({
        handle: a.author_handle,
        user_id: authorId,
        max_cursor: cursor,
      });
      calls++;
      for (const raw of page.items) {
        const n = normalizeItem(raw, { captured_at: o.capturedAt, keyword_market: o.market });
        if (!n) continue;
        // index mode learns the account ID from its own profile page
        authorId ??= n.video.author_id;
        if (n.video.author_id !== authorId) continue;
        upsertVideo(db, n.video);
        if (missing.delete(n.video.id)) lastSeedPage = p;
        const seed = seedById.get(n.video.id);
        if (seed && !found.has(n.video.id) && !n.video.is_ad && !n.video.is_pinned) {
          discovery.run(o.runId, n.video.id, "hooks-page", "index/seed", found.size);
          found.set(n.video.id, {
            video: n.video,
            keywords: ["hooks-page"],
            rank: found.size,
            caption: n.caption,
            media_url: n.media_url,
            app_hint: seed.app,
          });
          candidates.push(found.get(n.video.id) as (typeof candidates)[number]);
        }
        items.push({
          id: n.video.id,
          views: n.video.metrics.views,
          create_time: n.video.create_time,
          kind: n.video.kind,
          is_pinned: n.video.is_pinned,
          is_ad: n.video.is_ad,
        });
      }
      if (!page.cursor) break;
      cursor = page.cursor;
    }
    if (authorId) history.set(authorId, items);
  }

  // 4. score every candidate (accounts without fetched history score against the size prior)
  const save = db.prepare(
    `INSERT OR REPLACE INTO scores (video_id, run_id, scorer_version, status, provisional, z, multiple, base, scale, n, quality)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const scored: Scored[] = [];
  const inputs: ScoreInput[] = [];
  for (const c of candidates) {
    const v = c.video;
    const input: ScoreInput = {
      schema_version: "score-input-0.1.0",
      id: v.id,
      author_id: v.author_id,
      create_time: v.create_time,
      observed_at: v.captured_at,
      kind: v.kind,
      views: v.metrics.views,
      likes: v.metrics.likes,
      comments: v.metrics.comments,
      shares: v.metrics.shares,
      saves: v.metrics.saves,
      followers: v.followers,
      market: v.market.market,
      history: history.get(v.author_id) ?? [],
    };
    const r = score(input, cohort);
    save.run(
      v.id,
      o.runId,
      r.scorer_version,
      r.status,
      r.provisional ? 1 : 0,
      r.z,
      r.multiple,
      r.base,
      r.scale,
      r.n,
      r.quality,
    );
    inputs.push(input);
    scored.push({
      video: v,
      result: r,
      keywords: c.keywords,
      caption: c.caption,
      media_url: c.media_url,
      app_hint: c.app_hint ?? null,
    });
  }
  scored.sort((a, b) => b.result.z - a.result.z || (a.video.id < b.video.id ? -1 : 1));
  db.prepare(
    "UPDATE runs SET finished_at = ?, spent_usd = ?, status = 'done' WHERE run_id = ?",
  ).run(o.capturedAt, budget?.spentUsd ?? 0, o.runId);
  return { db, runId: o.runId, scored, inputs, calls, historyAccounts: authors.length };
}
