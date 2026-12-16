// Proves the lint rule that keeps src/core and src/score pure: a node: import there must fail.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

const dir = "src/score";
const created = !existsSync(dir);
const file = `${dir}/__lint_guard.ts`;
mkdirSync(dir, { recursive: true });
writeFileSync(file, 'import { readFileSync } from "node:fs";\nexport const x = readFileSync;\n');
try {
  const biome = "node_modules/@biomejs/biome/bin/biome";
  const r = spawnSync(process.execPath, [biome, "lint", file], { encoding: "utf8" });
  if (r.status === 0) {
    console.error("lint guard: a node: import in src/score passed lint");
    process.exit(1);
  }
  console.log("lint guard: ok (node: imports fail in src/score)");
} finally {
  rmSync(file, { force: true });
  if (created) rmSync(dir, { recursive: true, force: true });
}
