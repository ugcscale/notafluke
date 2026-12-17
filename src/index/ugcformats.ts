// UGC Formats (ugcformats.com) as a second source of accounts for the weekly index.
// Its public JSON API is free and keyless; its terms (2026-11-28) ask to use the API instead of
// scraping, to stay under its rate limit and to link back when results are shown publicly.
// notafluke only takes which TikTok posts to start from: it fetches each account's history itself
// and never stores or republishes UGC Formats' own data (breakdowns, tags, transcripts).
import type { APP_CATEGORIES } from "../classify/schema.ts";

export const UGCFORMATS_API = "https://www.ugcformats.com/api/formats";
/** Signed-out lists return 24 results; each query asks for one slice of the library. */
export const UGCFORMATS_QUERIES: readonly Record<string, string>[] = [
  ...[
    "AI & productivity",
    "Creative tools",
    "Education",
    "Food & drink",
    "Health & fitness",
    "Home & lifestyle",
    "Money & shopping",
    "Social & dating",
    "Travel & entertainment",
  ].map((industry) => ({ industry })),
  { region: "MX" },
  { region: "BR" },
];

type AppCategory = (typeof APP_CATEGORIES)[number];

/** Fixed map from UGC Formats topics (a brand's field) to the taxonomy's app categories. */
export const TOPIC_CATEGORIES: Record<string, AppCategory> = {
  "ai companions": "ai_assistant",
  "ai tools": "ai_assistant",
  "ai video": "photo_video",
  design: "photo_video",
  "photo editing": "photo_video",
  "video editing": "photo_video",
  productivity: "productivity",
  business: "productivity",
  careers: "productivity",
  writing: "productivity",
  "screen time": "productivity",
  "calorie tracking": "health_fitness",
  fitness: "health_fitness",
  health: "health_fitness",
  wellness: "health_fitness",
  "self-improvement": "health_fitness",
  food: "health_fitness",
  "period care": "femtech",
  "period tracking": "femtech",
  money: "finance",
  "homework help": "education",
  "study tools": "education",
  reading: "education",
  kids: "education",
  "language learning": "language_learning",
  dating: "dating_social",
  social: "dating_social",
  astrology: "dating_social",
  games: "game",
  music: "game",
  movies: "game",
  sports: "game",
  utilities: "utilities",
  shopping: "utilities",
  travel: "utilities",
  parenting: "utilities",
  "home & kitchen": "utilities",
  pets: "utilities",
};

export interface HooksPageRow {
  category: string;
  company: string;
  date: string;
  link: string;
  views: number;
}

/**
 * Turns `/api/formats` items into rows of the hooks page shape that `seedsFromHooksPage` reads.
 * Keeps app brands on TikTok, posted on or after `since`, one row per post.
 */
export function rowsFromUgcFormats(items: readonly unknown[], since: string): HooksPageRow[] {
  const from = Date.parse(since);
  const out = new Map<string, HooksPageRow>();
  for (const raw of items as Record<string, unknown>[]) {
    const src = (raw.source ?? {}) as Record<string, unknown>;
    const url = String(src.url ?? "");
    const t = Date.parse(String(raw.publishedAt ?? ""));
    if (raw.platform !== "TikTok" || String(raw.brandKind ?? "").toLowerCase() !== "app") continue;
    if (!/tiktok\.com\/@[^/?#]+\/(video|photo)\/\d+/.test(url) || Number.isNaN(t) || t < from)
      continue;
    out.set(url, {
      category: TOPIC_CATEGORIES[String(raw.topic ?? "").toLowerCase()] ?? "other",
      company: String(src.brand ?? raw.category ?? "").trim(),
      date: new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z"),
      link: url,
      views: Number(raw.views) || 0,
    });
  }
  return [...out.values()];
}
