import type { HistoryItem, ScoreInput, ScoreResult } from "../core/schema.ts";
import type { Cohort } from "./cohort.ts";
import { scorerVersion } from "./cohort.ts";
import { clamp, mad, median, round4 } from "./stats.ts";

const HOUR = 3_600_000;

export interface ScoreDetail extends ScoreResult {
  x: number;
  prior: number;
  w: number;
  ws: number;
  sH: number;
  age_hours: number;
  history_used: string[];
}

/**
 * Up to `max_videos` videos by the same author published before the candidate, within `max_days`,
 * at least `min_age_hours` old when observed, without pinned or ads, and of the same kind when there
 * are 3 or more of that kind. Most recent first.
 */
export function selectHistory(input: ScoreInput, cohort: Cohort): HistoryItem[] {
  const t0 = Date.parse(input.create_time);
  const obs = Date.parse(input.observed_at);
  const eligible = input.history.filter((h) => {
    const t = Date.parse(h.create_time);
    return (
      h.id !== input.id &&
      t < t0 &&
      t0 - t <= cohort.history.max_days * 24 * HOUR &&
      obs - t >= cohort.history.min_age_hours * HOUR &&
      !h.is_pinned &&
      !h.is_ad
    );
  });
  const sameKind = eligible.filter((h) => h.kind === input.kind);
  const pool = sameKind.length >= 3 ? sameKind : eligible;
  return [...pool]
    .sort((a, b) => Date.parse(b.create_time) - Date.parse(a.create_time) || (a.id < b.id ? -1 : 1))
    .slice(0, cohort.history.max_videos);
}

function quality(input: ScoreInput, cohort: Cohort): number | null {
  const V = input.views;
  const parts: [number, number][] = [];
  const signals = [
    ["share", input.shares],
    ["save", input.saves],
    ["comment", input.comments],
  ] as const;
  for (const [r, count] of signals) {
    if (count === null) continue;
    const [alpha, beta] = cohort.beta[r];
    const rate = (count + alpha) / (V + alpha + beta);
    const mean = alpha / (alpha + beta);
    parts.push([cohort.quality_weights[r], clamp(Math.log2(rate / mean), -2, 2)]);
  }
  if (parts.length === 0) return null;
  const wsum = parts.reduce((s, [w]) => s + w, 0);
  return round4(parts.reduce((s, [w, q]) => s + w * q, 0) / wsum);
}

/** HookScore 0.3, exactly as in docs/spec/hookscore.md. Pure: age comes from the input dates. */
export function scoreDetail(input: ScoreInput, cohort: Cohort): ScoreDetail {
  const V = input.views;
  const hist = selectHistory(input, cohort);
  const x = Math.log10(V + 1);
  const H = hist.map((h) => Math.log10(h.views + 1)).sort((a, b) => a - b);
  const n = H.length;
  const F0 = input.followers ?? 0;

  const prior = cohort.a + cohort.b * Math.log10(F0 + 1000);
  const w = n / (n + cohort.k0);
  const base = n > 0 ? w * median(H) + (1 - w) * prior : prior;

  const m1 = Math.max(n - 1, 0);
  const ws = m1 / (m1 + cohort.ks);
  const sH = n >= 2 ? Math.max(1.4826 * mad(H), cohort.s_floor) : cohort.s_prior;
  const scale = clamp(
    Math.sqrt(ws * sH ** 2 + (1 - ws) * cohort.s_prior ** 2),
    cohort.s_floor,
    cohort.s_ceil,
  );

  const z = round4(clamp((x - base) / scale, -4, 10));
  const multiple = (V + 1) / 10 ** base;

  const age = (Date.parse(input.observed_at) - Date.parse(input.create_time)) / HOUR;
  const counts = [input.likes, input.comments, input.shares, input.saves];
  let status: ScoreResult["status"];
  if (counts.some((c) => c !== null && c > V)) status = "anomaly";
  else if (age < 24) status = "too_early";
  else if (V < cohort.min_views[input.market]) status = "below_floor";
  else if (z >= cohort.T) status = n >= 3 ? "outlier" : "candidate";
  else status = "normal";

  return {
    schema_version: "score-result-0.1.0",
    id: input.id,
    scorer_version: scorerVersion(cohort),
    status,
    provisional: age < 72,
    z,
    multiple: round4(multiple),
    base: round4(base),
    scale: round4(scale),
    n,
    quality: quality(input, cohort),
    x: round4(x),
    prior: round4(prior),
    w: round4(w),
    ws: round4(ws),
    sH: round4(sH),
    age_hours: round4(age),
    history_used: hist.map((h) => h.id),
  };
}

export function score(input: ScoreInput, cohort: Cohort): ScoreResult {
  const { x, prior, w, ws, sH, age_hours, history_used, ...result } = scoreDetail(input, cohort);
  return result;
}

const fmt = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2));

export function explain(d: ScoreDetail, cohort: Cohort): string {
  const usual = 10 ** d.base;
  const lines = [
    `video ${d.id}: ${d.status}${d.provisional ? " (provisional, under 72 h)" : ""}`,
    `usual views for this account: about ${Math.round(usual).toLocaleString("en-US")} (base ${d.base} in log10)`,
    d.n > 0
      ? `  from ${d.n} previous videos (weight ${d.w}) blended with the size prior ${d.prior}`
      : `  no usable history: the size prior ${d.prior} alone`,
    `spread: ${d.scale} in log10 (history ${d.n >= 2 ? d.sH : "too short"}, prior ${cohort.s_prior})`,
    `this video: ${fmt(d.multiple)}x normal, HookScore ${d.z} (outlier needs ${cohort.T} and 3 previous videos)`,
  ];
  if (d.quality !== null)
    lines.push(`engagement quality (not used for the decision): ${d.quality}`);
  return lines.join("\n");
}
