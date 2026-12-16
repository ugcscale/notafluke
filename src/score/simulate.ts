import { mulberry32, normal } from "../core/random.ts";
import type { HistoryItem, ScoreInput } from "../core/schema.ts";
import type { Cohort } from "./cohort.ts";
import { scoreDetail } from "./hookscore.ts";
import { median } from "./stats.ts";

export interface RuleRate {
  rule: string;
  false_positive_rate: number;
  detection_30x_n10: number;
}

export interface SimulationReport {
  seed: number;
  accounts: number;
  hookscore_false_positive_rate: number;
  hookscore_detection_30x_n10: number;
  rules: RuleRate[];
  assumptions: string[];
}

const DAY = 86_400_000;
const T0 = Date.parse("2026-11-02T00:00:00Z");
const iso = (t: number) => new Date(t).toISOString().replace(".000Z", "Z");

interface Account {
  followers: number;
  mu: number;
  sigma: number;
  history: HistoryItem[];
  hist: number[];
}

function account(rand: () => number, cohort: Cohort, n: number, i: number): Account {
  const followers = Math.round(10 ** (2 + rand() * 4)); // 100 to 1M, log-uniform
  const mu = cohort.a + cohort.b * Math.log10(followers + 1000) + 0.3 * normal(rand);
  const sigma = 0.2 + rand() * 0.3;
  const history: HistoryItem[] = [];
  const hist: number[] = [];
  for (let k = 0; k < n; k++) {
    const views = Math.max(Math.round(10 ** (mu + sigma * normal(rand))) - 1, 0);
    hist.push(views);
    history.push({
      id: String(1_000_000 + i * 100 + k),
      views,
      create_time: iso(T0 - (k + 4) * DAY),
      kind: "video",
      is_pinned: false,
      is_ad: false,
    });
  }
  return { followers, mu, sigma, history, hist };
}

function input(a: Account, views: number, i: number): ScoreInput {
  return {
    schema_version: "score-input-0.1.0",
    id: String(9_000_000 + i),
    author_id: String(i),
    create_time: iso(T0),
    observed_at: iso(T0 + 5 * DAY),
    kind: "video",
    views,
    likes: null,
    comments: null,
    shares: null,
    saves: null,
    followers: a.followers,
    market: "unknown",
    history: a.history,
  };
}

/**
 * Null simulation (no floor): every account draws log-views from its own normal around a
 * size-based level, and the candidate comes from the same distribution, so every flag is a false
 * positive. Also measures how often a 30x video on an account with 10 previous videos is flagged.
 */
export function simulate(cohort: Cohort, seed = 20261216, accounts = 20000): SimulationReport {
  const rand = mulberry32(seed);
  const noFloor: Cohort = { ...cohort, min_views: { US: 0, MX: 0, BR: 0, unknown: 0 } };
  let fp = 0;
  const ruleHits = {
    "2x median": 0,
    "3x median": 0,
    "100x followers": 0,
    "10x median and 50k views": 0,
  };
  let ruleN = 0;
  for (let i = 0; i < accounts; i++) {
    const n = Math.floor(rand() * 21);
    const a = account(rand, cohort, n, i);
    const views = Math.max(Math.round(10 ** (a.mu + a.sigma * normal(rand))) - 1, 0);
    const d = scoreDetail(input(a, views, i), noFloor);
    if (d.status === "outlier" || d.status === "candidate") fp++;
    if (n >= 1) {
      ruleN++;
      const med = median(a.hist);
      if (views >= 2 * med) ruleHits["2x median"]++;
      if (views >= 3 * med) ruleHits["3x median"]++;
      if (views >= 10 * med && views >= 50_000) ruleHits["10x median and 50k views"]++;
    }
    if (a.followers > 0 && views >= 100 * a.followers) ruleHits["100x followers"]++;
  }
  let det = 0;
  const ruleDet = {
    "2x median": 0,
    "3x median": 0,
    "100x followers": 0,
    "10x median and 50k views": 0,
  };
  const trials = 5000;
  for (let i = 0; i < trials; i++) {
    const a = account(rand, cohort, 10, accounts + i);
    const views = Math.round(30 * 10 ** a.mu); // 30 times the account's true typical views
    const d = scoreDetail(input(a, views, accounts + i), noFloor);
    if (d.status === "outlier") det++;
    const med = median(a.hist);
    if (views >= 2 * med) ruleDet["2x median"]++;
    if (views >= 3 * med) ruleDet["3x median"]++;
    if (views >= 10 * med && views >= 50_000) ruleDet["10x median and 50k views"]++;
    if (a.followers > 0 && views >= 100 * a.followers) ruleDet["100x followers"]++;
  }
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  return {
    seed,
    accounts,
    hookscore_false_positive_rate: r4(fp / accounts),
    hookscore_detection_30x_n10: r4(det / trials),
    rules: (
      [
        ["2x the median of previous videos", "2x median", ruleN],
        ["3x the median of previous videos", "3x median", ruleN],
        ["100x views over followers", "100x followers", accounts],
        ["10x the median with 50k views or more", "10x median and 50k views", ruleN],
      ] as const
    ).map(([rule, k, denom]) => ({
      rule,
      false_positive_rate: r4(ruleHits[k] / denom),
      detection_30x_n10: r4(ruleDet[k] / trials),
    })),
    assumptions: [
      "followers log-uniform between 100 and 1,000,000",
      "account level = cohort prior + normal noise with sd 0.3 (log10)",
      "account spread uniform between 0.2 and 0.5 (log10)",
      "previous videos per account uniform between 0 and 20; median rules use accounts with 1 or more",
      "no view floor; a flag is status outlier or candidate",
      "detection: a video with exactly 30 times the account's true typical views, 10 previous videos",
    ],
  };
}
