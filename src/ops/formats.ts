import { createHash } from "node:crypto";
import type { Budget } from "../adapters/budget.ts";
import type { GetJson } from "../adapters/http.ts";
import { DEFAULT_MODEL, type ModelId } from "../classify/models.ts";
import { PROMPT_VERSION } from "../classify/prompt.ts";
import { type Classification, TAXONOMY } from "../classify/schema.ts";
import { type Classified, type ClassifyItem, classifyAll } from "../classify/tiers.ts";
import {
  clusterFormats,
  evidenceLine,
  type FormatCluster,
  type Labeled,
} from "../cluster/formats.ts";
import type { Db } from "../db/index.ts";
import { indexDoc, isExcluded, isoWeek, parseExclusions, publicView } from "../index/public.ts";
import type { IndexDoc } from "../index/schema.ts";
import { labeledRows, loadLabeled, runsInWindow } from "../pipeline/labeled.ts";
import type { RunOutput } from "../pipeline/run.ts";

export const TAXONOMY_VERSION = `t0+${createHash("sha256").update(JSON.stringify(TAXONOMY)).digest("hex").slice(0, 8)}`;
export const DEMO_MODEL = "demo-labels";
const SKIP = new Set(["too_early", "anomaly"]);

/** Classifies every scored video of a run except too_early and anomaly. */
export async function classifyRun(
  out: RunOutput,
  o: {
    apiKey: string;
    http: GetJson;
    model?: ModelId;
    budget?: Budget;
    maxVideoTier: number;
    onProgress?: (d: number, t: number) => void;
  },
): Promise<Map<string, Classified>> {
  const items: ClassifyItem[] = out.scored
    .filter((s) => !SKIP.has(s.result.status))
    .map((s) => ({
      video: s.video,
      caption: s.caption,
      media_url: s.media_url,
      app_hint: s.app_hint ?? null,
      status: s.result.status,
    }));
  return classifyAll(items, {
    apiKey: o.apiKey,
    http: o.http,
    model: o.model ?? DEFAULT_MODEL,
    budget: o.budget,
    db: out.db,
    maxVideoTier: o.maxVideoTier,
    onProgress: o.onProgress,
  });
}

export function countClassifiable(out: RunOutput): number {
  return out.scored.filter((s) => !SKIP.has(s.result.status)).length;
}

const DEMO_CATEGORIES = [
  "productivity",
  "health_fitness",
  "finance",
  "education",
  "photo_video",
  "ai_assistant",
  "language_learning",
  "utilities",
] as const;

/** Stores the demo dataset's labels as classifications, so the demo clusters without any model. */
export function storeDemoLabels(
  db: Db,
  labels: Record<string, { format: string; hook_type: string; app: string }>,
  apps: string[],
  at: string,
): void {
  const ins = db.prepare(
    `INSERT OR REPLACE INTO classifications (video_id, model, prompt_version, tier, output, error, prompt_tokens, completion_tokens, cost_usd, created_at)
     VALUES (?, ?, 'demo', 1, ?, NULL, 0, 0, 0, ?)`,
  );
  for (const [id, l] of Object.entries(labels).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const c: Classification = {
      evidence: "Demo label from the synthetic dataset.",
      language: "en",
      app: { name: l.app, confidence: 1, seen_in: ["caption"] },
      app_category: DEMO_CATEGORIES[
        Math.max(0, apps.indexOf(l.app)) % DEMO_CATEGORIES.length
      ] as Classification["app_category"],
      format: l.format,
      hook: {
        spoken_verbatim: null,
        on_screen_verbatim: null,
        type: l.hook_type,
        translation_en: null,
      },
      app_placement: "end_demo",
      cta: { type: "none", text: null },
      flags: { apparent_minor: false, sensitive: false, paid_disclosure: false },
      needs_review: false,
    };
    ins.run(id, DEMO_MODEL, JSON.stringify(c), at);
  }
}

export interface FormatsResult {
  labeled: Labeled[];
  clusters: FormatCluster[];
}

export function formatsForRun(db: Db, runId: string): FormatsResult {
  const labeled = loadLabeled(db, runId);
  return { labeled, clusters: clusterFormats(labeled) };
}

const STATUS_LABEL = {
  validated: "validated",
  single_app: "single app",
  candidate: "candidate",
} as const;

export function renderFormats(r: FormatsResult): string {
  if (r.clusters.length === 0)
    return "No format has an outlier yet among the classified app promos.";
  const rows = r.clusters.map((c) => [
    STATUS_LABEL[c.status],
    c.format_id,
    evidenceLine(c),
    c.markets.join(","),
  ]);
  const w = [0, 1, 2].map((i) => Math.max(...rows.map((x) => (x[i] as string).length), 6));
  const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - s.length));
  return [
    `${pad("status", w[0] as number)}  ${pad("format_id", w[1] as number)}  ${pad("evidence", w[2] as number)}  market`,
    ...rows.map((x) => x.map((c, i) => (i < 3 ? pad(c as string, w[i] as number) : c)).join("  ")),
    "",
    "validated = an outlier on 3+ independent units from 2+ apps. Details: notafluke explain <format_id>",
  ].join("\n");
}

const REASON = {
  same_audio: "same audio within 72 h (same app)",
  same_hook: "near-identical hook within 72 h (same app)",
  same_audio_and_hook: "same audio and near-identical hook within 72 h",
  repost: "same file (audio and duration)",
  same_author: "same author promoting several apps",
} as const;

/** Local explanation of one format: every unit, its accounts and why accounts were merged. */
export function explainFormat(db: Db, runId: string, formatId: string): string | null {
  const { labeled, clusters } = formatsForRun(db, runId);
  const c = clusters.find((x) => x.format_id === formatId);
  if (!c) return null;
  const handle = new Map(labeled.map((v) => [v.author_id, v.author_handle]));
  const name = (id: string) => (handle.get(id) ? `@${handle.get(id)}` : id);
  const lines = [
    `${c.format_id}: ${STATUS_LABEL[c.status]}, ${evidenceLine(c)}`,
    `hit rate with prior: (hits + 1) / (units + 10) = ${c.hit_rate.toFixed(2)} (validation needs 0.25)`,
    "",
    "units:",
    ...c.unit_list.map(
      (u) =>
        `  ${u.hit ? "hit " : "miss"}  ${u.accounts.map(name).join(", ")}  app: ${u.app_name}${u.apps.length > 1 ? ` (also ${u.apps.filter((a) => a !== u.app).join(", ")})` : ""}`,
    ),
    "",
    c.merges.length ? "merged accounts:" : "No accounts were merged.",
    ...c.merges.map((m) =>
      m.a === m.b
        ? `  ${name(m.a)}: ${REASON[m.reason]}`
        : `  ${name(m.a)} + ${name(m.b)}: ${REASON[m.reason]}`,
    ),
    "",
    "Local output: handles are shown here and never in public exports.",
  ];
  return lines.join("\n");
}

/** `export --derived`: the run's public view in the index schema. Reads only the local database. */
/** The maintainers' weekly dump: the same public view as export --derived, provenance index. */
/**
 * The maintainers' weekly dump: the same public view as export --derived, provenance index, over
 * every run of the last `days` days (the weekly runs add up; each video keeps its newest score).
 */
export function exportDump(
  db: Db,
  runId: string,
  env: NodeJS.ProcessEnv = process.env,
  days = 28,
): IndexDoc {
  return exportDerived(db, runId, env, "dump", labeledRows(db, runsInWindow(db, runId, days)));
}

export function exportDerived(
  db: Db,
  runId: string,
  env: NodeJS.ProcessEnv = process.env,
  kind: IndexDoc["kind"] = "derived",
  videos?: Labeled[],
): IndexDoc {
  const labeled = videos ?? formatsForRun(db, runId).labeled;
  const run = db.prepare("SELECT started_at FROM runs WHERE run_id = ?").get(runId) as {
    started_at: string;
  };
  const scorer = db
    .prepare("SELECT scorer_version FROM scores WHERE run_id = ? LIMIT 1")
    .get(runId) as { scorer_version: string } | undefined;
  const models = db
    .prepare(
      `SELECT DISTINCT c.model, c.prompt_version FROM classifications c JOIN scores s ON s.video_id = c.video_id
       WHERE s.run_id = ? AND c.output IS NOT NULL ORDER BY c.model, c.prompt_version`,
    )
    .all(runId) as { model: string; prompt_version: string }[];
  const week = isoWeek(run.started_at);
  const exclusions = parseExclusions(env.NOTAFLUKE_EXCLUSIONS_JSON);
  const rows = publicView(labeled, {
    week,
    provenance: kind === "dump" ? "index" : "local_scan",
    exclusions,
  });
  return indexDoc(kind, rows, {
    week,
    generated_at: run.started_at,
    scorer_version: scorer?.scorer_version ?? "none",
    model: [...new Set(models.map((m) => m.model))].join(",") || "none",
    prompt_version: [...new Set(models.map((m) => m.prompt_version))].join(",") || PROMPT_VERSION,
    taxonomy_version: TAXONOMY_VERSION,
    n_videos: labeled.filter((v) => !isExcluded(v.app, exclusions)).length,
  });
}
