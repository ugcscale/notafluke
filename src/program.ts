import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { confirm, isCancel, password } from "@clack/prompts";
import { Command, Option } from "commander";
import { Budget } from "./adapters/budget.ts";
import { createHttp } from "./adapters/http.ts";
import { DEFAULT_MODEL, MODELS, type ModelId } from "./classify/models.ts";
import { estimateClassifyUsd } from "./classify/tiers.ts";
import { configMode, configPath, loadDotEnv, readConfig } from "./config.ts";
import { VERSION } from "./core/version.ts";
import { openDb } from "./db/index.ts";
import { checkPublic, isExcluded, parseExclusions } from "./index/public.ts";
import { seedsFromHooksPage } from "./index/seeds.ts";

import { DEMO, runDemo } from "./ops/demo.ts";
import { doctor, formatDoctor } from "./ops/doctor.ts";
import { issue, sealFile, verify } from "./ops/forecast.ts";
import {
  classifyRun,
  countClassifiable,
  explainFormat,
  exportDerived,
  exportDump,
  formatsForRun,
  renderFormats,
  storeDemoLabels,
} from "./ops/formats.ts";
import { keysFromEnv, privacyNotice, writeConfig } from "./ops/init.ts";
import { buildReportData, writeReport } from "./ops/report.ts";
import { defaultDbPath, estimateUsd, type RunCliOptions, runReal } from "./ops/run.ts";
import { readFile, readStdin, runScore, type ScoreCliOptions } from "./ops/score.ts";
import { latestRunId } from "./pipeline/labeled.ts";
import { renderTop } from "./render/terminal.ts";

export interface Io {
  out: (s: string) => void;
  err: (s: string) => void;
}

const defaultIo: Io = {
  out: (s) => process.stdout.write(`${s}\n`),
  err: (s) => process.stderr.write(`${s}\n`),
};

export function buildProgram(io: Io = defaultIo): Command {
  const program = new Command()
    .name("notafluke")
    .description(
      "Find TikTok app-promo videos that beat their own account's baseline, and formats that repeat on 3 or more independent accounts",
    )
    .version(VERSION);

  program
    .command("demo")
    .description("Run the pipeline on synthetic data: no keys, no network")
    .option("--json", "print ScoreResult JSON lines instead of the table")
    .option(
      "--inputs-out <file>",
      "write the ScoreInput JSON lines (score --stdin reproduces the run)",
    )
    .option("--report <dir>", "write report.html, report.md, report.json and formats.csv here")
    .option("--public", "report only the public view: aggregated patterns, ranges, no handles")
    .option("--no-cta", "leave the maintainers' link out of the HTML report")
    .action(
      async (opts: {
        json?: boolean;
        inputsOut?: string;
        report?: string;
        public?: boolean;
        cta?: boolean;
      }) => {
        const out = await runDemo();
        storeDemoLabels(out.db, DEMO.labels, DEMO.apps, DEMO.captured_at);
        if (opts.inputsOut)
          writeFileSync(opts.inputsOut, `${out.inputs.map((i) => JSON.stringify(i)).join("\n")}\n`);
        if (opts.json) for (const s of out.scored) io.out(JSON.stringify(s.result));
        else {
          io.out(renderTop(out.scored, { demo: true, labels: DEMO.labels }));
          const outliers = out.scored.filter((s) => s.result.status === "outlier").length;
          io.out(
            `\n${out.scored.length} videos scored, ${outliers} outliers, ${out.historyAccounts} account histories, US$0 (demo)`,
          );
          io.out(
            `\nFormats (demo labels, no model call)\n${renderFormats(formatsForRun(out.db, out.runId))}`,
          );
        }
        if (opts.report) {
          const data = buildReportData(out.db, out.runId, {
            demo: true,
            public: Boolean(opts.public),
            keywords: DEMO.keywords,
            market: DEMO.market,
          });
          const w = writeReport(opts.report, data, { cta: opts.cta !== false });
          io.err(`report: ${w.files[0]}`);
        }
      },
    );

  program
    .command("run")
    .description(
      "Search TikTok by keyword with your ScrapeCreators key, then score each video against its account",
    )
    .argument("[keywords...]", 'search keywords, for example "habit tracker app"')
    .option(
      "--seeds-from <file>",
      "maintainers' index mode: start from the hooks page JSON instead of a search",
    )
    .option("--since <iso>", "with --seeds-from: only rows posted after this date", "")
    .option(
      "--max-history-pages <n>",
      "with --seeds-from: keep paging an account until its listed videos show up, up to n pages",
      "5",
    )
    .addOption(new Option("--market <market>", "market").choices(["US", "MX", "BR"]).default("US"))
    .option("--max-usd <usd>", "spend cap for this run", "0.50")
    .option("--pages <n>", "search pages per keyword", "1")
    .option("--max-accounts <n>", "accounts whose history is fetched", "20")
    .option("--history-pages <n>", "profile pages per account (about 10 videos each)", "2")
    .option("--usd-per-credit <usd>", "your ScrapeCreators price per credit", "0.002")
    .option("--db <path>", "SQLite file (default ~/.notafluke/notafluke.sqlite)")
    .option("--no-classify", "score only: no OpenRouter calls and no formats")
    .addOption(
      new Option("--model <id>", "OpenRouter model for classification")
        .choices(Object.keys(MODELS))
        .default(DEFAULT_MODEL),
    )
    .option("--max-video <n>", "videos sent to the video tier at most", "10")
    .option("--report <dir>", "report folder (default ~/.notafluke/reports/<run_id>)")
    .option("--no-report", "write no report files")
    .option("--public", "report only the public view: aggregated patterns, ranges, no handles")
    .option("--no-cta", "leave the maintainers' link out of the HTML report")
    .option("--quiet", "hide the closing line about contributing scans")
    .option("--dry-run", "show the cost estimate and stop")
    .option("--yes", "skip the confirmation above US$0.25")
    .option("--json", "print ScoreResult JSON lines instead of the table")
    .option("--inputs-out <file>", "write the ScoreInput JSON lines")
    .action(async (keywords: string[], raw: Record<string, string | boolean | undefined>) => {
      loadDotEnv(process.env);
      const seeds = raw.seedsFrom
        ? seedsFromHooksPage(
            JSON.parse(readFile(String(raw.seedsFrom))),
            String(raw.since || new Date(Date.now() - 7 * 86_400_000).toISOString()),
          )
        : undefined;
      if (!seeds && keywords.length === 0) {
        io.err("run: pass at least one keyword (or --seeds-from for the maintainers' index)");
        process.exitCode = 2;
        return;
      }
      if (seeds) {
        // apps on the removal list are never scanned, so nothing of theirs is fetched or classified
        const exclusions = parseExclusions(process.env.NOTAFLUKE_EXCLUSIONS_JSON);
        const before = seeds.length;
        seeds.splice(
          0,
          seeds.length,
          ...seeds.filter((s) => !s.app || !isExcluded(s.app, exclusions)),
        );
        io.err(
          `index mode: ${seeds.length} videos from ${new Set(seeds.map((s) => s.handle)).size} accounts${before > seeds.length ? ` (${before - seeds.length} of excluded apps left out)` : ""}`,
        );
      }
      const o: RunCliOptions = {
        seeds,
        maxHistoryPages: seeds ? Number(raw.maxHistoryPages) : undefined,
        market: raw.market as RunCliOptions["market"],
        maxUsd: Number(raw.maxUsd),
        pages: Number(raw.pages),
        maxAccounts: Number(raw.maxAccounts),
        historyPages: Number(raw.historyPages),
        usdPerCredit: Number(raw.usdPerCredit),
        db: raw.db as string | undefined,
      };
      const sc = estimateUsd(keywords, o);
      const model = raw.model as ModelId;
      const maxVideo = Number(raw.maxVideo);
      const orKey = process.env.OPENROUTER_API_KEY ?? readConfig().keys?.OPENROUTER_API_KEY;
      const classify = raw.classify !== false && Boolean(orKey);
      // a search page holds about 30 videos
      const llmUsd = classify
        ? estimateClassifyUsd(
            model,
            // only the listed videos of the accounts the run will fetch get classified
            seeds
              ? (() => {
                  const kept = new Set(
                    [...new Set(seeds.map((s) => s.handle))].slice(0, o.maxAccounts),
                  );
                  return seeds.filter((s) => kept.has(s.handle)).length;
                })()
              : keywords.length * o.pages * 30,
            maxVideo,
          )
        : 0;
      const est = { calls: sc.calls, usd: sc.usd + llmUsd };
      io.err(
        `estimate: up to ${sc.calls} ScrapeCreators credits (about US$${sc.usd.toFixed(3)})${classify ? ` + classification with ${model} up to US$${llmUsd.toFixed(3)}` : ""}, total up to US$${est.usd.toFixed(3)} (cap US$${o.maxUsd.toFixed(2)})`,
      );
      if (raw.classify !== false && !orKey)
        io.err("OPENROUTER_API_KEY is missing: scores only, no formats (see notafluke doctor)");
      if (raw.dryRun) return;
      if (est.usd > o.maxUsd) {
        io.err(
          "the estimate is above --max-usd: lower --pages, --max-accounts or --history-pages, or raise --max-usd",
        );
        process.exitCode = 2;
        return;
      }
      if (est.usd > 0.25 && !raw.yes) {
        if (!process.stdin.isTTY) {
          io.err("estimate above US$0.25: pass --yes to confirm");
          process.exitCode = 2;
          return;
        }
        const ok = await confirm({ message: `Spend up to US$${est.usd.toFixed(3)}?` });
        if (ok !== true) {
          process.exitCode = 1;
          return;
        }
      }
      const key = process.env.SCRAPECREATORS_API_KEY ?? readConfig().keys?.SCRAPECREATORS_API_KEY;
      if (!key) {
        io.err(
          "SCRAPECREATORS_API_KEY is missing: set it in the environment or run notafluke doctor",
        );
        process.exitCode = 2;
        return;
      }
      const out = await runReal(keywords, o, key);
      if (raw.inputsOut)
        writeFileSync(
          String(raw.inputsOut),
          `${out.inputs.map((i) => JSON.stringify(i)).join("\n")}\n`,
        );
      let llmSpent = 0;
      if (classify && orKey) {
        const budget = new Budget(Math.max(0, o.maxUsd - out.spentUsd));
        io.err(`classifying ${countClassifiable(out)} videos with ${model}...`);
        await classifyRun(out, {
          apiKey: orKey,
          http: createHttp(),
          model,
          budget,
          maxVideoTier: maxVideo,
        });
        llmSpent = budget.spentUsd;
      }
      if (raw.json) for (const s of out.scored) io.out(JSON.stringify(s.result));
      else {
        io.out(renderTop(out.scored));
        if (classify) io.out(`\nFormats\n${renderFormats(formatsForRun(out.db, out.runId))}`);
      }
      io.err(
        `\nspent ${out.credits} credits (about US$${out.spentUsd.toFixed(3)}) + US$${llmSpent.toFixed(3)} classification; estimate US$${est.usd.toFixed(3)}; run ${out.runId}`,
      );
      if (raw.report !== false) {
        const dir =
          typeof raw.report === "string"
            ? raw.report
            : join(homedir(), ".notafluke", "reports", out.runId);
        const data = buildReportData(out.db, out.runId, {
          demo: false,
          public: Boolean(raw.public),
          keywords,
          market: o.market,
        });
        const w = writeReport(dir, data, { cta: raw.cta !== false });
        io.err(`report: ${w.files[0]}`);
      }
      if (!raw.quiet)
        io.err(
          "Want to contribute scans to the open index? https://github.com/ugcscale/notafluke/discussions",
        );
    });

  program
    .command("score")
    .description("Score videos against their account baseline (HookScore), no network")
    .option("--stdin", "read JSON lines of ScoreInput from stdin")
    .option("--input <file>", "read from a file")
    .addOption(
      new Option("--source <source>", "input format")
        .choices(["jsonl", "sheet-csv", "hooks-page"])
        .default("jsonl"),
    )
    .option("--offline", "never use the network (score never does; kept for scripts)")
    .option("--explain [id]", "explain each score, or only this video ID, in plain words")
    .option("--observed-at <iso>", "when the views were read (default: now)")
    .action(async (opts: ScoreCliOptions) => {
      if (!opts.stdin && !opts.input) {
        io.err("score: pass --stdin or --input <file>");
        process.exitCode = 2;
        return;
      }
      const text = opts.input ? readFile(opts.input) : await readStdin();
      const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
      const r = runScore(text, opts, now);
      for (const l of r.lines) io.out(l);
      for (const e of r.errors) io.err(e);
      if (r.skipped) io.err(`skipped ${r.skipped} rows without a TikTok link, date or views`);
      if (r.duplicates) io.err(`merged ${r.duplicates} rows that repeat a video already read`);
      if (r.errors.length) process.exitCode = 1;
    });

  const openRun = async (opts: { demo?: boolean; run?: string; db?: string }) => {
    if (opts.demo) {
      const out = await runDemo();
      storeDemoLabels(out.db, DEMO.labels, DEMO.apps, DEMO.captured_at);
      return { db: out.db, runId: out.runId as string | null };
    }
    const db = openDb(opts.db ?? defaultDbPath());
    return { db, runId: opts.run ?? latestRunId(db) };
  };

  program
    .command("explain")
    .description(
      "List the units of one format, their accounts and why accounts were merged (local)",
    )
    .argument("<format_id>", "for example pov_skit.pov_scenario")
    .option("--demo", "explain a format of the demo run")
    .option("--run <run_id>", "run to read (default: the latest)")
    .option("--db <path>", "SQLite file (default ~/.notafluke/notafluke.sqlite)")
    .action(async (formatId: string, opts: { demo?: boolean; run?: string; db?: string }) => {
      const { db, runId } = await openRun(opts);
      const text = runId ? explainFormat(db, runId, formatId) : null;
      if (!text) {
        io.err(`no format ${formatId} in ${runId ? `run ${runId}` : "this database"}`);
        process.exitCode = 1;
        return;
      }
      io.out(text);
    });

  program
    .command("export")
    .description("Export a run as aggregated patterns in the public index schema (no network)")
    .option("--derived", "aggregated patterns only: no IDs, handles, URLs, hooks or exact metrics")
    .option("--dump", "the maintainers' weekly index dump (same rules, provenance index)")
    .option("--days <n>", "with --dump: runs of the last n days count", "28")
    .option("--demo", "export the demo run")
    .option("--run <run_id>", "run to export (default: the latest)")
    .option("--db <path>", "SQLite file (default ~/.notafluke/notafluke.sqlite)")
    .option("--out <file>", "write to a file instead of stdout")
    .option("--dry-run", "print what would be written and write nothing")
    .action(
      async (opts: {
        derived?: boolean;
        dump?: boolean;
        days?: string;
        demo?: boolean;
        run?: string;
        db?: string;
        out?: string;
        dryRun?: boolean;
      }) => {
        if (!opts.derived && !opts.dump) {
          io.err("export: pass --derived (or --dump, the maintainers' weekly index)");
          process.exitCode = 2;
          return;
        }
        const { db, runId } = await openRun(opts);
        if (!runId) {
          io.err("no finished run in this database");
          process.exitCode = 1;
          return;
        }
        const doc = opts.dump
          ? exportDump(db, runId, process.env, Number(opts.days ?? 28))
          : exportDerived(db, runId);
        const problems = checkPublic(doc);
        if (problems.length) {
          io.err(`refused: the export failed the public guard (${problems.join(", ")})`);
          process.exitCode = 1;
          return;
        }
        const text = JSON.stringify(doc, null, 2);
        if (opts.dryRun) {
          io.err(
            `dry run: ${doc.rows.length} pattern rows${opts.out ? `, would write ${opts.out}` : ""}`,
          );
          io.out(text);
          return;
        }
        if (opts.out) {
          writeFileSync(opts.out, `${text}\n`);
          io.err(`wrote ${doc.rows.length} pattern rows to ${opts.out}`);
        } else io.out(text);
      },
    );

  program
    .command("init")
    .description(
      "Save your ScrapeCreators and OpenRouter keys to ~/.config/notafluke/config.json (0600)",
    )
    .option("--from-env", "copy the keys from the environment or .env instead of asking")
    .action(async (opts: { fromEnv?: boolean }) => {
      io.err(privacyNotice());
      let keys: ReturnType<typeof keysFromEnv>;
      if (opts.fromEnv) {
        loadDotEnv(process.env);
        keys = keysFromEnv(process.env);
      } else {
        if (!process.stdin.isTTY) {
          io.err("init asks for keys in a terminal; in scripts use notafluke init --from-env");
          process.exitCode = 2;
          return;
        }
        keys = {};
        for (const name of ["SCRAPECREATORS_API_KEY", "OPENROUTER_API_KEY"] as const) {
          const v = await password({ message: `${name} (leave empty to skip)` });
          if (isCancel(v)) {
            process.exitCode = 1;
            return;
          }
          if (v) keys[name] = v;
        }
      }
      const saved = Object.keys(keys);
      if (!saved.length) {
        io.err("no keys given: nothing written");
        process.exitCode = 1;
        return;
      }
      writeConfig(keys);
      io.err(
        `saved ${saved.join(" and ")} to ${configPath()} (readable only by you). Check with: notafluke doctor`,
      );
    });

  program
    .command("mcp")
    .description("Start the read-only MCP server on stdio (no keys needed)")
    .action(async () => {
      const { StdioServerTransport } = await import("@modelcontextprotocol/server/stdio");
      const { createMcpServer } = await import("./mcp/server.ts");
      await createMcpServer().connect(new StdioServerTransport());
    });

  program
    .command("seal")
    .description("Seal a JSON file of predictions: the SHA-256 of its canonical form (no network)")
    .argument("<file>", "JSON file, for example a forecast-0.1.0")
    .option("--ots", "also stamp the hash with OpenTimestamps (sends only a salted hash)")
    .action(async (file: string, opts: { ots?: boolean }) => {
      const { sha256 } = sealFile(file);
      io.out(`sha256 ${sha256}`);
      if (opts.ots) {
        const { stamp } = await import("./forecast/ots.ts");
        const { writeFileSync } = await import("node:fs");
        const r = await stamp(sha256);
        writeFileSync(`${file}.ots`, r.ots);
        io.out(
          `OpenTimestamps proof ${file}.ots (pending, from ${r.calendar}; run ots upgrade later)`,
        );
      }
    });

  const forecast = program
    .command("forecast")
    .description("Sealed calls on the weekly index (maintainers): issue and verify forecasts");
  forecast
    .command("issue")
    .description(
      "Issue the forecast for one weekly dump: plaintext to a private file, hash to the ledger",
    )
    .requiredOption("--dump <file>", "the week's dump (index-0.1.0)")
    .requiredOption("--out <file>", "private plaintext, kept until reveal_week")
    .option("--ledger <file>", "public ledger", "data/forecasts/ledger.json")
    .option("--dumps <dir>", "earlier public dumps", "data/snapshots")
    .option("--revealed <dir>", "revealed forecasts", "data/forecasts")
    .action((o: { dump: string; out: string; ledger: string; dumps: string; revealed: string }) => {
      const { forecast: f, entry } = issue({
        dumpFile: o.dump,
        dumpsDir: o.dumps,
        revealedDir: o.revealed,
        ledgerFile: o.ledger,
        outFile: o.out,
      });
      io.out(
        `forecast ${f.issued_week}: ${f.items.length} items, window ${f.window.join(" to ")}, reveal ${f.reveal_week}`,
      );
      io.out(`forecast_sha256 ${entry.forecast_sha256} (added to ${o.ledger})`);
    });
  forecast
    .command("verify")
    .description("Reproduce a revealed forecast's hash and score from the public dumps")
    .argument("<week>", "issued week, for example 2027-W04")
    .option("--plaintext <file>", "the revealed forecast (default data/forecasts/<week>.json)")
    .option("--ledger <file>", "public ledger", "data/forecasts/ledger.json")
    .option("--dumps <dir>", "public dumps", "data/snapshots")
    .action((week: string, o: { plaintext?: string; ledger: string; dumps: string }) => {
      const r = verify({
        plaintextFile: o.plaintext ?? `data/forecasts/${week}.json`,
        ledgerFile: o.ledger,
        dumpsDir: o.dumps,
      });
      io.out(JSON.stringify(r, null, 2));
      if (!r.hash_matches) process.exitCode = 1;
    });

  program
    .command("doctor")
    .description("Check Node, keys and config without calling any provider")
    .option("--json", "print JSON")
    .action((opts: { json?: boolean }) => {
      loadDotEnv(process.env);
      const report = doctor({
        env: process.env,
        config: readConfig(),
        nodeVersion: process.version,
        configMode: configMode(),
      });
      io.out(opts.json ? JSON.stringify(report, null, 2) : formatDoctor(report));
    });

  return program;
}
