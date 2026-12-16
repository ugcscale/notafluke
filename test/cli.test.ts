import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { VERSION } from "../src/core/version.ts";
import { doctor, formatDoctor } from "../src/ops/doctor.ts";
import { buildProgram } from "../src/program.ts";

test("VERSION matches package.json", () => {
  expect(VERSION).toBe(JSON.parse(readFileSync("package.json", "utf8")).version);
});

test("doctor without keys warns and never fails", () => {
  const r = doctor({ env: {}, config: {}, nodeVersion: "v22.13.0", configMode: null });
  expect(r.node.ok).toBe(true);
  expect(r.keys.SCRAPECREATORS_API_KEY).toBe("missing");
  expect(r.warnings.length).toBe(2);
  expect(formatDoctor(r)).toContain("warning:");
});

test("doctor never prints key values", () => {
  const secret = "sk-test-not-a-real-key-123";
  const r = doctor({
    env: { SCRAPECREATORS_API_KEY: secret },
    config: { keys: { OPENROUTER_API_KEY: secret } },
    nodeVersion: "v24.0.0",
    configMode: 0o644,
  });
  expect(r.keys).toEqual({ SCRAPECREATORS_API_KEY: "env", OPENROUTER_API_KEY: "config" });
  const text = formatDoctor(r) + JSON.stringify(r);
  expect(text).not.toContain(secret);
  expect(r.warnings.join(" ")).toContain("chmod 600");
});

test("old Node is flagged", () => {
  expect(doctor({ env: {}, config: {}, nodeVersion: "v22.12.0", configMode: null }).node.ok).toBe(
    false,
  );
});

test("program exposes the planned commands", () => {
  const names = buildProgram().commands.map((c) => c.name());
  expect(names).toEqual([
    "demo",
    "run",
    "score",
    "explain",
    "export",
    "init",
    "mcp",
    "seal",
    "forecast",
    "doctor",
  ]);
});
