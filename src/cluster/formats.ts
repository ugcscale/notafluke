import type { Market, ScoreStatus } from "../core/schema.ts";

/** One classified app-promo video, ready to cluster. Local data: may hold handles and hooks. */
export interface Labeled {
  id: string;
  author_id: string;
  author_handle: string | null;
  /** App name as classified; normalized with `appKey` for comparisons. */
  app: string;
  app_category: string;
  market: Market;
  format: string;
  hook_type: string;
  hook_text: string | null;
  music_id: string | null;
  duration_ms: number | null;
  create_time: string;
  status: ScoreStatus;
  multiple: number | null;
  views: number;
  followers: number | null;
  paid_disclosure: boolean;
}

export type MergeReason =
  "same_audio" | "same_hook" | "same_audio_and_hook" | "repost" | "same_author";

export interface Merge {
  a: string;
  b: string;
  reason: MergeReason;
}

export interface Unit {
  /** Smallest author_id in the unit: stable across runs. */
  id: string;
  accounts: string[];
  apps: string[];
  /** The app this unit counts for (normalized key): one unit, one app. */
  app: string;
  /** That app's name as first written. */
  app_name: string;
  hit: boolean;
  videos: string[];
}

export type FormatStatus = "validated" | "single_app" | "candidate";

export interface FormatCluster {
  format_id: string;
  format: string;
  hook_type: string;
  status: FormatStatus;
  /** Independent units with an outlier video in this format. */
  hits: number;
  /** Independent units that posted this format, hit or not: the denominator. */
  units: number;
  apps: number;
  hit_apps: number;
  /** (hits + 1) / (units + 10): Beta(1, 9) prior, validation needs 0.25. */
  hit_rate: number;
  markets: Market[];
  categories: string[];
  paid_disclosures: number;
  /** Hook text of the most central hit video (local only). */
  medoid_hook: string | null;
  medoid_video: string | null;
  unit_list: Unit[];
  merges: Merge[];
}

export const VALIDATION = { minUnits: 3, minApps: 2, minHitRate: 0.25, priorHits: 1, priorN: 10 };
export const NEAR_WINDOW_MS = 72 * 3600 * 1000;
/** Statuses that count as an attempt at the format; too_early and anomaly are left out. */
const TRIED = new Set<ScoreStatus>(["outlier", "candidate", "normal", "below_floor"]);

export const formatId = (format: string, hookType: string) => `${format}.${hookType}`;

export function appKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\b(app|ai)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

export function hookSimilarity(a: string, b: string): number {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

/** Same words in the same order, or 80% token overlap with at least 3 words each. */
export function nearIdenticalHook(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  if (ta.join(" ") === tb.join(" ")) return true;
  return ta.length >= 3 && tb.length >= 3 && hookSimilarity(a, b) >= 0.8;
}

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    let p = this.parent.get(x) ?? x;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }
  union(a: string, b: string): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    // smaller id is the root: stable
    if (ra < rb) this.parent.set(rb, ra);
    else this.parent.set(ra, rb);
    return true;
  }
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const within72h = (a: Labeled, b: Labeled) =>
  Math.abs(Date.parse(a.create_time) - Date.parse(b.create_time)) <= NEAR_WINDOW_MS;

/** Why two videos of different accounts count as one network, or null. */
export function mergeReason(a: Labeled, b: Labeled): MergeReason | null {
  if (a.author_id === b.author_id) return null;
  if (
    a.music_id &&
    a.music_id === b.music_id &&
    a.duration_ms !== null &&
    a.duration_ms === b.duration_ms
  )
    return "repost";
  if (!within72h(a, b)) return null;
  const audio = a.music_id !== null && a.music_id === b.music_id;
  const hook = nearIdenticalHook(a.hook_text, b.hook_text);
  if (appKey(a.app) === appKey(b.app)) {
    if (audio && hook) return "same_audio_and_hook";
    if (audio) return "same_audio";
    if (hook) return "same_hook";
    return null;
  }
  return audio && hook ? "same_audio_and_hook" : null;
}

function medoid(videos: Labeled[]): Labeled | null {
  const withHook = videos.filter((v) => v.hook_text);
  if (withHook.length === 0) return null;
  let best: Labeled | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const v of withHook) {
    let cost = 0;
    for (const w of withHook)
      if (w !== v) cost += 1 - hookSimilarity(v.hook_text as string, w.hook_text as string);
    if (cost < bestCost || (cost === bestCost && best && v.id < best.id)) {
      best = v;
      bestCost = cost;
    }
  }
  return best;
}

export function formatStatus(hits: number, hitApps: number, units: number): FormatStatus | null {
  if (hits === 0) return null;
  const rate = (hits + VALIDATION.priorHits) / (units + VALIDATION.priorN);
  if (hits >= VALIDATION.minUnits && hitApps >= VALIDATION.minApps && rate >= VALIDATION.minHitRate)
    return "validated";
  if (hits >= VALIDATION.minUnits && hitApps === 1) return "single_app";
  return "candidate";
}

function clusterBucket(format: string, hookType: string, all: Labeled[]): FormatCluster | null {
  const videos = [...all].sort((a, b) => cmp(a.id, b.id));
  const uf = new UnionFind();
  const merges: Merge[] = [];
  for (const v of videos) uf.find(v.author_id);
  // an author promoting several apps is one unit; record it for explain
  const appsByAuthor = new Map<string, Set<string>>();
  for (const v of videos) {
    const s = appsByAuthor.get(v.author_id) ?? new Set();
    s.add(appKey(v.app));
    appsByAuthor.set(v.author_id, s);
  }
  for (const [author, apps] of [...appsByAuthor].sort((x, y) => cmp(x[0], y[0])))
    if (apps.size > 1) merges.push({ a: author, b: author, reason: "same_author" });
  for (let i = 0; i < videos.length; i++)
    for (let j = i + 1; j < videos.length; j++) {
      const a = videos[i] as Labeled;
      const b = videos[j] as Labeled;
      const reason = mergeReason(a, b);
      if (reason && uf.union(a.author_id, b.author_id)) {
        const [x, y] = [a.author_id, b.author_id].sort(cmp) as [string, string];
        merges.push({ a: x, b: y, reason });
      }
    }

  const byUnit = new Map<string, Labeled[]>();
  for (const v of videos) {
    const r = uf.find(v.author_id);
    const g = byUnit.get(r) ?? [];
    g.push(v);
    byUnit.set(r, g);
  }
  const unitList: Unit[] = [...byUnit.entries()]
    .map(([id, vs]) => {
      const hitVideos = vs.filter((v) => v.status === "outlier");
      const apps = [...new Set(vs.map((v) => appKey(v.app)))].sort(cmp);
      const counted = hitVideos.length
        ? [...new Set(hitVideos.map((v) => appKey(v.app)))].sort(cmp)
        : apps;
      const app = counted[0] as string;
      return {
        id,
        app_name: (vs.find((v) => appKey(v.app) === app)?.app ?? app).trim(),
        accounts: [...new Set(vs.map((v) => v.author_id))].sort(cmp),
        apps,
        app,
        hit: hitVideos.length > 0,
        videos: vs.map((v) => v.id),
      };
    })
    .sort((a, b) => cmp(a.id, b.id));

  const hits = unitList.filter((u) => u.hit).length;
  const hitApps = new Set(unitList.filter((u) => u.hit).map((u) => u.app)).size;
  const status = formatStatus(hits, hitApps, unitList.length);
  if (!status) return null;
  const m = medoid(videos.filter((v) => v.status === "outlier"));
  return {
    format_id: formatId(format, hookType),
    format,
    hook_type: hookType,
    status,
    hits,
    units: unitList.length,
    apps: new Set(unitList.map((u) => u.app)).size,
    hit_apps: hitApps,
    hit_rate: (hits + VALIDATION.priorHits) / (unitList.length + VALIDATION.priorN),
    markets: [...new Set(videos.map((v) => v.market))].sort(cmp),
    categories: [...new Set(videos.map((v) => v.app_category))].sort(cmp),
    paid_disclosures: videos.filter((v) => v.paid_disclosure).length,
    medoid_hook: m?.hook_text ?? null,
    medoid_video: m?.id ?? null,
    unit_list: unitList,
    merges,
  };
}

const STATUS_ORDER: Record<FormatStatus, number> = { validated: 0, single_app: 1, candidate: 2 };

/**
 * Groups app-promo videos by (format, hook_type), merges accounts of one network into a unit and
 * decides each format's status. Pure and deterministic: the same input gives the same output.
 */
export function clusterFormats(videos: readonly Labeled[]): FormatCluster[] {
  const buckets = new Map<string, Labeled[]>();
  for (const v of videos) {
    // `other` is the taxonomy's leftover class, not a format anyone can film
    if (!TRIED.has(v.status) || v.format === "other") continue;
    const k = formatId(v.format, v.hook_type);
    const g = buckets.get(k) ?? [];
    g.push(v);
    buckets.set(k, g);
  }
  const out: FormatCluster[] = [];
  for (const k of [...buckets.keys()].sort(cmp)) {
    const vs = buckets.get(k) as Labeled[];
    const c = clusterBucket(vs[0]?.format as string, vs[0]?.hook_type as string, vs);
    if (c) out.push(c);
  }
  return out.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      b.hits - a.hits ||
      cmp(a.format_id, b.format_id),
  );
}

/** "4 of 9 units", or "x3, single app". */
export function evidenceLine(c: FormatCluster): string {
  const base = `${c.hits} of ${c.units} units`;
  if (c.status === "single_app") return `x${c.hits}, single app (${base})`;
  return `${base}, ${c.hit_apps} app${c.hit_apps === 1 ? "" : "s"}`;
}
