import { z } from "zod";
import { sha256Hex } from "./sha256.ts";

const Pair = z.tuple([z.number().positive(), z.number().positive()]);

export const Cohort = z.object({
  version: z.string(),
  status: z.string().optional(),
  note: z.string().optional(),
  a: z.number(),
  b: z.number(),
  s_prior: z.number().positive(),
  s_floor: z.number().positive(),
  s_ceil: z.number().positive(),
  k0: z.number().positive(),
  ks: z.number().positive(),
  T: z.number(),
  min_views: z.object({ US: z.number(), MX: z.number(), BR: z.number(), unknown: z.number() }),
  beta: z.object({ share: Pair, save: Pair, comment: Pair }),
  quality_weights: z.object({ share: z.number(), save: z.number(), comment: z.number() }),
  history: z.object({
    max_videos: z.number().int().positive(),
    max_days: z.number().positive(),
    min_age_hours: z.number().min(0),
  }),
});
export type Cohort = z.infer<typeof Cohort>;

function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(",")}]`;
  if (x && typeof x === "object")
    return `{${Object.keys(x)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((x as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(x);
}

/** "0.3.0+" plus the first 8 hex chars of sha256 over the canonical cohort JSON. */
export function scorerVersion(c: Cohort): string {
  return `0.3.0+${sha256Hex(canonical(c)).slice(0, 8)}`;
}
