import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TAXONOMY } from "../classify/schema.ts";
import { evidenceLine } from "../cluster/formats.ts";
import type { Db } from "../db/index.ts";
import { isoWeek, parseExclusions, publicView } from "../index/public.ts";
import { draftBrief } from "../render/brief.ts";
import {
  REPORT_SCHEMA_VERSION,
  type RenderOptions,
  type ReportData,
  type ReportFormat,
  renderCsv,
  renderHtml,
  renderJson,
  renderMarkdown,
} from "../render/report.ts";
import { formatsForRun } from "./formats.ts";

function title(formatId: string): { title: string; definition: string } {
  const [f, h] = formatId.split(".");
  const fl = TAXONOMY.formats.find((x) => x.id === f);
  const hl = TAXONOMY.hooks.find((x) => x.id === h);
  return { title: `${fl?.label ?? f} + ${hl?.label ?? h}`, definition: fl?.definition ?? "" };
}

export interface ReportContext {
  demo: boolean;
  public: boolean;
  keywords: string[];
  market: string | null;
  env?: NodeJS.ProcessEnv;
}

export function buildReportData(db: Db, runId: string, ctx: ReportContext): ReportData {
  const run = db.prepare("SELECT started_at FROM runs WHERE run_id = ?").get(runId) as {
    started_at: string;
  };
  const { labeled, clusters } = formatsForRun(db, runId);
  const meta = db
    .prepare(
      `SELECT DISTINCT c.model, c.prompt_version FROM classifications c JOIN scores s ON s.video_id = c.video_id
       WHERE s.run_id = ? AND c.output IS NOT NULL ORDER BY c.model, c.prompt_version`,
    )
    .all(runId) as { model: string; prompt_version: string }[];
  const scores = db
    .prepare(
      `SELECT s.video_id, s.status, s.z, s.multiple, s.n, s.scorer_version, a.handle,
              (SELECT views FROM video_snapshots vs WHERE vs.video_id = s.video_id ORDER BY captured_at DESC LIMIT 1) AS views
       FROM scores s JOIN videos v ON v.id = s.video_id LEFT JOIN accounts a ON a.author_id = v.author_id
       WHERE s.run_id = ? ORDER BY s.z DESC, s.video_id`,
    )
    .all(runId) as {
    video_id: string;
    status: string;
    z: number;
    multiple: number;
    n: number;
    scorer_version: string;
    handle: string | null;
    views: number;
  }[];
  const formatOf = new Map(labeled.map((l) => [l.id, `${l.format}.${l.hook_type}`]));
  const byId = new Map(labeled.map((l) => [l.id, l]));

  let formats: ReportFormat[];
  if (ctx.public) {
    const rows = publicView(labeled, {
      week: isoWeek(run.started_at),
      provenance: "local_scan",
      exclusions: parseExclusions((ctx.env ?? process.env).NOTAFLUKE_EXCLUSIONS_JSON),
    });
    formats = rows.map((r) => ({
      ...title(r.format_id),
      format_id: r.format_id,
      status: r.status,
      evidence: `${r.units_bucket} units with an outlier, of ${r.tried_bucket} that posted it, ${r.apps} apps; views ${r.views_range}, ${r.lift_range} normal`,
      hits: null,
      units: null,
      apps: r.apps,
      markets: [r.market],
      categories: r.app_categories,
      paid_disclosure: r.paid_disclosure,
      examples: [],
      brief: draftBrief({ format_id: r.format_id }) ?? "",
    }));
  } else {
    formats = clusters.map((c) => ({
      ...title(c.format_id),
      format_id: c.format_id,
      status: c.status,
      evidence: evidenceLine(c),
      hits: c.hits,
      units: c.units,
      apps: c.hit_apps,
      markets: c.markets,
      categories: c.categories,
      paid_disclosure: c.paid_disclosures > 0,
      examples: c.unit_list
        .filter((u) => u.hit)
        .slice(0, 4)
        .map((u) => {
          const v =
            u.videos.map((id) => byId.get(id)).find((x) => x?.status === "outlier") ??
            byId.get(u.videos[0] as string);
          return {
            video_id: v?.id ?? "",
            handle: v?.author_handle ?? null,
            app: u.app_name,
            views: v?.views ?? 0,
            multiple: v?.multiple ?? null,
          };
        }),
      brief: draftBrief({ format_id: c.format_id }) ?? "",
    }));
  }
  return {
    schema_version: REPORT_SCHEMA_VERSION,
    // a public report carries no local identifiers
    run_id: ctx.public ? "" : runId,
    generated_at: run.started_at,
    demo: ctx.demo,
    public: ctx.public,
    market: ctx.market,
    keywords: ctx.public ? [] : ctx.keywords,
    scorer_version: scores[0]?.scorer_version ?? "none",
    model: [...new Set(meta.map((m) => m.model))].join(",") || "none",
    prompt_version: [...new Set(meta.map((m) => m.prompt_version))].join(",") || "none",
    counts: {
      scored: scores.length,
      outliers: scores.filter((s) => s.status === "outlier").length,
      classified_promos: labeled.length,
      validated_formats: formats.filter((f) => f.status === "validated").length,
    },
    formats,
    top: ctx.public
      ? []
      : scores.slice(0, 20).map((s) => ({
          video_id: s.video_id,
          handle: s.handle,
          views: s.views ?? 0,
          multiple: s.multiple,
          hookscore: s.z,
          status: s.status,
          previous_videos: s.n,
          format_id: formatOf.get(s.video_id) ?? null,
        })),
  };
}

export interface WrittenReport {
  dir: string;
  files: string[];
  htmlBytes: number;
}

export function writeReport(dir: string, d: ReportData, o: RenderOptions): WrittenReport {
  mkdirSync(dir, { recursive: true });
  const html = renderHtml(d, o);
  const files: [string, string][] = [
    ["report.html", html],
    ["report.md", renderMarkdown(d)],
    ["report.json", renderJson(d)],
    ["formats.csv", renderCsv(d)],
  ];
  for (const [name, text] of files) writeFileSync(join(dir, name), text);
  return { dir, files: files.map(([n]) => join(dir, n)), htmlBytes: Buffer.byteLength(html) };
}
