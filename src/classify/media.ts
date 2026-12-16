import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Hosts the provider returns for TikTok media. Anything else is refused. */
export const MEDIA_HOSTS = [
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokcdn-eu.com",
  "tiktokv.com",
  "tiktokv.us",
  "tiktokv.eu",
  "byteoversea.com",
  "ibyteimg.com",
  "muscdn.com",
];

export class MediaError extends Error {
  override name = "MediaError";
}

export function hostAllowed(url: string, hosts: readonly string[] = MEDIA_HOSTS): boolean {
  let h: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    h = u.hostname.toLowerCase();
  } catch {
    return false;
  }
  return hosts.some((a) => h === a || h.endsWith(`.${a}`));
}

export interface MediaOptions {
  fetch?: typeof fetch;
  hosts?: readonly string[];
  maxBytes?: number;
  tmpRoot?: string;
}

/**
 * Downloads one video from the URL the provider returned in this run, with no cookies, to a temp
 * dir, hands it to `use` as a base64 data URL, and deletes it in `finally`. Never re-hosted.
 */
export async function withMedia<T>(
  url: string,
  use: (dataUrl: string, bytes: number) => Promise<T>,
  o: MediaOptions = {},
): Promise<T> {
  const hosts = o.hosts ?? MEDIA_HOSTS;
  if (!hostAllowed(url, hosts)) throw new MediaError("media host not allowed");
  const max = o.maxBytes ?? 20 * 1024 * 1024;
  const dir = mkdtempSync(join(o.tmpRoot ?? tmpdir(), "notafluke-media-"));
  try {
    const res = await (o.fetch ?? fetch)(url, {
      headers: { "User-Agent": "notafluke", Accept: "video/mp4,video/*" },
      credentials: "omit",
      redirect: "follow",
      signal: AbortSignal.timeout(60_000),
    });
    if (res.url && !hostAllowed(res.url, hosts))
      throw new MediaError("media redirected to a host not allowed");
    if (!res.ok || !res.body) throw new MediaError(`media download failed: HTTP ${res.status}`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > max) throw new MediaError("media above the inline size limit");
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
      total += c.length;
      if (total > max) throw new MediaError("media above the inline size limit");
      chunks.push(c);
    }
    const file = join(dir, "video.mp4");
    writeFileSync(file, Buffer.concat(chunks));
    const b64 = readFileSync(file).toString("base64");
    return await use(`data:video/mp4;base64,${b64}`, total);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
