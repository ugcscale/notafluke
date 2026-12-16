import type { Page } from "./scrapecreators.ts";

type Raw = Record<string, unknown>;

export interface DemoDataset {
  schema_version: string;
  note: string;
  captured_at: string;
  market: "US" | "MX" | "BR";
  keywords: string[];
  search: Record<string, string[]>;
  profiles: Record<string, Raw[]>;
  apps: string[];
  labels: Record<string, { format: string; hook_type: string; app: string }>;
}

export interface Provider {
  searchTop(q: {
    query: string;
    region?: string;
    publish_time?: string;
    cursor?: string;
  }): Promise<Page<Raw>>;
  profileVideos(q: { handle: string; user_id?: string; max_cursor?: string }): Promise<Page<Raw>>;
}

const PROFILE_PAGE = 10;

/** Serves a dataset in the ScrapeCreators shapes, with no network and no cost. */
export function fixturesProvider(d: DemoDataset): Provider {
  const byId = new Map<string, Raw>();
  for (const vids of Object.values(d.profiles)) for (const v of vids) byId.set(v.id as string, v);
  return {
    async searchTop({ query }) {
      const items = (d.search[query] ?? [])
        .map((id) => byId.get(id))
        .filter((x): x is Raw => Boolean(x));
      return { items, cursor: null, creditsCharged: 0, raw: { items } };
    },
    async profileVideos({ handle, max_cursor }) {
      const all = d.profiles[handle] ?? [];
      const start = max_cursor ? Number(max_cursor) : 0;
      const items = all.slice(start, start + PROFILE_PAGE);
      const next = start + PROFILE_PAGE < all.length ? String(start + PROFILE_PAGE) : null;
      return { items, cursor: next, creditsCharged: 0, raw: { aweme_list: items } };
    },
  };
}
