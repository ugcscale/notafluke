// Apple top free charts (US, MX, BR) as a fourth source of weekly seeds. The official public RSS
// gives the current top 100 with genres; the maintainers' daily store snapshots give the rank a week
// ago, so the apps that climbed the most go first. Each picked app is searched by name on TikTok
// (src/index/keywords.ts) and only posts whose caption names the app are kept.
import type { APP_CATEGORIES } from "../classify/schema.ts";
import { squash } from "./keywords.ts";

type AppCategory = (typeof APP_CATEGORIES)[number];

export interface ChartApp {
  country: string;
  rank: number;
  id: string;
  name: string;
  genreId: string | null;
}

export const CHART_COUNTRIES = ["us", "mx", "br"] as const;
export const chartUrl = (country: string) =>
  `https://rss.marketingtools.apple.com/api/v2/${country}/apps/top-free/100/apps.json`;

/** Apple genre IDs to the taxonomy's app categories; anything else is "other". */
export const GENRE_CATEGORIES: Record<string, AppCategory> = {
  "6000": "productivity",
  "6002": "utilities",
  "6003": "utilities",
  "6005": "dating_social",
  "6007": "productivity",
  "6008": "photo_video",
  "6012": "health_fitness",
  "6013": "health_fitness",
  "6015": "finance",
  "6017": "education",
  "6023": "health_fitness",
  "6024": "utilities",
  "6027": "photo_video",
};
/** Games, books, news, magazines, stickers, developer tools: not the apps this index is about. */
const SKIP_GENRES = new Set(["6014", "6018", "6009", "6021", "6025", "6026"]);

export const genreCategory = (id: string | null): AppCategory =>
  (id && GENRE_CATEGORIES[id]) || ("other" as AppCategory);

/** The name people write in captions: "CapCut: Video & Photo Editor" becomes "CapCut". */
export function cleanAppName(name: string): string {
  const head = name
    .replace(/[®™]/g, "")
    .split(/\s[-–—|]\s|:\s|,\s|\s\(/)[0]
    ?.trim() as string;
  const noBy = head.replace(/\s+by\s+.+$/i, "").trim();
  return squash(noBy).length >= 3 ? noBy : head;
}

/** Parses one Apple RSS chart into chart apps. */
export function parseChart(country: string, json: unknown): ChartApp[] {
  const results = (json as { feed?: { results?: unknown[] } })?.feed?.results ?? [];
  return results.flatMap((r, i) => {
    const a = r as { id?: unknown; name?: unknown; genres?: { genreId?: unknown }[] };
    if (!a.id || !a.name) return [];
    return [
      {
        country: country.toUpperCase(),
        rank: i + 1,
        id: String(a.id),
        name: String(a.name),
        genreId: a.genres?.[0]?.genreId ? String(a.genres[0].genreId) : null,
      },
    ];
  });
}

/**
 * The apps searched this week, `n` at most. With last week's ranks (`before`, keyed `US:<id>`), the
 * apps that climbed 10 or more places or entered the top 100 go first, biggest climb first. The rest
 * rotate by week through ranks 21 to 100 (the top 20 are mostly household apps). Countries take turns
 * so MX and BR always get in. `skip` removes apps by name (the removal list).
 */
export function pickChartApps(
  current: readonly ChartApp[],
  before: ReadonlyMap<string, number> | null,
  n: number,
  week: number,
  skip: (name: string) => boolean = () => false,
): ChartApp[] {
  const ok = current.filter(
    (a) =>
      !(a.genreId && SKIP_GENRES.has(a.genreId)) &&
      squash(cleanAppName(a.name)).length >= 3 &&
      !skip(a.name) &&
      !skip(cleanAppName(a.name)),
  );
  const byCountry = new Map<string, ChartApp[]>();
  for (const a of ok) byCountry.set(a.country, [...(byCountry.get(a.country) ?? []), a]);
  const queues = [...byCountry.entries()].map(([country, apps]) => {
    const climb = (a: ChartApp) => (before?.get(`${country}:${a.id}`) ?? 101) - a.rank;
    const risers = before
      ? apps.filter((a) => climb(a) >= 10).sort((x, y) => climb(y) - climb(x))
      : [];
    const rest = apps.filter((a) => a.rank > 20 && !risers.includes(a));
    const start = rest.length ? (week * 5) % rest.length : 0;
    return [...risers, ...rest.slice(start), ...rest.slice(0, start)];
  });
  const out: ChartApp[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < n && queues.some((q) => i < q.length); i++)
    for (const q of queues) {
      const a = q[i];
      if (!a || seen.has(`${a.country}:${squash(cleanAppName(a.name))}`)) continue;
      seen.add(`${a.country}:${squash(cleanAppName(a.name))}`);
      out.push(a);
      if (out.length >= n) break;
    }
  return out;
}
