/** Candidate models on OpenRouter (prices per token, checked 2026-12-16 at /api/v1/models). */
export const MODELS = {
  "google/gemini-3.1-flash-lite": { input: 0.25e-6, output: 1.5e-6 },
  "google/gemini-3.5-flash-lite": { input: 0.3e-6, output: 2.5e-6 },
} as const;
export type ModelId = keyof typeof MODELS;
export const DEFAULT_MODEL: ModelId = "google/gemini-3.1-flash-lite";

/** Measured in the spike (docs/spike.md): about 90 input tokens per second of video through OpenRouter. */
export const VIDEO_TOKENS_PER_SECOND = 100;
export const SYSTEM_TOKENS = 2800;
export const OUTPUT_TOKENS = 450;

export function estimateUsd(model: ModelId, tier: 1 | 2, durationMs: number | null): number {
  const p = MODELS[model];
  const video =
    tier === 2 ? Math.ceil(((durationMs ?? 30_000) / 1000) * VIDEO_TOKENS_PER_SECOND) : 0;
  return (SYSTEM_TOKENS + 150 + video) * p.input + OUTPUT_TOKENS * p.output;
}
