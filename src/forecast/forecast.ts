// Loop B, sealed calls (docs/spec/learning.md): forecast-0.1.0, forecaster v0, canonical JSON,
// the seal, resolution and Brier scoring. Nothing here touches the network or publishes anything.
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { mulberry32 } from "../core/random.ts";
import { isoWeek } from "../index/public.ts";
import type { IndexDoc, PatternRow } from "../index/schema.ts";

export const FORECAST_SCHEMA_VERSION = "forecast-0.1.0";
export const FORECASTER_VERSION = "v0";
const BUCKETS = ["3", "4", "5-9", "10+"] as const;
const P0: Record<(typeof BUCKETS)[number], number> = {
  "3": 0.35,
  "4": 0.45,
  "5-9": 0.6,
  "10+": 0.7,
};
const VIEWS = ["<10k", "10k-50k", "50k-100k", "100k-500k", "500k-1M", "1M+"];

export const ForecastItem = z.strictObject({
  pattern_key: z.string(),
  units_bucket: z.enum(BUCKETS),
  p: z.number().min(0.05).max(0.95),
  p_base: z.number().min(0).max(1),
});
export const Forecast = z.strictObject({
  schema_version: z.literal(FORECAST_SCHEMA_VERSION),
  issued_week: z.string().regex(/^\d{4}-W\d{2}$/),
  issued_at: z.string(),
  scorer_version: z.string(),
  forecaster_version: z.string(),
  window: z.tuple([z.string(), z.string()]),
  reveal_week: z.string(),
  items: z.array(ForecastItem),
  nonce: z.string().regex(/^[0-9a-f]{64}$/),
});
export type Forecast = z.infer<typeof Forecast>;
export type ForecastItem = z.infer<typeof ForecastItem>;

/** A resolved item from an earlier reveal: the forecaster learns only from these. */
export interface Resolved {
  units_bucket: (typeof BUCKETS)[number];
  outcome: 0 | 1;
}

/** Sorted keys, no whitespace: the bytes that get hashed. */
export function canonicalJson(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonicalJson).join(",")}]`;
  if (x && typeof x === "object")
    return `{${Object.keys(x as object)
      .sort()
      .filter((k) => (x as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((x as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(x);
}
export const sealHash = (x: unknown) => createHash("sha256").update(canonicalJson(x)).digest("hex");

/** ISO week arithmetic on "YYYY-Www". */
export function addWeeks(week: string, n: number): string {
  const [y, w] = week.split("-W").map(Number) as [number, number];
  const jan4 = Date.UTC(y, 0, 4);
  const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * 86400000;
  return isoWeek(new Date(monday + ((w - 1 + n) * 7 + 3) * 86400000).toISOString());
}

const round05 = (p: number) => Math.round(Math.min(0.95, Math.max(0.05, p)) * 20) / 20;

/**
 * Forecaster v0: p = (k_b + 10 * p0_b) / (n_b + 10) per units bucket, +0.10 with new units in the
 * last 2 weeks, -0.10 if the units bucket rose while the views bucket fell; clamp and round to 0.05.
 * p_base is the YES share of earlier resolved items (0.5 until 20 exist).
 */
export function forecasterV0(
  row: PatternRow,
  resolved: Resolved[],
  previous: PatternRow[][],
): ForecastItem {
  const b = row.units_bucket;
  const inB = resolved.filter((r) => r.units_bucket === b);
  const k = inB.filter((r) => r.outcome === 1).length;
  let p = (k + 10 * P0[b]) / (inB.length + 10);
  const idx = (r: PatternRow) => BUCKETS.indexOf(r.units_bucket);
  const recent = previous.slice(-2);
  const prev = recent.at(-1)?.find((r) => r.pattern_key === row.pattern_key);
  // new units in the last 2 weeks: the pattern was missing or in a lower bucket in one of them
  if (
    recent.length &&
    recent.some((rows) => {
      const r = rows.find((x) => x.pattern_key === row.pattern_key);
      return !r || idx(row) > idx(r);
    })
  )
    p += 0.1;
  if (
    prev &&
    idx(row) > idx(prev) &&
    VIEWS.indexOf(row.views_range) < VIEWS.indexOf(prev.views_range)
  )
    p -= 0.1;
  const yes = resolved.filter((r) => r.outcome === 1).length;
  const p_base = resolved.length >= 20 ? Math.round((yes / resolved.length) * 100) / 100 : 0.5;
  return { pattern_key: row.pattern_key, units_bucket: b, p: round05(p), p_base };
}

/** One forecast per weekly dump, one item per validated row, never picked by hand. */
export function issueForecast(
  dump: IndexDoc,
  resolved: Resolved[] = [],
  previous: PatternRow[][] = [],
  nonce = randomBytes(32).toString("hex"),
  issuedAt = new Date().toISOString(),
): Forecast {
  const items = dump.rows
    .filter((r) => r.status === "validated")
    .sort((a, b) => (a.pattern_key < b.pattern_key ? -1 : 1))
    .map((r) => forecasterV0(r, resolved, previous));
  return {
    schema_version: FORECAST_SCHEMA_VERSION,
    issued_week: dump.week,
    issued_at: issuedAt,
    scorer_version: dump.scorer_version,
    forecaster_version: FORECASTER_VERSION,
    window: [addWeeks(dump.week, 1), addWeeks(dump.week, 4)],
    reveal_week: addWeeks(dump.week, 5),
    items,
    nonce,
  };
}

export interface LedgerEntry {
  issued_week: string;
  forecast_sha256: string;
  items: number;
  sealed_at: string;
}

/**
 * YES when the pattern shows up validated in a later dump of the window. Until index-0.2.0 adds
 * new_units per row, a later appearance with a higher units bucket stands in for new_units >= 1.
 */
export function resolve(f: Forecast, later: IndexDoc[]): { item: ForecastItem; outcome: 0 | 1 }[] {
  const inWindow = later.filter((d) => d.week >= f.window[0] && d.week <= f.window[1]);
  return f.items.map((item) => {
    const hit = inWindow.some((d) =>
      d.rows.some(
        (r) =>
          r.pattern_key === item.pattern_key &&
          r.status === "validated" &&
          ((r as PatternRow & { new_units?: string }).new_units
            ? (r as PatternRow & { new_units?: string }).new_units !== "0"
            : BUCKETS.indexOf(r.units_bucket) > BUCKETS.indexOf(item.units_bucket)),
      ),
    );
    return { item, outcome: hit ? 1 : 0 };
  });
}

/** Brier for p and p_base, skill and a 90% bootstrap interval with a fixed seed. */
export function brier(res: { item: ForecastItem; outcome: 0 | 1 }[], seed = 2027) {
  const n = res.length;
  if (!n) return { n, brier: null, brier_base: null, skill: null, ci90: null };
  const bs = (xs: typeof res, k: "p" | "p_base") =>
    xs.reduce((a, r) => a + (r.item[k] - r.outcome) ** 2, 0) / xs.length;
  const b = bs(res, "p");
  const bb = bs(res, "p_base");
  const rand = mulberry32(seed);
  const boots: number[] = [];
  for (let i = 0; i < 1000; i++) {
    const s = Array.from({ length: n }, () => res[Math.floor(rand() * n)] as (typeof res)[number]);
    const sb = bs(s, "p_base");
    boots.push(sb ? 1 - bs(s, "p") / sb : 0);
  }
  boots.sort((x, y) => x - y);
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  return {
    n,
    brier: r4(b),
    brier_base: r4(bb),
    skill: bb ? r4(1 - b / bb) : null,
    ci90: [r4(boots[49] as number), r4(boots[949] as number)] as [number, number],
  };
}
