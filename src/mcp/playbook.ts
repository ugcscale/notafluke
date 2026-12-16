import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** Where the playbook is published, for canonical URLs. */
export const SITE_URL = "https://notafluke.ugcscale.app";
export const PLAYBOOK_LICENSE = "Playbook text CC BY 4.0, data CC BY 4.0, code MIT";

export interface PlaybookPage {
  slug: string;
  lang: "en" | "es";
  title: string;
  /** Markdown without frontmatter, generated-block markers or TODO lines. Never a CTA. */
  md: string;
  url: string;
}

/** The packaged pages: site/src/content/docs next to package.json (npm) or the repo root (dev). */
function docsDir(): string | null {
  let d = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    const p = join(d, "site", "src", "content", "docs");
    if (existsSync(p)) return p;
    if (existsSync(join(d, "package.json"))) return null;
    d = dirname(d);
  }
  return null;
}

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".md") ? [p] : [];
  });

/** Cleans a page for agents: no frontmatter, no TODOs, no HTML comments. */
export function cleanPage(text: string): { title: string; md: string } {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, "\n"));
  const front = m?.[1] ?? "";
  const title = /^title:\s*"?(.*?)"?\s*$/m.exec(front)?.[1] ?? "";
  const md = (m?.[2] ?? text)
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .filter((l) => !/TODO\(/.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title, md };
}

let cache: PlaybookPage[] | null = null;

export function playbookPages(): PlaybookPage[] {
  if (cache) return cache;
  const dir = docsDir();
  cache = dir
    ? walk(dir).map((p) => {
        const rel = relative(dir, p).replace(/\\/g, "/");
        const lang = rel.startsWith("es/") ? "es" : "en";
        const slug = rel.replace(/^es\//, "").replace(/\.md$/, "");
        const { title, md } = cleanPage(readFileSync(p, "utf8"));
        const path = slug === "index" ? "" : `${slug}/`;
        return { slug, lang, title, md, url: `${SITE_URL}/${lang === "es" ? "es/" : ""}${path}` };
      })
    : [];
  return cache;
}

/** The format's own playbook page, when it has one with text beyond headings. */
export function formatPage(formatId: string, lang: "en" | "es" = "en"): PlaybookPage | null {
  const p = playbookPages().find((x) => x.lang === lang && x.slug === `formats/${formatId}`);
  if (!p) return null;
  const text = p.md.replace(/^#+ .*$/gm, "").trim();
  return text ? p : null;
}
