import { createHash } from "node:crypto";
import { APP_CATEGORIES, TAXONOMY } from "./schema.ts";

const formats = TAXONOMY.formats
  .map(
    (f) =>
      `- ${f.id}: ${f.definition}${f.signals.length ? ` Signals: ${f.signals.join("; ")}.` : ""}${f.counterexample ? ` Not this: ${f.counterexample}.` : ""}`,
  )
  .join("\n");
const hooks = TAXONOMY.hooks
  .map(
    (h) =>
      `- ${h.id}: ${h.definition}${h.templates.length ? ` Patterns: ${h.templates.join(" | ")}.` : ""}`,
  )
  .join("\n");

export const SYSTEM_PROMPT = `You label short TikTok videos for a research tool about which video formats promote consumer apps.
Return one JSON object that matches the schema. Write "evidence" first: 2 or 3 sentences on what you saw or read, then the labels.

app: the consumer app the video promotes, by its name as shown or said. null when no app is promoted. confidence 0 to 1. seen_in lists where the name appears.
app_category: one of ${APP_CATEGORIES.join(", ")}.

format (pick exactly one id):
${formats}

hook.type (the first 3 seconds; pick exactly one id):
${hooks}

hook.spoken_verbatim and hook.on_screen_verbatim: the exact words in the first 3 seconds, in the original language, or null. translation_en: an English translation, or null when the hook is already English or absent.
app_placement: where the app appears in the video.
cta: the call to action, if any.
flags:
- apparent_minor: true if anyone on screen may be under 18. When in doubt, true.
- sensitive: true if the video is about health conditions, reproductive or sexual health, mental health, religion, politics, sexual orientation, ethnicity, union membership, biometrics or genetics.
- paid_disclosure: true if the video declares it is paid (#ad, #sponsored, "paid partnership", "partner", a branded content label).
needs_review: true if you are unsure of the format or the app.
Use only what is in the input. Do not guess an app name that is not shown, said or written.`;

export const PROMPT_VERSION = `p1+${createHash("sha256").update(SYSTEM_PROMPT).digest("hex").slice(0, 8)}`;

export function textInput(
  caption: string | null,
  extra: { duration_ms: number | null; kind: string; app_hint?: string | null },
): string {
  const tags = (caption?.match(/#[\p{L}\p{N}_]+/gu) ?? []).join(" ");
  return [
    `kind: ${extra.kind}`,
    extra.duration_ms ? `duration: ${Math.round(extra.duration_ms / 1000)} s` : null,
    `caption: ${caption ?? "(none)"}`,
    `hashtags: ${tags || "(none)"}`,
    extra.app_hint ? `a curated list says this video promotes the app: ${extra.app_hint}` : null,
    "Only the text above is available (no video).",
  ]
    .filter(Boolean)
    .join("\n");
}
