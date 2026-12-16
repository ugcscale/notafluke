// OpenTimestamps, detached proof for one SHA-256 digest (the same bytes `ots stamp` writes).
// Only the digest leaves the machine, salted with a random nonce, so the calendar learns nothing
// about the sealed content. Opt-in: `notafluke seal --ots`. Upgrade and verify with the official
// client (`ots upgrade`, `ots verify`) once Bitcoin confirms, usually within a few hours.
import { createHash, randomBytes } from "node:crypto";

export const OTS_MAGIC = Buffer.from(
  "004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294",
  "hex",
);
export const CALENDARS = [
  "https://a.pool.opentimestamps.org",
  "https://b.pool.opentimestamps.org",
  "https://a.pool.eternitywall.com",
];
const OP_SHA256 = 0x08;
const OP_APPEND = 0xf0;

const varuint = (n: number) => {
  const out: number[] = [];
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return Buffer.from(out);
};

/** The message sent to the calendar: sha256(digest || nonce). */
export function stampMessage(digest: Buffer, nonce: Buffer): Buffer {
  return createHash("sha256")
    .update(Buffer.concat([digest, nonce]))
    .digest();
}

/** A detached .ots file: header, sha256 of the file, append(nonce), sha256, the calendar's part. */
export function otsFile(digest: Buffer, nonce: Buffer, calendarTimestamp: Buffer): Buffer {
  return Buffer.concat([
    OTS_MAGIC,
    varuint(1),
    Buffer.from([OP_SHA256]),
    digest,
    Buffer.from([OP_APPEND]),
    varuint(nonce.length),
    nonce,
    Buffer.from([OP_SHA256]),
    calendarTimestamp,
  ]);
}

export async function stamp(
  digestHex: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ots: Buffer; calendar: string }> {
  const digest = Buffer.from(digestHex, "hex");
  const nonce = randomBytes(16);
  const msg = stampMessage(digest, nonce);
  let last = "";
  for (const cal of CALENDARS) {
    try {
      const r = await fetchImpl(`${cal}/digest`, {
        method: "POST",
        headers: { accept: "application/vnd.opentimestamps.v1", "user-agent": "notafluke" },
        body: msg,
      });
      if (!r.ok) throw new Error(`${r.status}`);
      return { ots: otsFile(digest, nonce, Buffer.from(await r.arrayBuffer())), calendar: cal };
    } catch (e) {
      last = `${cal}: ${(e as Error).message}`;
    }
  }
  throw new Error(`no calendar answered (${last})`);
}
