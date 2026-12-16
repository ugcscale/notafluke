import { TAXONOMY } from "../classify/schema.ts";

export interface BriefInput {
  format_id: string;
  product?: string;
  audience?: string;
  language?: "en" | "es";
}

const T = {
  en: {
    title: "Creator brief",
    format: "Format",
    hook: "Hook (first 3 seconds)",
    patterns: "Patterns to adapt, never copy word for word",
    product: "Product",
    audience: "Audience",
    signals: "What makes it this format",
    notThis: "Not this",
    rules: "Rules",
    rulesList: [
      "Film it from scratch on your own account; do not reuse anyone's video or audio file.",
      "Turn on the paid partnership or branded content label and say it is an ad.",
      "Show the app as it really works; no fake results.",
      "Keep the first 3 seconds on the hook; the app can come later.",
    ],
    unset: "(to fill in)",
  },
  es: {
    title: "Brief para creadores",
    format: "Formato",
    hook: "Hook (primeros 3 segundos)",
    patterns: "Patrones para adaptar, nunca para copiar textual",
    product: "Producto",
    audience: "Público",
    signals: "Qué lo hace este formato",
    notThis: "No es esto",
    rules: "Reglas",
    rulesList: [
      "Filmarlo desde cero en la cuenta propia; no reutilizar el video ni el audio de nadie.",
      "Activar la etiqueta de colaboración pagada o contenido de marca y decir que es publicidad.",
      "Mostrar la app como funciona de verdad; sin resultados falsos.",
      "Dedicar los primeros 3 segundos al hook; la app puede aparecer después.",
    ],
    unset: "(a completar)",
  },
} as const;

/** A neutral brief built only from the taxonomy: no data from any scan, no CTA. */
export function draftBrief(input: BriefInput): string | null {
  const [formatKey, hookKey] = input.format_id.split(".");
  const f = TAXONOMY.formats.find((x) => x.id === formatKey);
  const h = TAXONOMY.hooks.find((x) => x.id === hookKey);
  if (!f || !h) return null;
  const lang = input.language ?? "en";
  const t = T[lang];
  const fl = lang === "es" ? f.es : { label: f.label, definition: f.definition };
  const hl =
    lang === "es" ? h.es : { label: h.label, definition: h.definition, templates: h.templates };
  const lines = [
    `# ${t.title}: ${fl.label} + ${hl.label}`,
    "",
    `${t.product}: ${input.product?.trim() || t.unset}`,
    `${t.audience}: ${input.audience?.trim() || t.unset}`,
    "",
    `## ${t.format}`,
    fl.definition,
  ];
  if (lang === "en" && f.signals.length)
    lines.push("", `${t.signals}:`, ...f.signals.map((s) => `- ${s}`));
  if (lang === "en" && f.counterexample) lines.push("", `${t.notThis}: ${f.counterexample}`);
  lines.push("", `## ${t.hook}`, hl.definition);
  if (hl.templates.length) lines.push("", `${t.patterns}:`, ...hl.templates.map((s) => `- ${s}`));
  lines.push("", `## ${t.rules}`, ...t.rulesList.map((s) => `- ${s}`));
  return lines.join("\n");
}
