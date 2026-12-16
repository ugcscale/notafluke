import raw from "../../fixtures/demo/dataset.json" with { type: "json" };
import { type DemoDataset, fixturesProvider } from "../adapters/fixtures.ts";
import { ulid } from "../core/ids.ts";
import { openDb } from "../db/index.ts";
import { type RunOutput, runPipeline } from "../pipeline/run.ts";
import { COHORT_V0 } from "../score/v0.ts";

export const DEMO: DemoDataset = raw as unknown as DemoDataset;

/** Runs the real pipeline on the synthetic dataset: no keys, no network, in-memory database. */
export async function runDemo(): Promise<RunOutput> {
  const capturedAt = DEMO.captured_at;
  return runPipeline(fixturesProvider(DEMO), openDb(":memory:"), COHORT_V0, {
    keywords: DEMO.keywords,
    market: DEMO.market,
    pages: 1,
    maxAccounts: 40,
    historyPages: 3,
    capturedAt,
    runId: ulid(Date.parse(capturedAt), new Uint8Array(10)),
    command: "demo",
  });
}
