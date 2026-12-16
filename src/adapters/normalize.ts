import { createHash } from "node:crypto";
import type { Market, MarketInfo, Video } from "../core/schema.ts";

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" ? (x as Raw) : {});
const str = (x: unknown): string | null =>
  typeof x === "string" && x !== ""
    ? x
    : typeof x === "number" && Number.isSafeInteger(x)
      ? String(x)
      : null;
const int = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.round(x) : null;

const TARGET = new Set<Market>(["US", "MX", "BR"]);

/**
 * Market from the item's `region` first, then the caption language, then the keyword's market.
 * The `region` request parameter only moves the proxy, so it is never used here.
 */
export function marketOf(
  region: string | null,
  language: string | null,
  keywordMarket: Market | null,
): MarketInfo {
  if (region) {
    const r = region.toUpperCase() as Market;
    return TARGET.has(r)
      ? { market: r, confidence: 0.8, source: "region" }
      : { market: "unknown", confidence: 0.6, source: "region" };
  }
  const lang = language?.slice(0, 2).toLowerCase() ?? null;
  if (lang === "pt") return { market: "BR", confidence: 0.5, source: "language" };
  if (lang === "es") return { market: "MX", confidence: 0.4, source: "language" };
  if (lang === "en") return { market: "US", confidence: 0.3, source: "language" };
  if (keywordMarket) return { market: keywordMarket, confidence: 0.2, source: "keyword" };
  return { market: "unknown", confidence: 0, source: "none" };
}

export function captionHash(desc: string | null): string | null {
  if (!desc) return null;
  const norm = desc.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  return createHash("sha256").update(norm).digest("hex").slice(0, 16);
}

function isoOf(t: unknown): string | null {
  if (typeof t === "number" && t > 0)
    return new Date(t * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  if (typeof t === "string") {
    const ms = Date.parse(t);
    if (!Number.isNaN(ms)) return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  }
  return null;
}

function firstUrl(...addrs: unknown[]): string | null {
  for (const a of addrs) {
    const list = obj(a).url_list;
    if (Array.isArray(list) && typeof list[0] === "string") return list[0];
  }
  return null;
}

export interface Normalized {
  video: Video;
  /** Download URL returned in this run; used only for classification, never stored. */
  media_url: string | null;
  paid_partnership: boolean;
  caption: string | null;
}

/** Maps one item of keyword search, top search or profile videos to `Video`. Returns null if unusable. */
export function normalizeItem(
  item: Raw,
  ctx: { captured_at: string; keyword_market?: Market | null },
): Normalized | null {
  const id = str(item.aweme_id) ?? str(item.id);
  const author = obj(item.author);
  const authorId = str(author.uid) ?? str(item.author_user_id);
  const created = isoOf(item.create_time);
  const stats = obj(item.statistics);
  const views = int(stats.play_count);
  if (!id || !/^\d{1,20}$/.test(id) || !authorId || !created || views === null) return null;
  const music = obj(item.music);
  const video = obj(item.video);
  const commerce = obj(item.commerce_info);
  const slideshow =
    Boolean(item.image_post_info) ||
    item.aweme_type === 150 ||
    (Array.isArray(item.images) && item.images.length > 0) ||
    /photo/i.test(String(item.content_type ?? ""));
  const caption = typeof item.desc === "string" ? item.desc : null;
  const region = str(item.region);
  return {
    video: {
      id,
      author_id: authorId,
      author_handle: str(author.unique_id),
      create_time: created,
      kind: slideshow ? "slideshow" : "video",
      metrics: {
        views,
        likes: int(stats.digg_count),
        comments: int(stats.comment_count),
        shares: int(stats.share_count),
        saves: int(stats.collect_count),
      },
      captured_at: ctx.captured_at,
      followers: int(author.follower_count),
      // music.id comes back rounded past 2^53; id_str and mid are exact.
      music_id: str(music.id_str) ?? str(music.mid),
      duration_ms: int(video.duration),
      caption_hash: captionHash(caption),
      region,
      market: marketOf(region, str(item.desc_language), ctx.keyword_market ?? null),
      is_ad: item.is_ad === true || item.is_ad === 1,
      is_pinned: item.is_top === 1 || item.is_top === true,
    },
    media_url: firstUrl(video.download_no_watermark_addr, video.play_addr, video.download_addr),
    paid_partnership:
      item.is_paid_partnership === true || Number(commerce.branded_content_type ?? 0) > 0,
    caption,
  };
}
