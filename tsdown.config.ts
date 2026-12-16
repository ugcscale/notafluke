import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { cli: "src/cli.ts", index: "src/index.ts", core: "src/core/index.ts" },
  format: "esm",
  platform: "node",
  target: "node22.13",
  dts: true,
  clean: true,
  publint: true,
  attw: { profile: "esm-only" },
});
