// Starts the built CLI as an MCP server over stdio and calls every tool with the official client.
// Run after `npm run build`: node scripts/mcp-smoke.mjs
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const bin = new URL("../dist/cli.mjs", import.meta.url);
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [bin.pathname.replace(/^\/([A-Za-z]:)/, "$1"), "mcp"],
  env: {
    PATH: process.env.PATH ?? "",
    NOTAFLUKE_DB: ":memory:",
    NOTAFLUKE_INDEX_URL: "http://127.0.0.1:9/none.json",
  },
  stderr: "pipe",
});
const client = new Client({ name: "notafluke-smoke", version: "0.0.0" });
await client.connect(transport);
const { tools } = await client.listTools();
console.log(`tools: ${tools.map((t) => t.name).join(", ")}`);
if (tools.length !== 5) throw new Error("expected 5 tools");
const calls = {
  notafluke_list_tiktok_formats: {},
  notafluke_get_format: { format_id: "pov_skit.pov_scenario" },
  notafluke_search_ugc_playbook: { query: "green screen" },
  notafluke_estimate_scan_cost: { keywords: ["habit tracker app"] },
  notafluke_draft_creator_brief: { format_id: "pov_skit.pov_scenario" },
};
for (const [name, args] of Object.entries(calls)) {
  const r = await client.callTool({ name, arguments: args });
  const text = JSON.stringify(r);
  if (r.isError) throw new Error(`${name} failed: ${text.slice(0, 300)}`);
  if (/(?<!notafluke\.)ugcscale\.app|ugcraid|utm_/i.test(text))
    throw new Error(`${name} output has a CTA`);
  console.log(`${name}: ok (${text.length} chars)`);
}
await client.close();
