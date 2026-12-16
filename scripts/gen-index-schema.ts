// Writes data/schema/index-0.1.0.json from the zod schema in src/index/schema.ts.
// CI fails if the committed file is out of date: npm run gen-index-schema && git diff --exit-code data/schema
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { INDEX_SCHEMA_VERSION, IndexDoc } from "../src/index/schema.ts";

const schema = {
  $id: `https://raw.githubusercontent.com/ugcscale/notafluke/main/data/schema/${INDEX_SCHEMA_VERSION}.json`,
  title: "notafluke index",
  ...z.toJSONSchema(IndexDoc, { target: "draft-2020-12" }),
};
writeFileSync(`data/schema/${INDEX_SCHEMA_VERSION}.json`, `${JSON.stringify(schema, null, 2)}\n`);
console.log(`data/schema/${INDEX_SCHEMA_VERSION}.json`);
