import type { Budget } from "./budget.ts";
import type { GetJson } from "./http.ts";

export const SC_BASE = "https://api.scrapecreators.com";

export type DatePosted =
  "yesterday" | "this-week" | "this-month" | "last-3-months" | "last-6-months" | "all-time";
export type SearchSort = "relevance" | "most-liked" | "date-posted";

export interface CallLog {
  endpoint: string;
  credits: number;
  items: number;
  ms: number;
}

export interface ScrapeCreatorsOptions {
  apiKey: string;
  http: GetJson;
  budget?: Budget;
  /** USD per credit, used for the estimate and the budget. */
  usdPerCredit?: number;
  onCall?: (c: CallLog) => void;
  now?: () => number;
}

export interface Page<T> {
  items: T[];
  cursor: string | null;
  creditsCharged: number | null;
  raw: unknown;
}

type Raw = Record<string, unknown>;

/** Credits per request, from the ScrapeCreators docs (empty pages are charged too). */
export const CREDITS_PER_CALL = 1;
export const DEFAULT_USD_PER_CREDIT = 0.002;

/**
 * ScrapeCreators client with the user's key (`x-api-key`): keyword search, top search, profile
 * videos and credit balance. Every paid call is reserved in the Budget first.
 */
export function createScrapeCreators(opts: ScrapeCreatorsOptions) {
  const usd = opts.usdPerCredit ?? DEFAULT_USD_PER_CREDIT;
  const now = opts.now ?? Date.now;

  async function call(
    path: string,
    params: Record<string, string | undefined>,
    paid: boolean,
  ): Promise<Raw> {
    const url = new URL(path, SC_BASE);
    for (const [k, v] of Object.entries(params))
      if (v !== undefined && v !== "") url.searchParams.set(k, v);
    const r = paid && opts.budget ? opts.budget.reserve(CREDITS_PER_CALL * usd) : null;
    const t = now();
    let body: Raw;
    try {
      body = ((await opts.http(url.toString(), { headers: { "x-api-key": opts.apiKey } })) ??
        {}) as Raw;
    } catch (e) {
      // A failed request may still be charged: count it.
      r?.settle(CREDITS_PER_CALL * usd);
      throw e;
    }
    const charged =
      typeof body.credits_charged === "number" ? body.credits_charged : paid ? CREDITS_PER_CALL : 0;
    r?.settle(charged * usd);
    const items = listOf(body);
    opts.onCall?.({ endpoint: path, credits: charged, items: items.length, ms: now() - t });
    return body;
  }

  const page = (body: Raw, cursorKey: string): Page<Raw> => {
    const c = body[cursorKey];
    const more = body.has_more;
    return {
      items: listOf(body),
      cursor: c === null || c === undefined || more === false || more === 0 ? null : String(c),
      creditsCharged: typeof body.credits_charged === "number" ? body.credits_charged : null,
      raw: body,
    };
  };

  return {
    async searchKeyword(q: {
      query: string;
      date_posted?: DatePosted;
      sort_by?: SearchSort;
      region?: string;
      cursor?: string;
    }) {
      return page(await call("/v1/tiktok/search/keyword", { ...q, trim: "false" }, true), "cursor");
    },
    async searchTop(q: {
      query: string;
      publish_time?: DatePosted;
      sort_by?: SearchSort;
      region?: string;
      cursor?: string;
    }) {
      return page(await call("/v1/tiktok/search/top", { ...q, trim: "false" }, true), "cursor");
    },
    async profileVideos(q: {
      handle: string;
      user_id?: string;
      sort_by?: "latest" | "popular";
      max_cursor?: string;
    }) {
      return page(
        await call(
          "/v3/tiktok/profile/videos",
          { ...q, include_pinned: "true", trim: "false" },
          true,
        ),
        "max_cursor",
      );
    },
    /** One public video by URL (1 credit); null when the response has no item. */
    async videoInfo(q: { url: string }): Promise<Raw | null> {
      const body = await call("/v2/tiktok/video", { url: q.url, trim: "false" }, true);
      const item = body.aweme_detail;
      return item && typeof item === "object" ? (item as Raw) : null;
    },
    async creditBalance(): Promise<number | null> {
      const body = await call("/v1/account/credit-balance", {}, false);
      return typeof body.creditCount === "number" ? body.creditCount : null;
    },
  };
}

export type ScrapeCreators = ReturnType<typeof createScrapeCreators>;

/** The video array of any of the three list responses. Keyword search wraps each item in `aweme_info`. */
export function listOf(body: Raw): Raw[] {
  const list = (body.search_item_list ?? body.items ?? body.aweme_list ?? []) as unknown;
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => ((x as Raw)?.aweme_info as Raw) ?? (x as Raw))
    .filter((x) => x && typeof x === "object");
}
