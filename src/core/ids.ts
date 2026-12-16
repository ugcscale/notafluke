const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** ULID from a timestamp and 10 random bytes. Pure: callers pass time and randomness. */
export function ulid(timeMs: number, random: Uint8Array): string {
  if (!Number.isInteger(timeMs) || timeMs < 0 || timeMs > 2 ** 48 - 1) throw new Error("bad time");
  if (random.length < 10) throw new Error("ulid needs 10 random bytes");
  let t = "";
  let n = timeMs;
  for (let i = 0; i < 10; i++) {
    t = CROCKFORD[n % 32] + t;
    n = Math.floor(n / 32);
  }
  let bits = 0n;
  for (let i = 0; i < 10; i++) bits = (bits << 8n) | BigInt(random[i] ?? 0);
  let r = "";
  for (let i = 0; i < 16; i++) {
    r = CROCKFORD[Number(bits & 31n)] + r;
    bits >>= 5n;
  }
  return t + r;
}

export function isTikTokId(x: unknown): x is string {
  return typeof x === "string" && /^\d{1,20}$/.test(x);
}

/**
 * JSON.parse that keeps integers beyond 2^53 as their exact source text, so IDs that a provider
 * sends as numbers come back as identical strings.
 */
export function parseJsonLossless(text: string): unknown {
  return JSON.parse(text, (_key, value, context?: { source?: string }) =>
    typeof value === "number" &&
    !Number.isSafeInteger(value) &&
    context?.source &&
    /^-?\d+$/.test(context.source)
      ? context.source
      : value,
  );
}
