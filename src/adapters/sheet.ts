import type { ScoreInputRaw } from "../core/schema.ts";
import { parseCsv } from "./csv.ts";

/** Pulls the video ID, kind and handle out of a TikTok link. Handles stay local. */
export function parseTikTokLink(
  link: string,
): { id: string; kind: "video" | "slideshow"; handle: string | null } | null {
  const m = /tiktok\.com\/@([^/?#]+)\/(video|photo)\/(\d{1,20})/.exec(link);
  if (!m) return null;
  return {
    id: m[3] as string,
    kind: m[2] === "photo" ? "slideshow" : "video",
    handle: m[1] ?? null,
  };
}

function toIso(s: string): string | null {
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z");
}

const pick = (r: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) {
    const hit = Object.keys(r).find((h) => h.toLowerCase() === k);
    if (hit && r[hit] !== "") return r[hit] as string;
  }
  return "";
};

export interface MapResult {
  inputs: ScoreInputRaw[];
  skipped: number;
  duplicates: number;
}

/**
 * Maps rows of the maintainers' sheet exports (Base Tiktok: link_video, fecha, views; Hooks:
 * Link_video, Date, Views) or the hooks page feed (link, date, views) to ScoreInput. There is no
 * account history or follower count in these sources, so every row scores against the size prior
 * only and can be at most a candidate.
 */
export function mapRows(rows: Record<string, string>[], observedAt: string): MapResult {
  const inputs: ScoreInputRaw[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  let duplicates = 0;
  for (const r of rows) {
    const link = parseTikTokLink(pick(r, "link_video", "link"));
    const created = toIso(pick(r, "fecha", "date"));
    const views = Number(pick(r, "views").replace(/[,\s]/g, ""));
    if (link && seen.has(link.id)) {
      duplicates++;
      continue;
    }
    if (!link || !created || !Number.isFinite(views) || views < 0) {
      skipped++;
      continue;
    }
    seen.add(link.id);
    inputs.push({
      id: link.id,
      author_id: link.handle ?? link.id,
      create_time: created,
      observed_at: observedAt,
      kind: link.kind,
      views: Math.round(views),
    });
  }
  return { inputs, skipped, duplicates };
}

export function mapSheetCsv(text: string, observedAt: string): MapResult {
  return mapRows(parseCsv(text), observedAt);
}

export function mapHooksPage(json: unknown, observedAt: string): MapResult {
  const hooks = (json as { hooks?: unknown[] } | null)?.hooks;
  if (!Array.isArray(hooks)) throw new Error("expected the hooks page JSON: { hooks: [...] }");
  return mapRows(
    hooks.map((h) =>
      Object.fromEntries(
        Object.entries(h as Record<string, unknown>).map(([k, v]) => [
          k,
          v == null ? "" : String(v),
        ]),
      ),
    ),
    observedAt,
  );
}
