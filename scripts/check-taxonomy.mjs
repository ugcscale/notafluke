#!/usr/bin/env node
// Checks taxonomy/formats.yaml and taxonomy/hooks.yaml. Exit 0 when valid, 1 when not.
// Optional: NOTAFLUKE_EXCLUSIONS_JSON (a JSON array of app names, or of objects with `app` and `aliases`)
// fails the check if any excluded name appears. The names are never printed.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { checkTaxonomy } from "./taxonomy-schema.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function excludedNames() {
  const raw = process.env.NOTAFLUKE_EXCLUSIONS_JSON;
  if (!raw) return [];
  const list = JSON.parse(raw);
  return list
    .flatMap((e) => (typeof e === "string" ? [e] : [e.app, ...(e.aliases ?? [])]))
    .filter(Boolean);
}

const excluded = excludedNames();
const formats = parse(readFileSync(join(root, "taxonomy/formats.yaml"), "utf8"));
const hooks = parse(readFileSync(join(root, "taxonomy/hooks.yaml"), "utf8"));

const problems = [
  ...checkTaxonomy("formats", formats, { excludedNames: excluded }),
  ...checkTaxonomy("hooks", hooks, { excludedNames: excluded }),
];

if (problems.length) {
  for (const p of problems) console.error(`✗ ${p}`);
  console.error(`\ncheck-taxonomy: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-taxonomy: ok (${formats.formats.length} formats, ${hooks.hooks.length} hook types` +
    `${excluded.length ? `, ${excluded.length} excluded names checked` : ""})`,
);
