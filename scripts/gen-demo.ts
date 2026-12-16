// Generates the synthetic demo dataset (fixtures/demo/dataset.json): fixed seed, base date
// 2026-11-02, 8 fictional apps, 40 accounts nf_demo_*. It shows every case of the method:
// 3 validated formats with misses in the denominator, one network of two accounts that counts
// once, one format that hits on 3 accounts of a single app, and 2 flukes on one account.
// Items use the ScrapeCreators shapes so the real pipeline runs on them.
// Run: npm run gen-demo
import { writeFileSync } from "node:fs";
import { mulberry32, normal } from "../src/core/random.ts";

const rand = mulberry32(20261102);
const BASE = Date.parse("2026-11-02T00:00:00Z");
const DAY = 86_400_000;
const APPS = [
  "DemoApp Alpha",
  "DemoApp Beta",
  "DemoApp Gamma",
  "DemoApp Delta",
  "DemoApp Epsilon",
  "DemoApp Zeta",
  "DemoApp Eta",
  "DemoApp Theta",
];
const KEYWORDS = ["habit tracker app", "sleep app", "budget app"];
const BORING = [
  "talking_head_story",
  "educational_explainer",
  "faceless_screen_recording",
  "slideshow_listicle",
  "founder_led",
];
const DEMO_ID = (n: number) => `7110642235${String(n).padStart(9, "0")}`;
let nextId = 500_000;

interface Plan {
  format: string;
  hook: string;
  accounts: number[];
  lift: [number, number];
  /** Accounts that post the format without a hit: the denominator. */
  tries?: number[];
  /** An account that copies another one's audio within 72 h, for the same app: one unit. */
  clone?: { account: number; of: number };
}
// account index -> app index is i % 8, so accounts 0..39 spread over the 8 apps
const PLANS: Plan[] = [
  // apps 1, 2, 3, 4; misses on apps 4, 4, 1
  {
    format: "pov_skit",
    hook: "pov_scenario",
    accounts: [1, 10, 19, 28],
    lift: [18, 45],
    tries: [4, 12, 33],
  },
  // apps 5, 5, 6; one miss
  {
    format: "demo_magic_moment",
    hook: "result_first",
    accounts: [5, 13, 22],
    lift: [18, 30],
    tries: [21],
  },
  // apps 7, 0, 7; account 15 (app 7) reuses account 7's audio: same network
  {
    format: "green_screen",
    hook: "curiosity_gap",
    accounts: [7, 16, 31],
    lift: [20, 60],
    tries: [0, 24],
    clone: { account: 15, of: 7 },
  },
  // all on app 2: x3, single app
  {
    format: "slideshow_transformation",
    hook: "result_first",
    accounts: [2, 18, 34],
    lift: [20, 40],
  },
];
const FLUKES: Plan[] = [
  { format: "ai_avatar", hook: "disbelief", accounts: [3], lift: [35, 35] },
  { format: "text_dm_format", hook: "contrarian", accounts: [26], lift: [25, 25] },
];

const items: Record<string, unknown>[] = [];
const profiles: Record<string, Record<string, unknown>[]> = {};
const labels: Record<string, { format: string; hook_type: string; app: string }> = {};
const music = (k: number) => String(7110642235800000000n + BigInt(k));
const hitDuration = new Map<number, number>();
const forcedSearch: string[] = [];

for (let i = 0; i < 40; i++) {
  const handle = `nf_demo_${String(i + 1).padStart(2, "0")}`;
  const uid = `71106422359000000${String(i + 10).padStart(2, "0")}`;
  const clonePlan = PLANS.find((p) => p.clone?.account === i);
  const tryPlan = PLANS.find((p) => p.tries?.includes(i));
  const plan = [...PLANS, ...FLUKES].find((p) => p.accounts.includes(i)) ?? clonePlan;
  // planned accounts are mid-sized so their outlier clears the 20k US floor
  const followers = Math.round(10 ** (plan ? 4.3 + rand() * 0.8 : 2.5 + rand() * 2.8));
  const level = 1.2 + 0.5 * Math.log10(followers + 1000) + 0.25 * normal(rand);
  const sigma = 0.2 + rand() * (plan ? 0.1 : 0.25);
  const app = APPS[i % APPS.length] as string;
  const n = 13 + Math.floor(rand() * 6);
  const vids: Record<string, unknown>[] = [];
  for (let k = 0; k < n; k++) {
    const age = 1.5 + k * (2 + rand() * 2);
    let views = Math.round(10 ** (level + sigma * normal(rand)));
    let format = BORING[Math.floor(rand() * BORING.length)] as string;
    let hook = "other";
    let musicKey = i * 50 + k;
    let duration = 8000 + Math.floor(rand() * 40) * 1000;
    if (plan && k === 1) {
      views = Math.round(10 ** level * (plan.lift[0] + rand() * (plan.lift[1] - plan.lift[0])));
      format = plan.format;
      hook = plan.hook;
      const source = clonePlan ? (clonePlan.clone as { of: number }).of : i;
      musicKey = 100 + PLANS.indexOf(plan as Plan) * 10 + source;
      if (clonePlan) duration = (hitDuration.get(source) ?? 20_000) + 1000;
      else hitDuration.set(i, duration);
    }
    if (tryPlan && k === 2) {
      views = Math.round(10 ** level * (1.5 + rand()));
      format = tryPlan.format;
      hook = tryPlan.hook;
    }
    const id = DEMO_ID(nextId++);
    if ((tryPlan && k === 2) || (plan && k === 1)) forcedSearch.push(id);
    const v = {
      id,
      create_time: new Date(BASE - age * DAY).toISOString().replace(".000Z", "Z"),
      desc: `[demo] ${app} ${k + 1}`,
      region: "US",
      is_ad: false,
      is_top: k === 6 ? 1 : 0,
      author: { uid, unique_id: handle, follower_count: followers },
      statistics: {
        play_count: views,
        digg_count: Math.round(views * (0.04 + rand() * 0.06)),
        comment_count: Math.round(views * 0.001 * (0.5 + rand())),
        share_count: Math.round(views * 0.002 * (0.5 + rand())),
        collect_count: Math.round(views * 0.004 * (0.5 + rand())),
      },
      music: { id_str: music(musicKey) },
      video: { duration },
    };
    vids.push(v);
    if (hook !== "other") labels[id] = { format, hook_type: hook, app };
  }
  profiles[handle] = vids;
  // what keyword search shows: the 3 most viewed recent videos of the account
  items.push(
    ...[...vids]
      .filter((v) => v.is_top === 0)
      .sort((a, b) => (b.statistics as any).play_count - (a.statistics as any).play_count)
      .slice(0, 3),
  );
}

// keyword pages hold video IDs; the demo provider looks them up in `profiles`
const search: Record<string, string[]> = {};
KEYWORDS.forEach((kw, j) => {
  search[kw] = items
    .filter((_, idx) => idx % KEYWORDS.length === j || rand() < 0.15)
    .slice(0, 40)
    .map((v) => v.id as string);
});
// misses and the network copy are always found, so the demo shows them
(search[KEYWORDS[0] as string] as string[]).push(
  ...forcedSearch.filter((id) => !Object.values(search).flat().includes(id)),
);

const dataset = {
  schema_version: "demo-0.1.0",
  note: "Synthetic data. Fictional apps and accounts; no real video, account or app.",
  captured_at: new Date(BASE).toISOString().replace(".000Z", "Z"),
  market: "US",
  keywords: KEYWORDS,
  search,
  profiles,
  apps: APPS,
  labels,
};
const json = JSON.stringify(dataset);
writeFileSync("fixtures/demo/dataset.json", `${json}\n`);
console.log(
  `demo dataset: ${(json.length / 1024).toFixed(0)} KB, ${Object.keys(profiles).length} accounts, ${Object.values(profiles).flat().length} videos`,
);
