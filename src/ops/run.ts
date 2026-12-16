import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { Budget } from "../adapters/budget.ts";
import type { Provider } from "../adapters/fixtures.ts";
import { createHttp } from "../adapters/http.ts";
import { newRunId } from "../adapters/ids.ts";
import {
  createScrapeCreators,
  type DatePosted,
  DEFAULT_USD_PER_CREDIT,
} from "../adapters/scrapecreators.ts";
import type { Market } from "../core/schema.ts";
import { openDb } from "../db/index.ts";
import type { Seed } from "../index/seeds.ts";
import { estimateCalls, type RunOutput, runPipeline } from "../pipeline/run.ts";
import { COHORT_V0 } from "../score/v0.ts";

export interface RunCliOptions {
  market: Market;
  maxUsd: number;
  pages: number;
  maxAccounts: number;
  historyPages: number;
  usdPerCredit?: number;
  db?: string;
  /** Index mode: the hooks page rows to start from. */
  seeds?: Seed[];
  maxHistoryPages?: number;
}

export function defaultDbPath(): string {
  return join(homedir(), ".notafluke", "notafluke.sqlite");
}

export function estimateUsd(keywords: string[], o: RunCliOptions): { calls: number; usd: number } {
  const calls = estimateCalls({ keywords, ...o });
  return { calls, usd: calls * (o.usdPerCredit ?? DEFAULT_USD_PER_CREDIT) };
}

export interface RealRun extends RunOutput {
  spentUsd: number;
  estimatedUsd: number;
  credits: number;
}

export async function runReal(
  keywords: string[],
  o: RunCliOptions,
  apiKey: string,
  fetchImpl?: typeof fetch,
): Promise<RealRun> {
  const est = estimateUsd(keywords, o);
  const budget = new Budget(o.maxUsd);
  let credits = 0;
  const sc = createScrapeCreators({
    apiKey,
    http: createHttp({ fetch: fetchImpl }),
    budget,
    usdPerCredit: o.usdPerCredit,
    onCall: (c) => {
      credits += c.credits;
    },
  });
  const provider: Provider = {
    searchTop: (q) =>
      sc.searchTop({ ...q, publish_time: q.publish_time as DatePosted | undefined }),
    profileVideos: (q) => sc.profileVideos(q),
  };
  const path = o.db ?? defaultDbPath();
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const capturedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const out = await runPipeline(
    provider,
    openDb(path),
    COHORT_V0,
    {
      keywords,
      market: o.market,
      pages: o.pages,
      maxAccounts: o.maxAccounts,
      historyPages: o.historyPages,
      capturedAt,
      runId: newRunId(),
      command: o.seeds ? "index" : "run",
      seeds: o.seeds,
      maxHistoryPages: o.maxHistoryPages,
    },
    budget,
    est.usd,
  );
  return { ...out, spentUsd: budget.spentUsd, estimatedUsd: est.usd, credits };
}
