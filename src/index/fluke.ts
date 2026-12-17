// Fluke rate (docs/spec/learning.md): the share of outlier videos (z >= 3) whose format did not
// reach 3 independent units within the next 28 days. The headline number of every index edition.
// "Reach" counts the format's hit units up to 28 days after the outlier, including units that hit
// in the 28 days before it, so the first and the last video of a repeating format both count as
// not a fluke.
import { clusterFormats, type Labeled } from "../cluster/formats.ts";

export const FLUKE_WINDOW_DAYS = 28;
export const FLUKE_MIN_UNITS = 3;
/** No cut of the data is shown with fewer outliers than this. */
export const MIN_CUT_N = 10;

export interface FlukeResult {
  /** Outliers whose 28-day window closed before the data ends. */
  n: number;
  flukes: number;
  rate: number | null;
  /** Outliers left out because their window had not closed yet. */
  censored: number;
  period: [string, string] | null;
}

const DAY = 86_400_000;
const fid = (v: Labeled) => `${v.format}.${v.hook_type}`;

/**
 * `asOf` is when the data ends (the newest capture); windows open after it are censored.
 * `only` picks which outliers are counted; whether their format repeated is always judged on
 * every video, so a cut by market or category does not turn a format that repeated elsewhere
 * into a fluke.
 */
export function flukeRate(
  videos: readonly Labeled[],
  asOf: string,
  only: (v: Labeled) => boolean = () => true,
): FlukeResult {
  const end = Date.parse(asOf);
  const outliers = videos.filter((v) => v.status === "outlier" && v.format !== "other" && only(v));
  let n = 0;
  let flukes = 0;
  let censored = 0;
  const times: string[] = [];
  for (const o of outliers) {
    const t0 = Date.parse(o.create_time);
    if (t0 + FLUKE_WINDOW_DAYS * DAY > end) {
      censored++;
      continue;
    }
    const window = videos.filter((v) => {
      const t = Date.parse(v.create_time);
      return (
        fid(v) === fid(o) && t >= t0 - FLUKE_WINDOW_DAYS * DAY && t <= t0 + FLUKE_WINDOW_DAYS * DAY
      );
    });
    const c = clusterFormats(window).find((x) => x.format_id === fid(o));
    n++;
    times.push(o.create_time);
    if (!c || c.hits < FLUKE_MIN_UNITS) flukes++;
  }
  times.sort();
  return {
    n,
    flukes,
    rate: n ? Math.round((flukes / n) * 1000) / 1000 : null,
    censored,
    period: times.length ? [times[0] as string, times.at(-1) as string] : null,
  };
}

/** Fluke rate per group, keeping only groups with at least MIN_CUT_N outliers. */
export function flukeBy(
  videos: readonly Labeled[],
  asOf: string,
  key: (v: Labeled) => string,
): Record<string, FlukeResult> {
  const out: Record<string, FlukeResult> = {};
  for (const k of [...new Set(videos.map(key))].sort()) {
    const r = flukeRate(videos, asOf, (v) => key(v) === k);
    if (r.n >= MIN_CUT_N) out[k] = r;
  }
  return out;
}
