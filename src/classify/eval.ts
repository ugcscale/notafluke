/** Statistics for the classifier eval (docs/spec/pipeline.md, "Eval protocol"). Pure. */

/** Wilson score interval at 95%, as [low, high]. */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
}

function logChoose(n: number, k: number): number {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/**
 * Exact McNemar test on the discordant pairs: b = only model A right, c = only model B right.
 * Returns the two-sided p-value.
 */
export function mcnemar(b: number, c: number): number {
  const n = b + c;
  if (n === 0) return 1;
  const k = Math.min(b, c);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(logChoose(n, i) - n * Math.LN2);
  return Math.min(1, 2 * tail);
}

export interface FieldResult {
  field: string;
  correct: number;
  n: number;
  accuracy: number;
  ci: [number, number];
}

export function fieldAccuracy(
  field: string,
  pairs: readonly [string | null, string | null][],
): FieldResult {
  const scored = pairs.filter(([truth]) => truth !== null && truth !== "");
  const correct = scored.filter(([t, p]) => p !== null && norm(t as string) === norm(p)).length;
  return {
    field,
    correct,
    n: scored.length,
    accuracy: scored.length ? correct / scored.length : 0,
    ci: wilson(correct, scored.length),
  };
}

export const norm = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Two passes of the same labeler on the same videos: share of identical labels. */
export function agreement(
  a: readonly string[],
  b: readonly string[],
): { same: number; n: number; rate: number } {
  const n = Math.min(a.length, b.length);
  let same = 0;
  for (let i = 0; i < n; i++) if (norm(a[i] as string) === norm(b[i] as string)) same++;
  return { same, n, rate: n ? same / n : 0 };
}

/** The spec's winner rule: the cheaper model unless the other is significantly better on format. */
export function pickModel(
  a: { model: string; formatCorrect: boolean[]; usdPerVideo: number },
  b: { model: string; formatCorrect: boolean[]; usdPerVideo: number },
): { winner: string; p: number; reason: string } {
  let onlyA = 0;
  let onlyB = 0;
  a.formatCorrect.forEach((x, i) => {
    const y = b.formatCorrect[i] ?? false;
    if (x && !y) onlyA++;
    if (y && !x) onlyB++;
  });
  const p = mcnemar(onlyA, onlyB);
  const [cheap, dear] = a.usdPerVideo <= b.usdPerVideo ? [a, b] : [b, a];
  const dearBetter = (dear === a ? onlyA > onlyB : onlyB > onlyA) && p < 0.05;
  return dearBetter
    ? {
        winner: dear.model,
        p,
        reason: `${dear.model} is better on format (McNemar p = ${p.toFixed(3)})`,
      }
    : {
        winner: cheap.model,
        p,
        reason: `no significant difference on format (McNemar p = ${p.toFixed(3)}): the cheaper model wins`,
      };
}
