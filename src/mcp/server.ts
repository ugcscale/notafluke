import { existsSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { DEFAULT_USD_PER_CREDIT } from "../adapters/scrapecreators.ts";
import { DEFAULT_MODEL } from "../classify/models.ts";
import { TAXONOMY } from "../classify/schema.ts";
import { estimateClassifyUsd } from "../classify/tiers.ts";
import { evidenceLine, type FormatCluster } from "../cluster/formats.ts";
import { VERSION } from "../core/version.ts";
import { openDb } from "../db/index.ts";
import DISCOVERY from "../generated/discovery.json" with { type: "json" };
import { IndexDoc, type PatternRow } from "../index/schema.ts";
import { formatsForRun } from "../ops/formats.ts";
import { defaultDbPath } from "../ops/run.ts";
import { latestRunId } from "../pipeline/labeled.ts";
import { draftBrief } from "../render/brief.ts";
import { formatPage, PLAYBOOK_LICENSE, playbookPages } from "./playbook.ts";

/** Server instructions and tool descriptions: generated from docs/spec/discovery.md. */
export const INSTRUCTIONS: string = DISCOVERY.instructions;

const TITLES = {
  notafluke_list_tiktok_formats: "List TikTok formats",
  notafluke_get_format: "Get a TikTok format",
  notafluke_search_ugc_playbook: "Search the UGC playbook",
  notafluke_estimate_scan_cost: "Estimate a scan's cost",
  notafluke_draft_creator_brief: "Draft a creator brief",
} as const;

export const TOOLS = Object.fromEntries(
  Object.entries(TITLES).map(([name, title]) => [
    name,
    { title, description: (DISCOVERY.tools as Record<string, string>)[name] as string },
  ]),
) as Record<keyof typeof TITLES, { title: string; description: string }>;

export const DEFAULT_INDEX_URL =
  "https://raw.githubusercontent.com/ugcscale/notafluke/main/data/latest.json";
const REPO = "https://github.com/ugcscale/notafluke";
const PAGE = 10;

export interface McpDeps {
  /** Reads the public index; injected in tests. */
  fetchIndex?: () => Promise<IndexDoc>;
  /** Local scans database; default ~/.notafluke/notafluke.sqlite or NOTAFLUKE_DB. */
  dbPath?: string;
  env?: NodeJS.ProcessEnv;
}

interface Summary {
  format_id: string;
  title: string;
  status: string;
  evidence: string;
  apps: number;
  markets: string[];
  categories: string[];
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true } as const;

function titleOf(formatId: string): string {
  const [f, h] = formatId.split(".");
  const fl = TAXONOMY.formats.find((x) => x.id === f)?.label ?? f;
  const hl = TAXONOMY.hooks.find((x) => x.id === h)?.label ?? h;
  return `${fl} + ${hl}`;
}

const fromRow = (r: PatternRow): Summary => ({
  format_id: r.format_id,
  title: titleOf(r.format_id),
  status: r.status,
  evidence: `${r.units_bucket} units with an outlier of ${r.tried_bucket} that posted it, ${r.apps} apps (week ${r.week})`,
  apps: r.apps,
  markets: [r.market],
  categories: r.app_categories,
});

const fromCluster = (c: FormatCluster): Summary => ({
  format_id: c.format_id,
  title: titleOf(c.format_id),
  status: c.status,
  evidence: evidenceLine(c),
  apps: c.hit_apps,
  markets: c.markets,
  categories: c.categories,
});

function ok(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data as Record<string, unknown>,
  };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function tokens(s: string): string[] {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1);
}

interface Passage {
  title: string;
  text: string;
  url: string;
}

function playbookCorpus(lang: "en" | "es"): Passage[] {
  const f = TAXONOMY.formats.map((x) => ({
    title: lang === "es" ? x.es.label : x.label,
    text:
      lang === "es"
        ? x.es.definition
        : [x.definition, ...x.signals, x.counterexample ?? ""].join(". "),
    url: `${REPO}/blob/main/taxonomy/formats.yaml`,
  }));
  const h = TAXONOMY.hooks.map((x) => ({
    title: lang === "es" ? x.es.label : x.label,
    text: [
      lang === "es" ? x.es.definition : x.definition,
      ...(lang === "es" ? x.es.templates : x.templates),
    ].join(". "),
    url: `${REPO}/blob/main/taxonomy/hooks.yaml`,
  }));
  // the playbook pages that have text, split by section so passages stay short
  const pages = playbookPages()
    .filter((p) => p.lang === lang && p.slug !== "index")
    .flatMap((p) =>
      p.md
        .split(/\n(?=## )/)
        .map((sec) => ({
          title: `${p.title}${/^## (.*)/.exec(sec)?.[1] ? `: ${/^## (.*)/.exec(sec)?.[1]}` : ""}`,
          text: sec.replace(/^## .*\n?/, "").trim(),
          url: p.url,
        }))
        .filter((x) => x.text.length > 40),
    );
  return [...f, ...h, ...pages];
}

export function createMcpServer(deps: McpDeps = {}): McpServer {
  const env = deps.env ?? process.env;
  const indexUrl = env.NOTAFLUKE_INDEX_URL ?? DEFAULT_INDEX_URL;
  let indexCache: Promise<IndexDoc> | null = null;
  const loadIndex = () => {
    indexCache ??= (
      deps.fetchIndex ??
      (async () => {
        const r = await fetch(indexUrl, { signal: AbortSignal.timeout(15_000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return IndexDoc.parse(await r.json());
      })
    )().catch((e: unknown) => {
      indexCache = null;
      throw e;
    });
    return indexCache;
  };
  const local = () => {
    const path = deps.dbPath ?? env.NOTAFLUKE_DB ?? defaultDbPath();
    if (path !== ":memory:" && !existsSync(path)) return null;
    const db = openDb(path);
    const runId = latestRunId(db);
    return runId ? formatsForRun(db, runId) : null;
  };

  const server = new McpServer(
    { name: "notafluke", version: VERSION },
    { instructions: INSTRUCTIONS },
  );

  server.registerTool(
    "notafluke_list_tiktok_formats",
    {
      ...TOOLS.notafluke_list_tiktok_formats,
      inputSchema: z.object({
        source: z
          .enum(["index", "local"])
          .default("index")
          .describe("index: the public weekly index; local: the user's own scans"),
        market: z.enum(["US", "MX", "BR"]).optional(),
        category: z
          .string()
          .optional()
          .describe("app category, for example productivity or health_fitness"),
        status: z.enum(["validated", "single_app", "candidate"]).optional(),
        cursor: z.string().optional(),
      }),
      annotations: { ...READ_ONLY, openWorldHint: true },
    },
    async (a) => {
      let all: Summary[];
      let note: string;
      if (a.source === "local") {
        const r = local();
        if (!r)
          return ok({
            formats: [],
            next_cursor: null,
            note: "No local scans yet. Run `npx notafluke demo` or `npx notafluke run <keywords>` first.",
          });
        all = r.clusters.map(fromCluster);
        note = "Local scans: the user's own data.";
      } else {
        try {
          const doc = await loadIndex();
          all = doc.rows.map(fromRow);
          note = `Public index ${doc.week}, CC BY 4.0. Rows have no handles or video links.`;
        } catch {
          return ok({
            formats: [],
            next_cursor: null,
            note: "The public index is not available right now. Try source: local, or `npx notafluke demo`.",
          });
        }
      }
      const filtered = all.filter(
        (s) =>
          (!a.market ||
            s.markets.includes(a.market) ||
            (a.market !== "US" && s.markets.includes("LATAM"))) &&
          (!a.category || s.categories.includes(a.category)) &&
          (!a.status || s.status === a.status),
      );
      const start = Number(a.cursor ?? 0) || 0;
      const page = filtered.slice(start, start + PAGE);
      return ok({
        formats: page,
        total: filtered.length,
        next_cursor: start + PAGE < filtered.length ? String(start + PAGE) : null,
        note,
      });
    },
  );

  server.registerTool(
    "notafluke_get_format",
    {
      ...TOOLS.notafluke_get_format,
      inputSchema: z.object({
        format_id: z.string().describe("for example pov_skit.pov_scenario"),
      }),
      annotations: { ...READ_ONLY, openWorldHint: true },
    },
    async ({ format_id }) => {
      const [fId, hId] = format_id.split(".");
      const f = TAXONOMY.formats.find((x) => x.id === fId);
      const h = TAXONOMY.hooks.find((x) => x.id === hId);
      if (!f || !h)
        return fail(
          `Unknown format_id ${format_id}. Use notafluke_list_tiktok_formats to get valid ids.`,
        );
      let indexEvidence: Summary[] = [];
      try {
        indexEvidence = (await loadIndex()).rows
          .filter((r) => r.format_id === format_id)
          .map(fromRow);
      } catch {
        // the index may be unavailable; local evidence and the taxonomy still answer
      }
      const lc = local()?.clusters.find((c) => c.format_id === format_id);
      const page = formatPage(f.id);
      return ok({
        format_id,
        title: titleOf(format_id),
        format: {
          id: f.id,
          definition: f.definition,
          signals: f.signals,
          not_this: f.counterexample,
        },
        hook: { id: h.id, definition: h.definition, patterns: h.templates },
        example_in_words: f.example,
        evidence: {
          index: indexEvidence,
          local: lc
            ? {
                ...fromCluster(lc),
                merged_accounts: lc.merges.map((m) => ({
                  reason: m.reason,
                  accounts: m.a === m.b ? [m.a] : [m.a, m.b],
                })),
              }
            : null,
        },
        playbook_md: page?.md ?? null,
        canonical_url: page?.url ?? `${REPO}/blob/main/taxonomy/formats.yaml`,
        license: PLAYBOOK_LICENSE,
      });
    },
  );

  server.registerTool(
    "notafluke_search_ugc_playbook",
    {
      ...TOOLS.notafluke_search_ugc_playbook,
      inputSchema: z.object({
        query: z.string().min(1),
        lang: z.enum(["en", "es"]).default("en"),
        limit: z.number().int().min(1).max(5).default(5),
      }),
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    async ({ query, lang, limit }) => {
      const q = new Set(tokens(query));
      const scored = playbookCorpus(lang)
        .map((p) => {
          const t = tokens(`${p.title} ${p.text}`);
          return { p, s: t.filter((x) => q.has(x)).length / Math.sqrt(t.length + 1) };
        })
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || (a.p.title < b.p.title ? -1 : 1))
        .slice(0, limit);
      return ok({
        passages: scored.map(({ p }) => p),
        note: "Passages come from the format and hook taxonomy and the notafluke playbook (CC BY 4.0).",
      });
    },
  );

  server.registerTool(
    "notafluke_estimate_scan_cost",
    {
      ...TOOLS.notafluke_estimate_scan_cost,
      inputSchema: z.object({
        keywords: z.array(z.string().min(1)).min(1).max(20),
        days: z.number().int().min(1).max(180).default(30),
        max_videos: z.number().int().min(10).max(1000).default(60),
      }),
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    async ({ keywords, days, max_videos }) => {
      const pages = Math.max(1, Math.min(5, Math.ceil(max_videos / 30 / keywords.length)));
      const searchCredits = keywords.length * pages;
      const historyCredits = 20 * 2;
      const scUsd = (searchCredits + historyCredits) * DEFAULT_USD_PER_CREDIT;
      const llmUsd = estimateClassifyUsd(DEFAULT_MODEL, keywords.length * pages * 30, 10);
      return ok({
        usd_total_upper_bound: Number((scUsd + llmUsd).toFixed(3)),
        breakdown: {
          scrapecreators_credits: searchCredits + historyCredits,
          scrapecreators_usd: Number(scUsd.toFixed(3)),
          classification_usd: Number(llmUsd.toFixed(3)),
        },
        assumptions: [
          `${pages} search page(s) per keyword, about 30 videos each`,
          "history of up to 20 accounts, 2 profile pages each",
          `US$${DEFAULT_USD_PER_CREDIT} per ScrapeCreators credit; classification with ${DEFAULT_MODEL}, video tier for up to 10 videos`,
          `days back (${days}) does not change the cost; scans search the last month`,
        ],
        command: `npx -y notafluke@${VERSION} run ${keywords.map((k) => JSON.stringify(k)).join(" ")} --pages ${pages} --dry-run`,
      });
    },
  );

  server.registerTool(
    "notafluke_draft_creator_brief",
    {
      ...TOOLS.notafluke_draft_creator_brief,
      inputSchema: z.object({
        format_id: z.string(),
        product: z.string().max(200).optional(),
        audience: z.string().max(200).optional(),
        language: z.enum(["en", "es"]).default("en"),
      }),
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    async (a) => {
      const brief = draftBrief(a);
      if (!brief)
        return fail(
          `Unknown format_id ${a.format_id}. Use notafluke_list_tiktok_formats to get valid ids.`,
        );
      return ok({ format_id: a.format_id, language: a.language, brief });
    },
  );

  return server;
}
