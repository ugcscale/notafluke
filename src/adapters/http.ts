import { parseJsonLossless } from "../core/ids.ts";

export class HttpError extends Error {
  readonly status: number;
  readonly url: string;
  readonly body: string;
  constructor(status: number, url: string, body: string) {
    super(`HTTP ${status} from ${new URL(url).host}${new URL(url).pathname}`);
    this.name = "HttpError";
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

export interface HttpOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
  timeoutMs?: number;
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

export type GetJson = (url: string, init?: RequestInit) => Promise<unknown | null>;

const RETRYABLE = (s: number) => s === 408 || s === 425 || s === 429 || s >= 500;

function retryAfterMs(h: string | null, now: number): number | null {
  if (!h) return null;
  if (/^\d+$/.test(h.trim())) return Number(h) * 1000;
  const t = Date.parse(h);
  return Number.isNaN(t) ? null : Math.max(t - now, 0);
}

/**
 * JSON GET/POST client: 30 s timeout, 4 retries with full jitter, honors Retry-After,
 * never retries 400 to 403, returns null on 404. IDs above 2^53 come back as exact strings.
 */
export function createHttp(opts: HttpOptions = {}): GetJson {
  const f = opts.fetch ?? fetch;
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const random = opts.random ?? Math.random;
  const now = opts.now ?? Date.now;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const retries = opts.retries ?? 4;
  const base = opts.baseDelayMs ?? 500;
  const cap = opts.maxDelayMs ?? 30_000;

  return async (url, init) => {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await f(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        if (attempt >= retries) throw e;
        await sleep(random() * Math.min(cap, base * 2 ** attempt));
        continue;
      }
      if (res.ok) return parseJsonLossless(await res.text());
      if (res.status === 404) return null;
      const body = await res.text().catch(() => "");
      if (!RETRYABLE(res.status) || attempt >= retries) throw new HttpError(res.status, url, body);
      const ra = retryAfterMs(res.headers.get("retry-after"), now());
      await sleep(ra ?? random() * Math.min(cap, base * 2 ** attempt));
    }
  };
}
