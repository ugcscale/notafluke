import { z } from "zod";
import taxonomy from "../generated/taxonomy.json" with { type: "json" };

const formatIds = taxonomy.formats.map((f) => f.id) as [string, ...string[]];
const hookIds = taxonomy.hooks.map((h) => h.id) as [string, ...string[]];

export const APP_CATEGORIES = [
  "photo_video",
  "ai_assistant",
  "productivity",
  "health_fitness",
  "femtech",
  "finance",
  "education",
  "language_learning",
  "dating_social",
  "game",
  "utilities",
  "other",
] as const;

/** Classifier output, as in docs/spec/pipeline.md. Evidence is written before the labels. */
export const Classification = z.strictObject({
  evidence: z.string().min(1).max(800),
  language: z.enum(["es", "pt", "en", "mixed", "none"]),
  app: z.strictObject({
    name: z.string().min(1).max(80).nullable(),
    confidence: z.number().min(0).max(1),
    seen_in: z.array(z.enum(["caption", "spoken", "on_screen", "app_ui", "logo"])),
  }),
  app_category: z.enum(APP_CATEGORIES),
  format: z.enum(formatIds),
  hook: z.strictObject({
    spoken_verbatim: z.string().max(300).nullable(),
    on_screen_verbatim: z.string().max(300).nullable(),
    type: z.enum(hookIds),
    translation_en: z.string().max(300).nullable(),
  }),
  app_placement: z.enum(["none", "start", "middle", "end_demo", "throughout"]),
  cta: z.strictObject({
    type: z.enum([
      "none",
      "link_in_bio",
      "search_store",
      "comment_keyword",
      "follow",
      "discount_code",
      "other",
    ]),
    text: z.string().max(200).nullable(),
  }),
  flags: z.strictObject({
    apparent_minor: z.boolean(),
    sensitive: z.boolean(),
    paid_disclosure: z.boolean(),
  }),
  needs_review: z.boolean(),
});
export type Classification = z.infer<typeof Classification>;

/** JSON Schema sent as the structured output contract. */
export function classificationJsonSchema(): Record<string, unknown> {
  const s = z.toJSONSchema(Classification, { target: "draft-7" }) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

export const TAXONOMY = taxonomy;
