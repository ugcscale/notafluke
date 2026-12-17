import { parseTikTokLink } from "../adapters/sheet.ts";
import { APP_CATEGORIES } from "../classify/schema.ts";

/** One row of the maintainers' public hooks page: the starting point of the weekly index. */
export interface Seed {
  video_id: string;
  handle: string;
  app: string | null;
  app_category: (typeof APP_CATEGORIES)[number];
  created: string;
  views: number;
}

/** Fixed map from the hooks page categories to the taxonomy's app categories. */
export const PAGE_CATEGORIES: Record<string, (typeof APP_CATEGORIES)[number]> = {
  "ai tools (consumer-focused)": "ai_assistant",
  "creativity & design": "photo_video",
  "education & learning": "education",
  "entertainment & fun": "game",
  "finance & money": "finance",
  "food & drink": "health_fitness",
  "health & wellness": "health_fitness",
  "lifestyle & self-care": "health_fitness",
  "parenting & family": "utilities",
  "photo & video editing": "photo_video",
  "productivity & organization": "productivity",
  "shopping & deals": "utilities",
  "social & community": "dating_social",
  "travel & experiences": "utilities",
  "utilities & everyday tools": "utilities",
};

/** A hooks page category, or one of the taxonomy's app categories as is (other sources). */
export function pageCategory(raw: string): (typeof APP_CATEGORIES)[number] {
  const k = raw.trim().toLowerCase();
  return (PAGE_CATEGORIES[k] ??
    (APP_CATEGORIES as readonly string[]).find((c) => c === k) ??
    "other") as (typeof APP_CATEGORIES)[number];
}

/**
 * Reads the hooks page JSON ({ hooks: [{ category, company, date, link, views, ... }] }) and keeps
 * the rows posted after `since`, one per video, most viewed first.
 */
export function seedsFromHooksPage(json: unknown, since: string): Seed[] {
  const hooks = (json as { hooks?: unknown[] } | null)?.hooks;
  if (!Array.isArray(hooks)) throw new Error("expected the hooks page JSON: { hooks: [...] }");
  const from = Date.parse(since);
  const out = new Map<string, Seed>();
  for (const h of hooks as Record<string, unknown>[]) {
    const link = parseTikTokLink(String(h.link ?? ""));
    const t = Date.parse(String(h.date ?? ""));
    if (!link?.handle || Number.isNaN(t) || t < from || out.has(link.id)) continue;
    const app = String(h.company ?? "").trim();
    out.set(link.id, {
      video_id: link.id,
      handle: link.handle,
      app: app || null,
      app_category: pageCategory(String(h.category ?? "")),
      created: new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z"),
      views: Number(h.views) || 0,
    });
  }
  return [...out.values()].sort((a, b) => b.views - a.views || (a.video_id < b.video_id ? -1 : 1));
}

/** Unique accounts of the seeds, in seed order. */
export function seedAccounts(seeds: readonly Seed[]): string[] {
  return [...new Set(seeds.map((s) => s.handle))];
}
