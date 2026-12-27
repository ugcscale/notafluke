// The notafluke playbook. English at the root, Spanish under /es/.
// Deployed to GitHub Pages by .github/workflows/site.yml (manual until launch).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sitemap from "@astrojs/sitemap";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLlmsTxt from "starlight-llms-txt";

// The one-line pitch of docs/spec/discovery.md, the same on every surface.
const PITCH =
  "Find TikTok formats for consumer apps that beat each account's own baseline and repeat on 3+ independent accounts from 2+ apps (one network, one vote).";
const SITE = process.env.SITE_URL ?? "https://notafluke.ugcscale.app";
const VERSION = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;
const DOCS = fileURLToPath(new URL("./src/content/docs/", import.meta.url));

// <lastmod> is the last commit of the page's source file (site.yml checks out the full history).
function lastmod(url) {
  const slug = new URL(url).pathname.replace(/^\/|\/$/g, "");
  const file = [`${slug || "index"}.md`, `${slug}/index.md`, `${slug || "index"}.mdx`]
    .map((f) => DOCS + f)
    .find((f) => existsSync(f));
  if (!file) return undefined;
  try {
    const iso = execFileSync("git", ["log", "-1", "--format=%cI", "--", file], {
      encoding: "utf8",
    }).trim();
    return iso ? new Date(iso).toISOString() : undefined;
  } catch {
    return undefined;
  }
}

// starlight-llms-txt always ends llms.txt with two notes that call the docs "official"; the
// discovery rules forbid that word, so the section is dropped after the build.
const llmsTxtNotes = {
  name: "notafluke-llms-txt-notes",
  hooks: {
    "astro:build:done": ({ dir }) => {
      const file = fileURLToPath(new URL("llms.txt", dir));
      if (!existsSync(file)) return;
      const text = readFileSync(file, "utf8");
      writeFileSync(file, text.replace(/## Notes\n\n(- .*\n)+\n?/, ""));
    },
  },
};

export default defineConfig({
  site: SITE,
  base: process.env.SITE_BASE ?? "",
  vite: { server: { fs: { allow: [".."] } } },
  integrations: [
    // Starlight adds its own sitemap unless one is configured: this one is the same (en at the
    // root, es under /es/) plus <lastmod>.
    sitemap({
      i18n: { defaultLocale: "root", locales: { root: "en", es: "es", "pt-br": "pt-BR" } },
      serialize: (item) => {
        const date = lastmod(item.url);
        return date ? { ...item, lastmod: date } : item;
      },
    }),
    starlight({
      title: "notafluke playbook",
      description: PITCH,
      defaultLocale: "root",
      locales: {
        root: { label: "English", lang: "en" },
        es: { label: "Español", lang: "es" }, "pt-br": { label: "Português (Brasil)", lang: "pt-BR" },
      },
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/ugcscale/notafluke" }],
      // Cloudflare Web Analytics: page views without cookies (PRIVACY.md). The token is public.
      head: [
        {
          tag: "script",
          attrs: {
            type: "module",
            src: "https://static.cloudflareinsights.com/beacon.min.js",
            "data-cf-beacon": '{"token": "581ae7127e4e4bed9d9a4e610989889b"}',
          },
        },
      ],
      components: { Footer: "./src/components/Footer.astro" },
      sidebar: [
        { label: "Start here", translations: { es: "Empieza aquí", "pt-br": "Comece aqui" }, slug: "start-here" },
        { label: "Method", translations: { es: "Método" }, slug: "method" },
        { label: "Formats", translations: { es: "Formatos" }, slug: "formats" },
        { label: "Hooks", slug: "hooks" },
        {
          label: "Format pages",
          translations: { es: "Fichas de formato" },
          items: [{ slug: "formats/talking_head_story" }],
        },
        {
          label: "Brief and creators",
          translations: { es: "Brief y creadores" },
          slug: "brief-and-creators",
        },
        {
          label: "Play by the rules",
          translations: { es: "Reglas de la plataforma" },
          slug: "play-by-the-rules",
        },
        { label: "About", translations: { es: "Acerca de" }, slug: "about" },
        { label: "Open data", translations: { es: "Datos abiertos" }, slug: "open-data" },
        {
          label: "Weekly updates",
          translations: { es: "Novedades semanales" },
          slug: "updates",
        },
        { label: "Contribute", translations: { es: "Contribuir" }, slug: "contribute" },
        { label: "For agents", translations: { es: "Para agentes" }, slug: "for-agents" },
      ],
      plugins: [
        starlightLlmsTxt({
          description: PITCH,
          details: [
            "CLI, read-only MCP server (5 tools), Claude Code skill and an open weekly index for the US, Mexico and Brazil. Code MIT, data CC BY 4.0.",
            "",
            `- Install the MCP server: \`npx -y notafluke@${VERSION} mcp\`. Tools and definitions: ${SITE}/for-agents/`,
            `- Newest weekly index: ${SITE}/index/latest.json and ${SITE}/index/latest.csv (OpenAPI: ${SITE}/openapi.yaml)`,
            `- Method (HookScore, the independence rule, the fluke rate): ${SITE}/method/`,
            "- Code: https://github.com/ugcscale/notafluke",
          ].join("\n"),
        }),
      ],
    }),
    llmsTxtNotes,
  ],
});
