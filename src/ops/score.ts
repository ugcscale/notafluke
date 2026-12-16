import { readFileSync } from "node:fs";
import { mapHooksPage, mapSheetCsv } from "../adapters/sheet.ts";
import { parseJsonLossless } from "../core/ids.ts";
import { ScoreInput } from "../core/schema.ts";
import { explain, score, scoreDetail } from "../score/hookscore.ts";
import { COHORT_V0 } from "../score/v0.ts";

export interface ScoreCliOptions {
  stdin?: boolean;
  input?: string;
  source?: "jsonl" | "sheet-csv" | "hooks-page";
  offline?: boolean;
  explain?: string | boolean;
  observedAt?: string;
}

export function readInputs(text: string, source: ScoreCliOptions["source"], observedAt: string) {
  if (source === "sheet-csv") return mapSheetCsv(text, observedAt);
  if (source === "hooks-page") return mapHooksPage(parseJsonLossless(text), observedAt);
  const inputs = text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => parseJsonLossless(l));
  return { inputs, skipped: 0, duplicates: 0 };
}

/** Scores every input and returns output lines (JSON lines, or plain-word explanations). */
export function runScore(
  text: string,
  opts: ScoreCliOptions,
  observedAt: string,
): { lines: string[]; skipped: number; duplicates: number; errors: string[] } {
  const { inputs, skipped, duplicates } = readInputs(
    text,
    opts.source ?? "jsonl",
    opts.observedAt ?? observedAt,
  );
  const lines: string[] = [];
  const errors: string[] = [];
  inputs.forEach((raw, i) => {
    const parsed = ScoreInput.safeParse(raw);
    if (!parsed.success) {
      errors.push(
        `input ${i + 1}: ${parsed.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}`,
      );
      return;
    }
    const want = opts.explain;
    if (want) {
      if (typeof want === "string" && want !== parsed.data.id) return;
      lines.push(explain(scoreDetail(parsed.data, COHORT_V0), COHORT_V0));
    } else lines.push(JSON.stringify(score(parsed.data, COHORT_V0)));
  });
  return { lines, skipped, duplicates, errors };
}

export async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

export function readFile(path: string): string {
  return readFileSync(path, "utf8");
}
