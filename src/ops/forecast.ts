// `notafluke seal`, `forecast issue` and `forecast verify` (docs/spec/learning.md, loop B).
// Issuing writes the plaintext to a private file and only the hash to the public ledger; the
// plaintext goes public at reveal_week, when `forecast verify` can reproduce hash and score.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  brier,
  Forecast,
  issueForecast,
  type LedgerEntry,
  type Resolved,
  resolve,
  sealHash,
} from "../forecast/forecast.ts";
import { IndexDoc } from "../index/schema.ts";

export const readJson = (f: string) => JSON.parse(readFileSync(f, "utf8"));

export function readLedger(file: string): LedgerEntry[] {
  return existsSync(file) ? (readJson(file) as LedgerEntry[]) : [];
}

export function readDumps(dir: string): IndexDoc[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^\d{4}-W\d{2}\.json$/.test(f))
    .sort()
    .map((f) => IndexDoc.parse(readJson(join(dir, f))));
}

/** Seal any JSON file: the hash of its canonical form, appended to a ledger when given. */
export function sealFile(file: string): { sha256: string } {
  return { sha256: sealHash(readJson(file)) };
}

/** Items revealed before `week`, for the forecaster's per-bucket counts. */
export function resolvedBefore(revealedDir: string, dumps: IndexDoc[], week: string): Resolved[] {
  if (!existsSync(revealedDir)) return [];
  return readdirSync(revealedDir)
    .filter((f) => /^\d{4}-W\d{2}\.json$/.test(f))
    .map((f) => Forecast.parse(readJson(join(revealedDir, f))))
    .filter((f) => f.reveal_week <= week)
    .flatMap((f) =>
      resolve(f, dumps).map((r) => ({ units_bucket: r.item.units_bucket, outcome: r.outcome })),
    );
}

export function issue(o: {
  dumpFile: string;
  dumpsDir: string;
  revealedDir: string;
  ledgerFile: string;
  outFile: string;
}): { forecast: Forecast; entry: LedgerEntry } {
  const dump = IndexDoc.parse(readJson(o.dumpFile));
  const dumps = readDumps(o.dumpsDir).filter((d) => d.week < dump.week);
  const forecast = issueForecast(
    dump,
    resolvedBefore(o.revealedDir, dumps, dump.week),
    dumps.map((d) => d.rows),
  );
  const ledger = readLedger(o.ledgerFile);
  if (ledger.some((e) => e.issued_week === dump.week))
    throw new Error(
      `the ledger already has a forecast for ${dump.week}: forecasts are never reissued`,
    );
  const entry: LedgerEntry = {
    issued_week: forecast.issued_week,
    forecast_sha256: sealHash(forecast),
    items: forecast.items.length,
    sealed_at: forecast.issued_at,
  };
  writeFileSync(o.outFile, `${JSON.stringify(forecast, null, 2)}\n`);
  writeFileSync(o.ledgerFile, `${JSON.stringify([...ledger, entry], null, 2)}\n`);
  return { forecast, entry };
}

export function verify(o: { plaintextFile: string; ledgerFile: string; dumpsDir: string }) {
  const f = Forecast.parse(readJson(o.plaintextFile));
  const entry = readLedger(o.ledgerFile).find((e) => e.issued_week === f.issued_week);
  const hash = sealHash(f);
  const dumps = readDumps(o.dumpsDir);
  const lastWeek = dumps.at(-1)?.week ?? "";
  const res = resolve(f, dumps);
  return {
    issued_week: f.issued_week,
    hash_matches: entry?.forecast_sha256 === hash,
    sha256: hash,
    window: f.window,
    window_closed: lastWeek >= f.window[1],
    resolved: res.map((r) => ({
      pattern_key: r.item.pattern_key,
      p: r.item.p,
      outcome: r.outcome,
    })),
    score: brier(res),
  };
}
