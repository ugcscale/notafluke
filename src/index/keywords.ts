// TikTok keyword search as a third source of weekly seeds, through the maintainers' ScrapeCreators
// key. The keyword list lives on the server (INDEX_KEYWORDS_FILE), never in the repo: one line per
// keyword, `category,keyword[,region]`, where category is a hooks page category or an app category
// and region is the two letter proxy country (US by default). Spanish and Portuguese keywords with
// region MX or BR are how the index reaches those markets.
import type { HooksPageRow } from "./ugcformats.ts";

export interface Keyword {
  category: string;
  keyword: string;
  region: string;
}

/** Parses the private keyword list. A header line `category,keyword` is skipped. */
export function parseKeywords(csv: string): Keyword[] {
  const out: Keyword[] = [];
  for (const line of csv.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const [category = "", keyword = "", region = ""] = line.split(",").map((s) => s.trim());
    if (!keyword || keyword.toLowerCase() === "keyword") continue;
    out.push({
      category,
      keyword,
      region: /^[A-Za-z]{2}$/.test(region) ? region.toUpperCase() : "US",
    });
  }
  return out;
}

/**
 * The keywords searched this week: `n` of them, rotating by week number so the whole list is
 * covered every few weeks at a fixed cost. Markets other than US go first, so they always get in.
 */
export function pickKeywords(list: readonly Keyword[], week: number, n: number): Keyword[] {
  if (list.length <= n) return [...list];
  const intl = list.filter((k) => k.region !== "US");
  const us = list.filter((k) => k.region === "US");
  const take = (xs: readonly Keyword[], m: number) => {
    if (xs.length <= m) return [...xs];
    const start = (week * m) % xs.length;
    return Array.from({ length: m }, (_, i) => xs[(start + i) % xs.length] as Keyword);
  };
  const nIntl = Math.min(intl.length, Math.ceil(n / 3));
  return [...take(intl, nIntl), ...take(us, n - nIntl)];
}

const TIKTOK_VIDEO = /^https:\/\/www\.tiktok\.com\/@[A-Za-z0-9._]+\/video\/\d{15,20}$/;

/** Lowercase letters and digits only, accents removed: "CapCut: Video" and "#capcutvideo" compare equal. */
export const squash = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export interface SearchRowOptions {
  /** App name written into the row (the hooks page `company`). */
  company?: string;
  /** Keep only posts whose caption mentions this name. */
  mentions?: string;
}

/**
 * Turns one keyword search page into hooks page rows: organic posts only (no ads), a TikTok video
 * URL, posted on or after `since`, with at least `minViews` views.
 */
export function rowsFromKeywordSearch(
  items: readonly unknown[],
  k: Keyword,
  since: string,
  minViews: number,
  opts: SearchRowOptions = {},
): HooksPageRow[] {
  const from = Date.parse(since);
  const must = opts.mentions ? squash(opts.mentions) : "";
  const out: HooksPageRow[] = [];
  for (const it of items) {
    const raw = ((it as { aweme_info?: unknown })?.aweme_info ?? it) as Record<string, unknown>;
    if (!raw || raw.is_ad === true) continue;
    const author = (raw.author ?? {}) as Record<string, unknown>;
    const id = String(raw.aweme_id ?? "");
    const handle = String(author.unique_id ?? "");
    const link =
      typeof raw.url === "string" && TIKTOK_VIDEO.test(raw.url)
        ? raw.url
        : `https://www.tiktok.com/@${handle}/video/${id}`;
    if (!TIKTOK_VIDEO.test(link)) continue;
    const t = Number(raw.create_time) * 1000;
    if (!Number.isFinite(t) || t < from) continue;
    const views = Number((raw.statistics as Record<string, unknown> | undefined)?.play_count) || 0;
    if (views < minViews) continue;
    if (must && !squash(String(raw.desc ?? "")).includes(must)) continue;
    out.push({
      category: k.category,
      company: opts.company ?? "",
      date: new Date(t).toISOString().slice(0, 10),
      link,
      views,
    });
  }
  return out;
}

/** Most viewed first, one row per account, at most `max`. */
export function topPerAccount(rows: readonly HooksPageRow[], max: number): HooksPageRow[] {
  const seen = new Set<string>();
  const out: HooksPageRow[] = [];
  for (const r of [...rows].sort((a, b) => b.views - a.views)) {
    const handle = r.link.split("/")[3] ?? "";
    if (seen.has(handle)) continue;
    seen.add(handle);
    out.push(r);
    if (out.length >= max) break;
  }
  return out;
}
