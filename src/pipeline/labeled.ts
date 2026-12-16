import type { Classification } from "../classify/schema.ts";
import { isPromo } from "../classify/tiers.ts";
import type { Labeled } from "../cluster/formats.ts";
import type { Market, ScoreStatus } from "../core/schema.ts";
import type { Db } from "../db/index.ts";

interface Row {
  id: string;
  author_id: string;
  handle: string | null;
  market: Market;
  music_id: string | null;
  duration_ms: number | null;
  create_time: string;
  first_followers: number | null;
  status: ScoreStatus;
  multiple: number | null;
  views: number;
}

/** The classification kept for a video: the video tier over the text tier, then the newest. */
function bestClassification(db: Db, id: string): Classification | null {
  const r = db
    .prepare(
      "SELECT output FROM classifications WHERE video_id = ? AND output IS NOT NULL ORDER BY tier DESC, created_at DESC LIMIT 1",
    )
    .get(id) as { output: string } | undefined;
  return r ? (JSON.parse(r.output) as Classification) : null;
}

export function latestRunId(db: Db): string | null {
  const r = db
    .prepare(
      "SELECT run_id FROM runs WHERE status = 'done' ORDER BY started_at DESC, run_id DESC LIMIT 1",
    )
    .get() as { run_id: string } | undefined;
  return r?.run_id ?? null;
}

/**
 * Scored and classified app promos of one run, ready for `clusterFormats`. Videos flagged
 * `apparent_minor` and videos that promote no app are left out here, before any output.
 */
export function loadLabeled(db: Db, runId: string): Labeled[] {
  return labeledRows(db, [runId]);
}

/** Runs that finished within `days` before the given run started, that run included. */
export function runsInWindow(db: Db, runId: string, days: number): string[] {
  const end = db.prepare("SELECT started_at FROM runs WHERE run_id = ?").get(runId) as
    | { started_at: string }
    | undefined;
  if (!end) return [];
  const from = new Date(Date.parse(end.started_at) - days * 86_400_000).toISOString();
  return (
    db
      .prepare(
        "SELECT run_id FROM runs WHERE status = 'done' AND started_at >= ? AND started_at <= ? ORDER BY started_at",
      )
      .all(from, end.started_at) as { run_id: string }[]
  ).map((r) => r.run_id);
}

/** Like loadLabeled over several runs: a video scored in more than one keeps its newest score. */
export function labeledRows(db: Db, runIds: readonly string[]): Labeled[] {
  if (runIds.length === 0) return [];
  const marks = runIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT v.id, v.author_id, a.handle, v.market, v.music_id, v.duration_ms, v.create_time, v.first_followers,
              s.status, s.multiple,
              (SELECT views FROM video_snapshots vs WHERE vs.video_id = v.id ORDER BY captured_at DESC LIMIT 1) AS views
       FROM scores s JOIN videos v ON v.id = s.video_id LEFT JOIN accounts a ON a.author_id = v.author_id
       JOIN runs r ON r.run_id = s.run_id
       WHERE s.run_id IN (${marks})
         AND r.started_at = (SELECT MAX(r2.started_at) FROM scores s2 JOIN runs r2 ON r2.run_id = s2.run_id
                             WHERE s2.video_id = s.video_id AND s2.run_id IN (${marks}))
       ORDER BY v.id`,
    )
    .all(...runIds, ...runIds) as unknown as Row[];
  const out: Labeled[] = [];
  for (const r of rows) {
    const c = bestClassification(db, r.id);
    if (!c || c.flags.apparent_minor || !isPromo(c)) continue;
    out.push({
      id: r.id,
      author_id: r.author_id,
      author_handle: r.handle,
      app: c.app.name as string,
      app_category: c.app_category,
      market: r.market,
      format: c.format,
      hook_type: c.hook.type,
      hook_text: c.hook.on_screen_verbatim ?? c.hook.spoken_verbatim,
      music_id: r.music_id,
      duration_ms: r.duration_ms,
      create_time: r.create_time,
      status: r.status,
      multiple: r.multiple,
      views: r.views ?? 0,
      followers: r.first_followers,
      paid_disclosure: c.flags.paid_disclosure,
    });
  }
  return out;
}
