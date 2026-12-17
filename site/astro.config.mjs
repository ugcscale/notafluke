// The notafluke playbook. English at the root, Spanish under /es/.
// Deployed to GitHub Pages by .github/workflows/site.yml (manual until launch).
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLlmsTxt from "starlight-llms-txt";

export default defineConfig({
  site: process.env.SITE_URL ?? "https://notafluke.ugcscale.app",
  base: process.env.SITE_BASE ?? "",
  vite: { server: { fs: { allow: [".."] } } },
  integrations: [
    starlight({
      title: "notafluke playbook",
      description:
        "Organic TikTok and UGC formats for consumer apps, validated on 3+ independent accounts.",
      defaultLocale: "root",
      locales: {
        root: { label: "English", lang: "en" },
        es: { label: "Español", lang: "es" },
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
        { label: "Start here", translations: { es: "Empieza aquí" }, slug: "start-here" },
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
      plugins: [starlightLlmsTxt()],
    }),
  ],
});
