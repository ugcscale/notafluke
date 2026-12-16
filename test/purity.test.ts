import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

function files(dir: string): string[] {
  try {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
    });
  } catch {
    return [];
  }
}

test("src/core and src/score stay pure", () => {
  const bad = [...files("src/core"), ...files("src/score")].filter((f) =>
    /from "node:|Date\.now\(|Math\.random\(|new Date\(\)/.test(readFileSync(f, "utf8")),
  );
  expect(bad).toEqual([]);
});
