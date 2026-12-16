// Shared schema and checks for taxonomy/*.yaml.
// Pure: no node: imports, so it can move to src/core/taxonomy.ts when the package is scaffolded.
import { z } from "zod";

const ID = /^[a-z][a-z0-9_]*$/;
const SLOT = /\[([A-ZÁÉÍÓÚÑ0-9 ]+)\]/g;

const bilingual = z.strictObject({ en: z.string().trim().min(1), es: z.string().trim().min(1) });

const formatSchema = z.strictObject({
  id: z.string().regex(ID),
  label: bilingual,
  definition: bilingual,
  signals: z.array(z.string().min(1)).min(1).optional(),
  example: z.string().min(1).optional(),
  counterexample: z.string().min(1).optional(),
  status: z.enum(["candidate", "validated", "retired"]),
});

const hookSchema = z.strictObject({
  id: z.string().regex(ID),
  label: bilingual,
  definition: bilingual,
  templates: z
    .strictObject({ en: z.array(z.string().min(1)).min(1), es: z.array(z.string().min(1)).min(1) })
    .optional(),
});

export const formatsFileSchema = z.strictObject({
  version: z.number().int().nonnegative(),
  formats: z.array(formatSchema).min(2),
});

export const hooksFileSchema = z.strictObject({
  version: z.number().int().nonnegative(),
  hooks: z.array(hookSchema).min(2),
});

// Writing rules from CLAUDE.md (rules 13, 14, 15) that apply to taxonomy text.
const BANNED = [
  { re: /https?:\/\//i, why: "URL" },
  { re: /tiktok\.com/i, why: "TikTok link" },
  { re: /(^|[\s(])@[a-z0-9_.]{2,}/i, why: "handle" },
  { re: /—/, why: "em dash" },
  { re: /\b(delve|leverage|seamless|robust|crucial)\b/i, why: "banned word" },
  { re: /not just .{1,40} but /i, why: "'not just X but Y'" },
  { re: /\p{Extended_Pictographic}/u, why: "emoji" },
  {
    re: /\b(self-improving|rl-powered|predicts virality|learns what goes viral)\b/i,
    why: "learning claim",
  },
];

// Spanish must be neutral with "tú": common voseo forms are rejected.
const VOSEO =
  /(?<!\p{L})(sos|tenés|podés|querés|sabés|hacés|decís|mirá|hacé|decí|vení|poné|fijate|probá|usá|elegí|contá)(?!\p{L})/iu;

function walkStrings(value, path, out) {
  if (typeof value === "string") out.push([path, value]);
  else if (Array.isArray(value)) {
    for (const [i, v] of value.entries()) walkStrings(v, `${path}[${i}]`, out);
  } else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) walkStrings(v, path ? `${path}.${k}` : k, out);
  return out;
}

function slots(template) {
  return [...template.matchAll(SLOT)].length;
}

/**
 * Validates one parsed taxonomy file.
 * @param {"formats" | "hooks"} kind
 * @param {unknown} data parsed YAML
 * @param {{ excludedNames?: string[], knownIds?: string[] }} [opts]
 * @returns {string[]} problems, empty when the file is valid
 */
export function checkTaxonomy(kind, data, opts = {}) {
  const schema = kind === "formats" ? formatsFileSchema : hooksFileSchema;
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => `${kind}: ${i.path.join(".") || "(root)"}: ${i.message}`);
  }
  const items = kind === "formats" ? parsed.data.formats : parsed.data.hooks;
  const problems = [];
  const ids = items.map((x) => x.id);

  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) problems.push(`${kind}: duplicate id '${id}'`);
    seen.add(id);
  }
  if (ids.filter((id) => id === "other").length !== 1 || ids.at(-1) !== "other") {
    problems.push(`${kind}: there must be exactly one 'other' and it must be last`);
  }

  for (const item of items) {
    const where = `${kind}.${item.id}`;
    if (kind === "formats" && item.id !== "other") {
      for (const field of ["signals", "example", "counterexample"]) {
        if (item[field] === undefined) problems.push(`${where}: missing ${field}`);
      }
    }
    if (kind === "formats" && item.counterexample) {
      const allIds = new Set([...ids, ...(opts.knownIds ?? [])]);
      for (const token of item.counterexample.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g) ?? []) {
        if (!allIds.has(token))
          problems.push(`${where}: counterexample names unknown id '${token}'`);
      }
    }
    if (kind === "hooks" && item.id !== "other") {
      if (!item.templates) {
        problems.push(`${where}: missing templates`);
      } else {
        const { en, es } = item.templates;
        if (en.length !== es.length)
          problems.push(`${where}: ${en.length} en templates but ${es.length} es`);
        en.forEach((t, i) => {
          if (es[i] !== undefined && slots(t) !== slots(es[i])) {
            problems.push(
              `${where}: template ${i} has ${slots(t)} slots in en and ${slots(es[i])} in es`,
            );
          }
        });
      }
    }
  }

  for (const [path, text] of walkStrings(parsed.data, "", [])) {
    for (const { re, why } of BANNED)
      if (re.test(text)) problems.push(`${kind}.${path}: ${why}: "${text}"`);
    if (path.endsWith(".es") || path.includes(".es[")) {
      if (VOSEO.test(text))
        problems.push(`${kind}.${path}: voseo, use neutral Spanish with "tú": "${text}"`);
    }
    for (const name of opts.excludedNames ?? []) {
      const n = name.trim().toLowerCase();
      if (n.length >= 3 && text.toLowerCase().includes(n))
        problems.push(`${kind}.${path}: names an excluded app`);
    }
  }
  return problems;
}
