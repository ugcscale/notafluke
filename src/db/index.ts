import { DatabaseSync } from "node:sqlite";
import type { RepostKey } from "../core/reposts.ts";
import type { Video } from "../core/schema.ts";
import { MIGRATIONS } from "./migrations.ts";

export type Db = DatabaseSync;

export function openDb(path: string = ":memory:"): Db {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  migrate(db);
  return db;
}

export function userVersion(db: Db): number {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  return row.user_version;
}

/** Applies pending migrations in one transaction each. Running it again does nothing. */
export function migrate(db: Db): number {
  let v = userVersion(db);
  if (v > MIGRATIONS.length) throw new Error(`database is newer (v${v}) than this notafluke`);
  for (; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v] as string);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return v;
}

export function upsertVideo(db: Db, v: Video): void {
  // handles stay in the local database only
  db.prepare(
    `INSERT INTO accounts (author_id, handle, first_seen_at) VALUES (?, ?, ?)
     ON CONFLICT(author_id) DO UPDATE SET handle = COALESCE(excluded.handle, accounts.handle)`,
  ).run(v.author_id, v.author_handle, v.captured_at);
  db.prepare(
    `INSERT INTO videos (id, author_id, create_time, kind, music_id, duration_ms, caption_hash, region,
       market, market_confidence, market_source, is_ad, is_pinned, first_followers)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET music_id = excluded.music_id, duration_ms = excluded.duration_ms,
       caption_hash = excluded.caption_hash, is_ad = excluded.is_ad, is_pinned = excluded.is_pinned`,
  ).run(
    v.id,
    v.author_id,
    v.create_time,
    v.kind,
    v.music_id,
    v.duration_ms,
    v.caption_hash,
    v.region,
    v.market.market,
    v.market.confidence,
    v.market.source,
    v.is_ad ? 1 : 0,
    v.is_pinned ? 1 : 0,
    v.followers,
  );
  db.prepare(
    `INSERT OR IGNORE INTO video_snapshots (video_id, captured_at, views, likes, comments, shares, saves)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    v.id,
    v.captured_at,
    v.metrics.views,
    v.metrics.likes,
    v.metrics.comments,
    v.metrics.shares,
    v.metrics.saves,
  );
}

/** Videos that share music_id and duration_ms with a video of another author (uses the index). */
export function repostCandidates(db: Db): RepostKey[] {
  return db
    .prepare(
      `SELECT v.id, v.author_id, v.music_id, v.duration_ms FROM videos v
       WHERE v.music_id IS NOT NULL AND v.duration_ms IS NOT NULL AND EXISTS (
         SELECT 1 FROM videos o WHERE o.music_id = v.music_id AND o.duration_ms = v.duration_ms
           AND o.author_id <> v.author_id)
       ORDER BY v.music_id, v.duration_ms, v.id`,
    )
    .all() as unknown as RepostKey[];
}
