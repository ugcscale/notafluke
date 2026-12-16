import type { Scored } from "../pipeline/run.ts";

const compact = (n: number) =>
  n >= 1e6
    ? `${(n / 1e6).toFixed(1)}M`
    : n >= 1e4
      ? `${Math.round(n / 1e3)}k`
      : n >= 1e3
        ? `${(n / 1e3).toFixed(1)}k`
        : String(n);

export const lift = (m: number) => `${m >= 10 ? Math.round(m) : m.toFixed(1)}x normal`;

export function confidence(n: number): string {
  return n >= 10 ? `high (${n} prev)` : n >= 3 ? `medium (${n} prev)` : `low (${n} prev)`;
}

const pad = (s: string, w: number) => (s.length >= w ? s : s + " ".repeat(w - s.length));

/** Top N table for the terminal. Handles are shown locally only; nothing here is published. */
export function renderTop(
  rows: Scored[],
  opts: {
    limit?: number;
    demo?: boolean;
    labels?: Record<string, { format: string; app: string }>;
  } = {},
): string {
  const top = rows.slice(0, opts.limit ?? 10);
  const out: string[] = [];
  if (opts.demo) out.push("DEMO: synthetic data, fictional apps and accounts", "");
  const head = ["#", "account", "views", "lift", "HookScore", "status", "confidence"];
  if (opts.labels) head.push("format (demo label)");
  const widths = [3, 18, 8, 14, 10, 12, 19, 22];
  out.push(head.map((h, i) => pad(h, widths[i] ?? 10)).join(" "));
  top.forEach((s, i) => {
    const cells = [
      String(i + 1),
      `@${s.video.author_handle ?? s.video.author_id}`,
      compact(s.video.metrics.views),
      lift(s.result.multiple),
      s.result.z.toFixed(2),
      s.result.status + (s.result.provisional ? "*" : ""),
      confidence(s.result.n),
    ];
    if (opts.labels) {
      const l = opts.labels[s.video.id];
      cells.push(l ? `${l.format} (${l.app})` : "-");
    }
    out.push(cells.map((c, j) => pad(c, widths[j] ?? 10)).join(" "));
  });
  if (top.some((s) => s.result.provisional))
    out.push("", "* provisional: under 72 h old, re-score later");
  return out.join("\n");
}
