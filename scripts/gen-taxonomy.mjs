// Writes src/generated/taxonomy.json from taxonomy/*.yaml so the CLI bundles one source of truth.
// CI runs it and fails if the committed file differs.
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";

const load = (f) => parse(readFileSync(new URL(`../taxonomy/${f}`, import.meta.url), "utf8"));
const formats = load("formats.yaml").formats.map((f) => ({
  id: f.id,
  label: f.label.en,
  definition: f.definition.en,
  signals: f.signals ?? [],
  counterexample: f.counterexample ?? null,
  example: f.example ?? null,
  es: { label: f.label.es, definition: f.definition.es },
}));
const hooks = load("hooks.yaml").hooks.map((h) => ({
  id: h.id,
  label: h.label.en,
  definition: h.definition.en,
  templates: h.templates?.en ?? [],
  es: { label: h.label.es, definition: h.definition.es, templates: h.templates?.es ?? [] },
}));
writeFileSync(
  new URL("../src/generated/taxonomy.json", import.meta.url),
  `${JSON.stringify({ formats, hooks }, null, 2)}\n`,
);
console.log(`taxonomy.json: ${formats.length} formats, ${hooks.length} hook types`);
