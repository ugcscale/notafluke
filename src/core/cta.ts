/** The one commercial link (docs/spec/cta.md). Pure: no node imports. */
export interface CtaConfig {
  destination: string;
}

export const DEFAULT_CTA: CtaConfig = { destination: "https://ugcscale.app/how-it-works" };

export type CtaMedium = "report" | "readme" | "playbook" | "digest";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export function buildCtaUrl(
  medium: CtaMedium,
  campaign: string,
  content?: string,
  cfg: CtaConfig = DEFAULT_CTA,
): string {
  const u = new URL(cfg.destination);
  u.searchParams.set("utm_source", "notafluke");
  u.searchParams.set("utm_medium", medium);
  u.searchParams.set("utm_campaign", slug(campaign) || "none");
  if (content) u.searchParams.set("utm_content", slug(content));
  return u.toString();
}
