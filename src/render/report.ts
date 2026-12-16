import { buildCtaUrl } from "../core/cta.ts";

export const REPORT_SCHEMA_VERSION = "report-0.1.0";

export interface ReportExample {
  video_id: string;
  handle: string | null;
  app: string;
  views: number;
  multiple: number | null;
}

export interface ReportFormat {
  format_id: string;
  title: string;
  definition: string;
  status: "validated" | "single_app" | "candidate";
  evidence: string;
  hits: number | null;
  units: number | null;
  apps: number;
  markets: string[];
  categories: string[];
  paid_disclosure: boolean;
  /** Local reports only; empty in public reports. */
  examples: ReportExample[];
  brief: string;
}

export interface ReportVideo {
  video_id: string;
  handle: string | null;
  views: number;
  multiple: number;
  hookscore: number;
  status: string;
  previous_videos: number;
  format_id: string | null;
}

export interface ReportData {
  schema_version: typeof REPORT_SCHEMA_VERSION;
  run_id: string;
  generated_at: string;
  demo: boolean;
  public: boolean;
  market: string | null;
  keywords: string[];
  scorer_version: string;
  model: string;
  prompt_version: string;
  counts: {
    scored: number;
    outliers: number;
    classified_promos: number;
    validated_formats: number;
  };
  formats: ReportFormat[];
  /** Local reports only. */
  top: ReportVideo[];
}

export interface RenderOptions {
  cta: boolean;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );

const compact = (n: number) =>
  n >= 1e6
    ? `${(n / 1e6).toFixed(1)}M`
    : n >= 1e4
      ? `${Math.round(n / 1e3)}k`
      : n >= 1e3
        ? `${(n / 1e3).toFixed(1)}k`
        : String(n);
const lift = (m: number | null) =>
  m === null ? "-" : `${m >= 10 ? Math.round(m) : m.toFixed(1)}x`;
const STATUS = {
  validated: "Validated",
  single_app: "Single app",
  candidate: "Candidate",
} as const;
const isTikTokId = (id: string) => /^\d{15,25}$/.test(id);

function footer(d: ReportData, o: RenderOptions): string {
  if (!o.cta) return "";
  const url = buildCtaUrl("report", d.demo ? "demo" : "run-report", d.formats[0]?.format_id);
  return `<footer class="cta"><p>Maintained by UGC Scale. Want this format filmed by real creators at scale? <a href="${esc(url)}" rel="noopener">ugcscale.app</a>. Smaller budget: UGC Raid.</p></footer>`;
}

function exampleHtml(e: ReportExample, demo: boolean): string {
  const who = e.handle ? `@${esc(e.handle)}` : esc(e.video_id);
  const meta = `${who} · ${esc(e.app)} · ${compact(e.views)} views · ${lift(e.multiple)} normal`;
  const player =
    !demo && isTikTokId(e.video_id)
      ? `<button class="facade" data-id="${esc(e.video_id)}">Load the TikTok player</button>`
      : `<span class="muted">${demo ? "demo video: no player" : ""}</span>`;
  return `<li><div>${meta}</div>${player}</li>`;
}

function formatHtml(f: ReportFormat, i: number, demo: boolean): string {
  const ex = f.examples.length
    ? `<ul class="examples">${f.examples.map((e) => exampleHtml(e, demo)).join("")}</ul>`
    : "";
  return `<section class="format ${f.status}">
<h3><span class="badge">${STATUS[f.status]}</span> ${esc(f.title)} <code>${esc(f.format_id)}</code></h3>
<p>${esc(f.definition)}</p>
<p class="evidence">${esc(f.evidence)} · markets: ${esc(f.markets.join(", ") || "-")}${f.paid_disclosure ? " · some videos declare a paid partnership" : ""}</p>
${ex}
<details><summary>Creator brief</summary><textarea id="brief-${i}" readonly rows="14">${esc(f.brief)}</textarea>
<button class="copy" data-target="brief-${i}">Copy brief</button></details>
</section>`;
}

function topHtml(d: ReportData): string {
  if (!d.top.length) return "";
  const rows = d.top
    .map(
      (v, i) =>
        `<tr><td>${i + 1}</td><td>${v.handle ? `@${esc(v.handle)}` : esc(v.video_id)}</td><td>${compact(v.views)}</td><td>${lift(v.multiple)}</td><td>${v.hookscore.toFixed(2)}</td><td>${esc(v.status)}</td><td>${v.previous_videos}</td><td>${esc(v.format_id ?? "-")}</td></tr>`,
    )
    .join("");
  return `<h2>Top videos by HookScore</h2><table><thead><tr><th>#</th><th>account</th><th>views</th><th>vs normal</th><th>HookScore</th><th>status</th><th>previous videos</th><th>format</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const CSS = `body{font:15px/1.5 system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem;color:#1a1a1a}
h1{font-size:1.6rem}code{font-size:.85em;color:#555}.muted{color:#777}.demo{background:#fff4d6;padding:.5rem 1rem;border-radius:6px}
.format{border:1px solid #ddd;border-radius:8px;padding:.5rem 1rem;margin:1rem 0}.format.validated{border-color:#2d7a46}
.badge{font-size:.75rem;text-transform:uppercase;letter-spacing:.04em;background:#eee;border-radius:4px;padding:.1rem .4rem}
.validated .badge{background:#d9f2e1}.evidence{color:#444}.examples li{margin:.4rem 0}
textarea{width:100%;font:13px/1.4 ui-monospace,monospace}table{border-collapse:collapse;width:100%;font-size:14px}
td,th{border-bottom:1px solid #eee;padding:.3rem;text-align:left}.cta{margin-top:3rem;border-top:1px solid #ddd;padding-top:1rem;color:#444}
iframe{width:325px;height:575px;border:0}button{cursor:pointer}`;

const JS = `document.addEventListener("click",function(e){var b=e.target;if(!(b instanceof HTMLElement))return;
if(b.classList.contains("facade")){var id=b.getAttribute("data-id");if(!/^\\d{15,25}$/.test(id||""))return;var f=document.createElement("iframe");
f.src="https://www.tiktok.com/player/v1/"+id+"?autoplay=0";f.setAttribute("allow","fullscreen");f.setAttribute("title","TikTok player");b.replaceWith(f);}
if(b.classList.contains("copy")){var t=document.getElementById(b.getAttribute("data-target")||"");if(!t)return;
var done=function(){b.textContent="Copied";};if(navigator.clipboard){navigator.clipboard.writeText(t.value).then(done,function(){t.select();document.execCommand("copy");done();});}else{t.select();document.execCommand("copy");done();}}});`;

export function renderHtml(d: ReportData, o: RenderOptions): string {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-src https://www.tiktok.com; img-src data:`;
  const head = d.demo
    ? `<p class="demo">DEMO: synthetic data, fictional apps and accounts.</p>`
    : "";
  const scope = d.public
    ? "Public view: aggregated patterns on 3+ independent units, numbers in ranges."
    : "Local report: handles and videos are for your own research and are never published.";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer">
<title>notafluke report${d.public ? "" : ` ${esc(d.run_id)}`}</title><style>${CSS}</style></head><body>
<h1>notafluke report</h1>${head}
<p class="muted">${d.public ? "Week of" : `Run ${esc(d.run_id)} ·`} ${esc(d.generated_at.slice(0, d.public ? 10 : 20))}${d.market ? ` · market ${esc(d.market)}` : ""}${d.keywords.length ? ` · keywords: ${esc(d.keywords.join(", "))}` : ""}</p>
<p>${d.counts.scored} videos scored, ${d.counts.outliers} outliers, ${d.counts.classified_promos} app promos classified, ${d.counts.validated_formats} validated formats. ${esc(scope)}</p>
<p class="muted">A format is validated when it beat each account's own baseline on 3+ independent units from 2+ apps; accounts of one network count once. HookScore ${esc(d.scorer_version)} · classifier ${esc(d.model)} ${esc(d.prompt_version)}.</p>
<h2>Formats</h2>${d.formats.length ? d.formats.map((f, i) => formatHtml(f, i, d.demo)).join("\n") : "<p>No format has an outlier yet.</p>"}
${topHtml(d)}
${footer(d, o)}
<script>${JS}</script></body></html>
`;
}

export function renderMarkdown(d: ReportData): string {
  const lines = [
    "# notafluke report",
    "",
    d.demo ? "DEMO: synthetic data, fictional apps and accounts.\n" : "",
    `Run ${d.run_id}, ${d.generated_at}${d.market ? `, market ${d.market}` : ""}.`,
    "",
    `${d.counts.scored} videos scored, ${d.counts.outliers} outliers, ${d.counts.classified_promos} app promos classified, ${d.counts.validated_formats} validated formats.`,
    "",
    "| status | format | evidence | markets |",
    "| --- | --- | --- | --- |",
    ...d.formats.map(
      (f) =>
        `| ${STATUS[f.status]} | ${f.title} (\`${f.format_id}\`) | ${f.evidence} | ${f.markets.join(", ")} |`,
    ),
  ];
  for (const f of d.formats)
    lines.push("", `## ${f.title}`, "", f.definition, "", "```text", f.brief, "```");
  return `${lines.filter((l, i) => l !== "" || lines[i - 1] !== "").join("\n")}\n`;
}

/** JSON and CSV carry no CTA. */
export function renderJson(d: ReportData): string {
  return `${JSON.stringify(d, null, 2)}\n`;
}

const csvCell = (v: unknown) => {
  const s = Array.isArray(v) ? v.join(" ") : v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function renderCsv(d: ReportData): string {
  const head = [
    "format_id",
    "status",
    "hits",
    "units",
    "apps",
    "markets",
    "categories",
    "paid_disclosure",
    "evidence",
  ];
  const rows = d.formats.map((f) => [
    f.format_id,
    f.status,
    f.hits,
    f.units,
    f.apps,
    f.markets,
    f.categories,
    f.paid_disclosure,
    f.evidence,
  ]);
  return `${[head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n")}\n`;
}
