import { z } from "zod";

/** TikTok IDs exceed 2^53, so they are always strings. */
export const TikTokId = z.string().regex(/^\d{1,20}$/, "TikTok IDs are digit strings");

export const Market = z.enum(["US", "MX", "BR", "unknown"]);
export type Market = z.infer<typeof Market>;

export const MarketInfo = z.strictObject({
  market: Market,
  confidence: z.number().min(0).max(1),
  source: z.enum(["region", "language", "keyword", "none"]),
});
export type MarketInfo = z.infer<typeof MarketInfo>;

export const VideoKind = z.enum(["video", "slideshow"]);
export type VideoKind = z.infer<typeof VideoKind>;

const IsoDate = z.iso.datetime({ offset: false });
const Count = z.number().int().min(0);

export const Metrics = z.strictObject({
  views: Count,
  likes: Count.nullable(),
  comments: Count.nullable(),
  shares: Count.nullable(),
  saves: Count.nullable(),
});
export type Metrics = z.infer<typeof Metrics>;

export const Video = z.strictObject({
  id: TikTokId,
  author_id: TikTokId,
  /** Handles stay local: never in public outputs. */
  author_handle: z.string().nullable(),
  create_time: IsoDate,
  kind: VideoKind,
  metrics: Metrics,
  captured_at: IsoDate,
  followers: Count.nullable(),
  music_id: z.string().nullable(),
  duration_ms: Count.nullable(),
  caption_hash: z.string().nullable(),
  region: z.string().nullable(),
  market: MarketInfo,
  is_ad: z.boolean(),
  is_pinned: z.boolean(),
});
export type Video = z.infer<typeof Video>;

export const HistoryItem = z.strictObject({
  id: TikTokId,
  views: Count,
  create_time: IsoDate,
  kind: VideoKind,
  is_pinned: z.boolean(),
  is_ad: z.boolean(),
});
export type HistoryItem = z.infer<typeof HistoryItem>;

export const ScoreInput = z.strictObject({
  schema_version: z.literal("score-input-0.1.0").default("score-input-0.1.0"),
  id: TikTokId,
  /** Numeric author ID or a local handle: only used to group history, never published. */
  author_id: z.string().min(1),
  create_time: IsoDate,
  /** When the metrics were read. Age = observed_at - create_time. */
  observed_at: IsoDate,
  kind: VideoKind.default("video"),
  views: Count,
  likes: Count.nullable().default(null),
  comments: Count.nullable().default(null),
  shares: Count.nullable().default(null),
  saves: Count.nullable().default(null),
  /** Followers the first time the candidate was seen. */
  followers: Count.nullable().default(null),
  market: Market.default("unknown"),
  history: z.array(HistoryItem).default([]),
});
export type ScoreInput = z.infer<typeof ScoreInput>;
export type ScoreInputRaw = z.input<typeof ScoreInput>;

export const ScoreStatus = z.enum([
  "anomaly",
  "too_early",
  "below_floor",
  "outlier",
  "candidate",
  "normal",
]);
export type ScoreStatus = z.infer<typeof ScoreStatus>;

export const ScoreResult = z.strictObject({
  schema_version: z.literal("score-result-0.1.0"),
  id: TikTokId,
  scorer_version: z.string(),
  status: ScoreStatus,
  provisional: z.boolean(),
  z: z.number(),
  multiple: z.number(),
  base: z.number(),
  scale: z.number(),
  n: z.number().int().min(0),
  quality: z.number().nullable(),
});
export type ScoreResult = z.infer<typeof ScoreResult>;
