import { ulid } from "../core/ids.ts";

export function newRunId(now: number = Date.now()): string {
  return ulid(now, crypto.getRandomValues(new Uint8Array(10)));
}
