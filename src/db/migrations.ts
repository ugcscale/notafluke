/** Each entry moves the schema one `user_version` forward. Never edit a shipped migration. */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE runs (
    run_id TEXT PRIMARY KEY,
    command TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    market TEXT,
    max_usd REAL,
    estimated_usd REAL,
    spent_usd REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'running'
  );
  CREATE TABLE api_calls (
    id INTEGER PRIMARY KEY,
    run_id TEXT REFERENCES runs(run_id),
    provider TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    status INTEGER,
    credits REAL,
    usd REAL,
    items INTEGER,
    at TEXT NOT NULL,
    ms INTEGER
  );
  CREATE TABLE accounts (
    author_id TEXT PRIMARY KEY,
    handle TEXT,
    first_seen_at TEXT NOT NULL
  );
  CREATE TABLE account_snapshots (
    author_id TEXT NOT NULL REFERENCES accounts(author_id),
    captured_at TEXT NOT NULL,
    followers INTEGER,
    PRIMARY KEY (author_id, captured_at)
  );
  CREATE TABLE videos (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    create_time TEXT NOT NULL,
    kind TEXT NOT NULL,
    music_id TEXT,
    duration_ms INTEGER,
    caption_hash TEXT,
    region TEXT,
    market TEXT NOT NULL,
    market_confidence REAL NOT NULL,
    market_source TEXT NOT NULL,
    is_ad INTEGER NOT NULL,
    is_pinned INTEGER NOT NULL,
    first_followers INTEGER
  );
  CREATE INDEX videos_author ON videos(author_id, create_time);
  CREATE INDEX videos_music_duration ON videos(music_id, duration_ms);
  CREATE TABLE video_snapshots (
    video_id TEXT NOT NULL REFERENCES videos(id),
    captured_at TEXT NOT NULL,
    views INTEGER NOT NULL,
    likes INTEGER,
    comments INTEGER,
    shares INTEGER,
    saves INTEGER,
    PRIMARY KEY (video_id, captured_at)
  );
  CREATE TABLE discoveries (
    run_id TEXT NOT NULL REFERENCES runs(run_id),
    video_id TEXT NOT NULL,
    keyword TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    rank INTEGER,
    PRIMARY KEY (run_id, video_id, keyword)
  );
  CREATE TABLE scores (
    video_id TEXT NOT NULL,
    run_id TEXT NOT NULL,
    scorer_version TEXT NOT NULL,
    status TEXT NOT NULL,
    provisional INTEGER NOT NULL,
    z REAL NOT NULL,
    multiple REAL NOT NULL,
    base REAL NOT NULL,
    scale REAL NOT NULL,
    n INTEGER NOT NULL,
    quality REAL,
    PRIMARY KEY (video_id, run_id, scorer_version)
  );
  `,
  `
  CREATE TABLE classifications (
    video_id TEXT NOT NULL,
    model TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    tier INTEGER NOT NULL,
    output TEXT,
    error TEXT,
    prompt_tokens INTEGER NOT NULL,
    completion_tokens INTEGER NOT NULL,
    cost_usd REAL NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (video_id, model, prompt_version, tier)
  );
  `,
];
