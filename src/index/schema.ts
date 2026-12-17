import { z } from "zod";

export const INDEX_SCHEMA_VERSION = "index-0.1.0";

export const UnitsBucket = z.enum(["3", "4", "5-9", "10+"]);
export const ViewsRange = z.enum(["<10k", "10k-50k", "50k-100k", "100k-500k", "500k-1M", "1M+"]);
export const LiftRange = z.enum(["<2x", "2-5x", "5-10x", "10-30x", "30-100x", "100x+"]);
export const FollowersRange = z.enum(["unknown", "<1k", "1k-10k", "10k-100k", "100k-1M", "1M+"]);
export const PublicMarket = z.enum(["US", "MX", "BR", "LATAM"]);

/** One aggregated pattern. Never a video: no IDs, handles, URLs, captions, hooks or exact metrics. */
export const PatternRow = z.strictObject({
  pattern_key: z.string().regex(/^[a-z_]+\.[a-z_]+\.(US|MX|BR|LATAM)$/),
  format_id: z.string().regex(/^[a-z_]+\.[a-z_]+$/),
  format: z.string().regex(/^[a-z_]+$/),
  hook_type: z.string().regex(/^[a-z_]+$/),
  market: PublicMarket,
  week: z.string().regex(/^\d{4}-W\d{2}$/),
  status: z.enum(["validated", "single_app"]),
  units_bucket: UnitsBucket,
  /** Units that posted the format, hit or not, in the same buckets: the denominator. */
  tried_bucket: UnitsBucket,
  apps: z.number().int().min(1).max(99),
  app_names: z.array(z.string().min(1).max(60)).max(20),
  app_categories: z.array(z.string().regex(/^[a-z_]+$/)).max(12),
  views_range: ViewsRange,
  lift_range: LiftRange,
  followers_range: FollowersRange,
  hook_template: z.string().max(140).nullable(),
  paid_disclosure: z.boolean(),
  provenance: z.enum(["local_scan", "index"]),
  verification: z.enum(["unverified", "maintainer_audited"]),
  sources: z.strictObject({ scans: z.number().int().min(1) }),
  discovered_by: z.null(),
});
export type PatternRow = z.infer<typeof PatternRow>;

/** The weekly dump and `export --derived` share this envelope; `kind` tells them apart. */
export const IndexDoc = z.strictObject({
  schema_version: z.literal(INDEX_SCHEMA_VERSION),
  kind: z.enum(["dump", "derived"]),
  week: z.string().regex(/^\d{4}-W\d{2}$/),
  generated_at: z.string(),
  scorer_version: z.string(),
  model: z.string(),
  prompt_version: z.string(),
  taxonomy_version: z.string(),
  /** Promo videos classified in the window, after removals: the n behind every row. */
  n_videos: z.number().int().min(0),
  license: z.literal("CC-BY-4.0"),
  rows: z.array(PatternRow),
});
export type IndexDoc = z.infer<typeof IndexDoc>;
export type UnitsBucket = z.infer<typeof UnitsBucket>;
export type ViewsRange = z.infer<typeof ViewsRange>;
export type LiftRange = z.infer<typeof LiftRange>;
export type FollowersRange = z.infer<typeof FollowersRange>;

export const UPDATE_SCHEMA_VERSION = "update-0.1.0";

/**
 * What one weekly run looked at and changed, published next to the snapshot as
 * data/updates/YYYY-WNN.json. Counts and pattern keys only: never an account, app, video or keyword.
 */
export const UpdateDoc = z.strictObject({
  schema_version: z.literal(UPDATE_SCHEMA_VERSION),
  week: z.string().regex(/^\d{4}-W\d{2}$/),
  generated_at: z.string(),
  /** Seed posts by source; null when the source was off that week. */
  seeds: z.strictObject({
    hooks_page: z.number().int().min(0).nullable(),
    ugcformats: z.number().int().min(0).nullable(),
    keyword_search: z.number().int().min(0).nullable(),
    store_charts: z.number().int().min(0).nullable(),
  }),
  /** Proxy countries the keyword searches ran from (US, MX, BR...). */
  markets_searched: z.array(z.string().regex(/^[A-Z]{2}$/)).max(20),
  accounts: z.number().int().min(0),
  n_videos: z.number().int().min(0),
  pattern_rows: z.number().int().min(0),
  validated: z.number().int().min(0),
  new_patterns: z.array(z.string().regex(/^[a-z_]+\.[a-z_]+\.(US|MX|BR|LATAM)$/)),
  dropped_patterns: z.array(z.string().regex(/^[a-z_]+\.[a-z_]+\.(US|MX|BR|LATAM)$/)),
  spent_usd: z.number().min(0).nullable(),
  license: z.literal("CC-BY-4.0"),
});
export type UpdateDoc = z.infer<typeof UpdateDoc>;
