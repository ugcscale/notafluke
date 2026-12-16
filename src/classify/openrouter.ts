import type { Budget } from "../adapters/budget.ts";
import type { GetJson } from "../adapters/http.ts";
import { MODELS, type ModelId } from "./models.ts";
import { Classification, classificationJsonSchema } from "./schema.ts";

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

/** Sent with every request: no provider may store or train on the content. */
export const PRIVACY_ROUTING = {
  data_collection: "deny",
  zdr: true,
  require_parameters: true,
} as const;

export type Part =
  | { type: "text"; text: string }
  | { type: "video_url"; video_url: { url: string; processing: "static" } };

export interface CallResult {
  output: Classification | null;
  error: string | null;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  model: string;
}

export interface OpenRouterOptions {
  apiKey: string;
  http: GetJson;
  budget?: Budget;
}

export function buildRequest(
  model: ModelId,
  system: string,
  parts: Part[],
): Record<string, unknown> {
  if (model.endsWith(":free"))
    throw new Error("free models are never used for third-party content");
  return {
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: parts },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "classification", strict: true, schema: classificationJsonSchema() },
    },
    reasoning: { effort: "minimal" },
    provider: PRIVACY_ROUTING,
  };
}

/** One classification call. The expected cost is reserved first and settled with `usage.cost`. */
export async function classifyCall(
  o: OpenRouterOptions,
  model: ModelId,
  system: string,
  parts: Part[],
  estimateUsd: number,
): Promise<CallResult> {
  const r = o.budget?.reserve(estimateUsd);
  let body: Record<string, unknown>;
  try {
    body = ((await o.http(OPENROUTER_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${o.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildRequest(model, system, parts)),
    })) ?? {}) as Record<string, unknown>;
  } catch (e) {
    r?.settle(0);
    throw e;
  }
  const usage = (body.usage ?? {}) as Record<string, number>;
  const p = MODELS[model];
  const promptTokens = usage.prompt_tokens ?? 0;
  const completionTokens = usage.completion_tokens ?? 0;
  const costUsd =
    typeof usage.cost === "number"
      ? usage.cost
      : promptTokens * p.input + completionTokens * p.output;
  r?.settle(costUsd);
  const choice = (body.choices as { message?: { content?: string } }[] | undefined)?.[0];
  const content = choice?.message?.content ?? "";
  let output: Classification | null = null;
  let error: string | null = null;
  try {
    const parsed = Classification.safeParse(
      JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, "")),
    );
    if (parsed.success) output = parsed.data;
    else error = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  } catch {
    error = "response is not JSON";
  }
  return {
    output,
    error,
    promptTokens,
    completionTokens,
    costUsd,
    model: String(body.model ?? model),
  };
}
