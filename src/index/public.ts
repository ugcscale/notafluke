import { appKey, clusterFormats, type FormatCluster, type Labeled } from "../cluster/formats.ts";
import type { Market } from "../core/schema.ts";
import {
  type FollowersRange,
  INDEX_SCHEMA_VERSION,
  type IndexDoc,
  type LiftRange,
  type PatternRow,
  type UnitsBucket,
  type ViewsRange,
} from "./schema.ts";

export interface Exclusion {
  app: string;
  aliases?: string[];
  store_ids?: string[];
}

/** Parses `NOTAFLUKE_EXCLUSIONS_JSON`: an array of names or of `{ app, aliases, store_ids }`. */
export function parseExclusions(raw: string | undefined): Exclusion[] {
  if (!raw?.trim()) return [];
  const list = JSON.parse(raw) as unknown;
  if (!Array.isArray(list)) throw new Error("NOTAFLUKE_EXCLUSIONS_JSON must be a JSON array");
  return list.map((e) => (typeof e === "string" ? { app: e } : (e as Exclusion)));
}

/**
 * An app is excluded when its name equals an entry, or when its first words joined equal one
 * ("Alpha: Habit Tracker" and "Beta Note AI" match "alpha" and "betanote"; "Alphabet" does not).
 */
export function isExcluded(app: string, list: readonly Exclusion[]): boolean {
  const k = appKey(app);
  const words = k.split(" ").filter(Boolean);
  const prefixes = new Set(words.map((_, i) => words.slice(0, i + 1).join("")));
  return list.some((e) =>
    [e.app, ...(e.aliases ?? []), ...(e.store_ids ?? [])].some((a) => {
      const ek = appKey(a);
      return ek === k || prefixes.has(ek.replace(/ /g, ""));
    }),
  );
}

/** An app name is public only if it cannot be a handle, a link or an ID. */
export function safeAppName(name: string): string | null {
  const n = name.trim().replace(/\s+/g, " ");
  if (n.length < 2 || n.length > 60) return null;
  if (/[@#/\\]|https?:|www\.|\.com\b|tiktok/i.test(n) || /\d{6,}/.test(n)) return null;
  return n;
}

export function unitsBucket(n: number): UnitsBucket {
  if (n < 3) throw new Error("patterns under 3 units are never public");
  return n === 3 ? "3" : n === 4 ? "4" : n < 10 ? "5-9" : "10+";
}

export function viewsRange(v: number): ViewsRange {
  if (v < 10_000) return "<10k";
  if (v < 50_000) return "10k-50k";
  if (v < 100_000) return "50k-100k";
  if (v < 500_000) return "100k-500k";
  if (v < 1_000_000) return "500k-1M";
  return "1M+";
}

export function liftRange(m: number | null): LiftRange {
  const x = m ?? 0;
  if (x < 2) return "<2x";
  if (x < 5) return "2-5x";
  if (x < 10) return "5-10x";
  if (x < 30) return "10-30x";
  if (x < 100) return "30-100x";
  return "100x+";
}

export function followersRange(f: number | null): FollowersRange {
  if (f === null) return "unknown";
  if (f < 1000) return "<1k";
  if (f < 10_000) return "1k-10k";
  if (f < 100_000) return "10k-100k";
  if (f < 1_000_000) return "100k-1M";
  return "1M+";
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/** ISO week, e.g. 2026-W47, from an ISO date string. */
export function isoWeek(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((d.getTime() - firstThursday.getTime()) / 86_400_000 -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    );
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export interface PublicContext {
  week: string;
  provenance: "local_scan" | "index";
  exclusions?: readonly Exclusion[];
}

function row(
  c: FormatCluster,
  market: Market,
  videos: Labeled[],
  ctx: PublicContext,
): PatternRow | null {
  if (c.status === "candidate" || c.hits < 3) return null;
  const hitIds = new Set(c.unit_list.filter((u) => u.hit).flatMap((u) => u.videos));
  const hits = videos.filter((v) => hitIds.has(v.id) && v.status === "outlier");
  const appNames = [
    ...new Set(
      c.unit_list
        .filter((u) => u.hit)
        .map((u) => safeAppName(u.app_name))
        .filter((n): n is string => n !== null),
    ),
  ].sort((a, b) => (a < b ? -1 : 1));
  return {
    pattern_key: `${c.format_id}.${market}`,
    format_id: c.format_id,
    format: c.format,
    hook_type: c.hook_type,
    market: market as PatternRow["market"],
    week: ctx.week,
    status: c.status,
    units_bucket: unitsBucket(c.hits),
    tried_bucket: unitsBucket(c.units),
    apps: c.hit_apps,
    app_names: appNames.slice(0, 20),
    app_categories: c.categories.filter((x) => /^[a-z_]+$/.test(x)).slice(0, 12),
    views_range: viewsRange(median(hits.map((v) => v.views))),
    lift_range: liftRange(median(hits.map((v) => v.multiple ?? 0))),
    followers_range: followersRange(
      hits.some((v) => v.followers === null)
        ? null
        : median(hits.map((v) => v.followers as number)),
    ),
    hook_template: null,
    paid_disclosure: c.paid_disclosures > 0,
    provenance: ctx.provenance,
    verification: "unverified",
    sources: { scans: 1 },
    discovered_by: null,
  };
}

/**
 * The only way local results become public: removed and excluded apps are dropped first, each
 * market is clustered on its own, and only patterns on 3+ independent units remain, in ranges.
 * Clusters whose format or hook type is "other" (nothing in the taxonomy fit) are left out.
 */
export function publicView(videos: readonly Labeled[], ctx: PublicContext): PatternRow[] {
  const kept = videos.filter((v) => !isExcluded(v.app, ctx.exclusions ?? []));
  const rows: PatternRow[] = [];
  for (const market of ["US", "MX", "BR"] as const) {
    const vs = kept.filter((v) => v.market === market);
    for (const c of clusterFormats(vs)) {
      // "other" means the classifier found no format or no hook: never a public pattern
      if (c.format === "other" || c.hook_type === "other") continue;
      const r = row(c, market, vs, ctx);
      if (r) rows.push(r);
    }
  }
  return rows;
}

export function indexDoc(
  kind: IndexDoc["kind"],
  rows: PatternRow[],
  meta: Pick<
    IndexDoc,
    | "week"
    | "generated_at"
    | "scorer_version"
    | "model"
    | "prompt_version"
    | "taxonomy_version"
    | "n_videos"
  >,
): IndexDoc {
  return { schema_version: INDEX_SCHEMA_VERSION, kind, ...meta, license: "CC-BY-4.0", rows };
}

const GUARDS: [string, RegExp][] = [
  ["tiktok url", /tiktok\.com/i],
  ["handle", /(^|[^\w.])@[A-Za-z0-9_.]{2,}/],
  ["long digit run (possible ID)", /\d{15,}/],
  ["email", /[\w.+-]+@[\w-]+\.[\w.]+/],
  ["url", /https?:\/\//i],
];

/** Returns the reasons a public document must not ship; empty when it is clean. */
export function checkPublic(doc: unknown): string[] {
  const text = JSON.stringify(doc);
  const out = GUARDS.filter(([, re]) => re.test(text)).map(([name]) => name);
  const rows = (doc as { rows?: { units_bucket?: string }[] })?.rows ?? [];
  if (rows.some((r) => !["3", "4", "5-9", "10+"].includes(String(r.units_bucket))))
    out.push("cell under 3 units");
  return out;
}
