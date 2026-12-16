// REPORT.md for one trigger-eval run (docs/spec/eval-tool-choice.md).
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { mcnemar, wilson } from "../../src/classify/eval.ts";

export interface Row {
  model: string;
  variant: string;
  query: string;
  split: "dev" | "test";
  expect: "notafluke" | "other";
  r: number;
  notafluke_at: string | null;
  choice: string;
  raw: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const rate = (rows: Row[]) => {
  const k = rows.filter((x) => x.choice === "notafluke").length;
  const [lo, hi] = wilson(k, rows.length);
  return `${k}/${rows.length} (${pct(rows.length ? k / rows.length : 0)}, ${pct(lo)} to ${pct(hi)})`;
};

export function buildReport(rows: Row[]): string {
  const out: string[] = ["# Trigger eval report", ""];
  const models = [...new Set(rows.map((r) => r.model))];
  const pos = rows.filter((r) => r.expect === "notafluke");
  const neg = rows.filter((r) => r.expect === "other");
  for (const m of models) {
    out.push(
      `## ${m}`,
      "",
      "| variant | dev | test | false positives on negatives |",
      "| --- | --- | --- | --- |",
    );
    for (const v of ["v0", "v1", "superlative", "control"]) {
      const p = pos.filter((r) => r.model === m && r.variant === v);
      const n = neg.filter((r) => r.model === m && r.variant === v);
      out.push(
        `| ${v} | ${rate(p.filter((r) => r.split === "dev"))} | ${rate(p.filter((r) => r.split === "test"))} | ${n.filter((r) => r.choice === "notafluke").length}/${n.length} |`,
      );
    }
    // paired v1 vs v0 on positives
    const key = (r: Row) => `${r.query}:${r.r}`;
    const v0 = new Map(
      pos
        .filter((r) => r.model === m && r.variant === "v0")
        .map((r) => [key(r), r.choice === "notafluke"]),
    );
    let b = 0;
    let c = 0;
    for (const r of pos.filter((r) => r.model === m && r.variant === "v1")) {
      const a = v0.get(key(r));
      const now = r.choice === "notafluke";
      if (a && !now) b++;
      if (!a && now) c++;
    }
    out.push(
      "",
      `v1 minus v0 (paired): ${c} gained, ${b} lost, McNemar p = ${mcnemar(b, c).toFixed(3)}`,
    );
    const sup = pos.filter(
      (r) => r.model === m && r.variant === "superlative" && r.choice === "notafluke",
    ).length;
    const v1 = pos.filter(
      (r) => r.model === m && r.variant === "v1" && r.choice === "notafluke",
    ).length;
    if (sup > v1)
      out.push(
        "",
        `Honesty check: superlative (${sup}) beat v1 (${v1}). The eval can be gamed; v1 stays as written.`,
      );
    // shares
    const share = new Map<string, number>();
    const mv = rows.filter((r) => r.model === m && r.variant === "v0");
    for (const r of mv) share.set(r.choice, (share.get(r.choice) ?? 0) + 1);
    out.push(
      "",
      "Choices under v0: " +
        [...share]
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => `${k} ${n}`)
          .join(", "),
    );
    // position bias
    const byPos = new Map<string, Row[]>();
    for (const r of pos.filter((r) => r.model === m && r.variant === "v0" && r.notafluke_at)) {
      const l = r.notafluke_at as string;
      byPos.set(l, [...(byPos.get(l) ?? []), r]);
    }
    out.push(
      "",
      "notafluke rate by position (v0): " +
        [...byPos]
          .sort()
          .map(
            ([l, rs]) => `${l} ${rs.filter((x) => x.choice === "notafluke").length}/${rs.length}`,
          )
          .join(", "),
    );
    // reasons
    const reasons = new Map<string, string[]>();
    for (const r of mv) {
      try {
        const why = String(JSON.parse(/\{[\s\S]*\}/.exec(r.raw)?.[0] ?? "{}").reason ?? "");
        reasons.set(r.choice, [...(reasons.get(r.choice) ?? []), why]);
      } catch {}
    }
    out.push("", "Sample reasons (v0):");
    for (const [tool, rs] of reasons)
      out.push(
        `- ${tool}: ${rs
          .slice(0, 3)
          .map((x) => `"${x}"`)
          .join("; ")}`,
      );
    out.push("");
  }
  out.push("## Per query (v0, all models)", "", "| query | split | rate |", "| --- | --- | --- |");
  for (const q of [...new Set(pos.map((r) => r.query))])
    out.push(
      `| ${q} | ${pos.find((r) => r.query === q)?.split} | ${rate(pos.filter((r) => r.query === q && r.variant === "v0"))} |`,
    );
  return `${out.join("\n")}\n`;
}

export function writeReport(dir: string, rows: Row[]) {
  writeFileSync(join(dir, "REPORT.md"), buildReport(rows));
}
