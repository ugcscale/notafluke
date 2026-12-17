import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCtaUrl } from "../src/core/cta.ts";
import { DEMO, runDemo } from "../src/ops/demo.ts";
import { storeDemoLabels } from "../src/ops/formats.ts";
import { buildReportData, writeReport } from "../src/ops/report.ts";
import { buildProgram } from "../src/program.ts";
import { draftBrief } from "../src/render/brief.ts";
import { REPORT_SCHEMA_VERSION, type ReportData, renderHtml } from "../src/render/report.ts";

async function demoData(pub = false): Promise<ReportData> {
  const out = await runDemo();
  storeDemoLabels(out.db, DEMO.labels, DEMO.apps, DEMO.captured_at);
  return buildReportData(out.db, out.runId, {
    demo: true,
    public: pub,
    keywords: DEMO.keywords,
    market: DEMO.market,
  });
}

const read = (dir: string) =>
  Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), "utf8")]));

describe("report files", () => {
  it("writes HTML under 1.5 MB with one CTA, and Markdown, JSON and CSV without it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nf-report-"));
    const w = writeReport(dir, await demoData(), { cta: true });
    expect(statSync(join(dir, "report.html")).size).toBeLessThan(1.5 * 1024 * 1024);
    expect(w.htmlBytes).toBeLessThan(1.5 * 1024 * 1024);
    const f = read(dir);
    expect(Object.keys(f).sort()).toEqual([
      "formats.csv",
      "report.html",
      "report.json",
      "report.md",
    ]);
    expect(f["report.html"]?.match(/href="https:\/\/ugcscale\.app/g)).toHaveLength(1);
    for (const name of ["report.md", "report.json", "formats.csv"])
      expect(f[name]).not.toMatch(/ugcscale|ugcraid|utm_/i);
    expect(f["report.html"]).not.toMatch(
      /https?:\/\/(?!ugcscale\.app\/how-it-works\?utm_source=notafluke&amp;utm_medium=report|www\.tiktok\.com(\/player\/v1\/|;))/,
    );
    expect(JSON.parse(f["report.json"] as string).schema_version).toBe(REPORT_SCHEMA_VERSION);
    expect(f["formats.csv"]?.split("\n")[0]).toBe(
      "format_id,status,hits,units,apps,markets,categories,paid_disclosure,evidence",
    );
  });

  it("with --no-cta the word ugcscale is nowhere in the output", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nf-report-"));
    writeReport(dir, await demoData(), { cta: false });
    for (const text of Object.values(read(dir)))
      expect(text.toLowerCase()).not.toContain("ugcscale");
  });

  it("the public report has no handles, video IDs or exact counts", async () => {
    const d = await demoData(true);
    const html = renderHtml(d, { cta: false });
    expect(d.top).toEqual([]);
    expect(d.formats.every((f) => f.examples.length === 0 && f.hits === null)).toBe(true);
    expect(html).not.toMatch(/nf_demo_|\d{15,}|class="facade"/);
    expect(html).toContain("Public view");
  });

  it("escapes everything that came from data and loads the TikTok player only on click", async () => {
    const d = await demoData();
    const f = d.formats[0];
    if (!f) throw new Error("demo has formats");
    f.examples = [
      {
        video_id: "7100642235000000001",
        handle: '<img src=x onerror="alert(1)">',
        app: "<script>x</script>",
        views: 1,
        multiple: 2,
      },
    ];
    const html = renderHtml({ ...d, demo: false }, { cta: false });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script>x</script>");
    expect(html).toContain('data-id="7100642235000000001"');
    expect(html).not.toContain("<iframe");
    expect(html).toContain("Content-Security-Policy");
  });
});

describe("CTA and brief", () => {
  it("builds the link with lowercase UTMs", () => {
    const u = new URL(buildCtaUrl("report", "Run Report", "POV_skit.pov_scenario"));
    expect(u.origin + u.pathname).toBe("https://ugcscale.app/how-it-works");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      utm_source: "notafluke",
      utm_medium: "report",
      utm_campaign: "run-report",
      utm_content: "pov_skit.pov_scenario",
    });
  });

  it("drafts a neutral brief in English and Spanish from the taxonomy only", () => {
    const en = draftBrief({
      format_id: "pov_skit.pov_scenario",
      product: "a sleep app",
      language: "en",
    });
    const es = draftBrief({ format_id: "pov_skit.pov_scenario", language: "es" });
    expect(en).toContain("Product: a sleep app");
    expect(en).toMatch(/paid partnership/);
    expect(es).toContain("Brief para creadores");
    expect(es).toContain("(a completar)");
    for (const b of [en, es]) expect(b).not.toMatch(/ugcscale|ugc raid|—/i);
    expect(draftBrief({ format_id: "nope.none" })).toBeNull();
  });
});

describe("terminal", () => {
  it("demo output has no CTA", async () => {
    const out: string[] = [];
    await buildProgram({ out: (s) => out.push(s), err: (s) => out.push(s) }).parseAsync(["demo"], {
      from: "user",
    });
    expect(out.join("\n")).not.toMatch(/ugcscale|ugcraid|utm_/i);
  });
});
