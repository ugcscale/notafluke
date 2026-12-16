import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import { checkTaxonomy } from "../scripts/taxonomy-schema.mjs";

const load = (f) => parse(readFileSync(new URL(`../taxonomy/${f}`, import.meta.url), "utf8"));
const clone = (x) => structuredClone(x);

test("the committed taxonomy passes", () => {
  assert.deepEqual(checkTaxonomy("formats", load("formats.yaml")), []);
  assert.deepEqual(checkTaxonomy("hooks", load("hooks.yaml")), []);
});

test("duplicate ids fail", () => {
  const f = clone(load("formats.yaml"));
  f.formats.splice(1, 0, clone(f.formats[0]));
  assert.match(checkTaxonomy("formats", f).join("\n"), /duplicate id/);
});

test("'other' must exist once and be last", () => {
  const f = clone(load("formats.yaml"));
  f.formats.push(f.formats.shift());
  assert.match(checkTaxonomy("formats", f).join("\n"), /'other'/);
});

test("a missing es label fails the schema", () => {
  const h = clone(load("hooks.yaml"));
  delete h.hooks[0].label.es;
  assert.match(checkTaxonomy("hooks", h).join("\n"), /label\.es/);
});

test("unknown fields fail the schema", () => {
  const h = clone(load("hooks.yaml"));
  h.hooks[0].handle = "x";
  assert.notDeepEqual(checkTaxonomy("hooks", h), []);
});

test("en/es template count and slot parity", () => {
  const h = clone(load("hooks.yaml"));
  h.hooks[0].templates.es.pop();
  assert.match(checkTaxonomy("hooks", h).join("\n"), /en templates but/);
  const h2 = clone(load("hooks.yaml"));
  h2.hooks[0].templates.es[0] = "Odio todo";
  assert.match(checkTaxonomy("hooks", h2).join("\n"), /slots in en/);
});

test("counterexamples must name existing ids", () => {
  const f = clone(load("formats.yaml"));
  f.formats[0].counterexample = "That is a made_up_format";
  assert.match(checkTaxonomy("formats", f).join("\n"), /unknown id 'made_up_format'/);
});

test("formats other than 'other' need signals, example and counterexample", () => {
  const f = clone(load("formats.yaml"));
  delete f.formats[0].example;
  assert.match(checkTaxonomy("formats", f).join("\n"), /missing example/);
});

test("writing rules: URLs, handles, em dashes, banned words, emojis, learning claims", () => {
  const cases = [
    "see https://example.com",
    "like @someone did",
    "a pause — then",
    "leverage the trend",
    "it works \u{1F525}",
    "a self-improving format",
  ];
  for (const text of cases) {
    const f = clone(load("formats.yaml"));
    f.formats[0].example = text;
    assert.notDeepEqual(checkTaxonomy("formats", f), [], text);
  }
});

test("Spanish must be neutral, not voseo", () => {
  const h = clone(load("hooks.yaml"));
  h.hooks[0].templates.es[0] = "Mirá cómo odio [TAREA]";
  assert.match(checkTaxonomy("hooks", h).join("\n"), /voseo/);
});

test("excluded app names fail without being printed", () => {
  const f = clone(load("formats.yaml"));
  f.formats[0].example = "A video for Acmetracker shows the result";
  const problems = checkTaxonomy("formats", f, { excludedNames: ["acmetracker"] });
  assert.match(problems.join("\n"), /excluded app/);
  assert.doesNotMatch(problems.join("\n"), /acmetracker/i);
});
