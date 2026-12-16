export interface RepostKey {
  id: string;
  author_id: string;
  music_id: string | null;
  duration_ms: number | null;
}

/**
 * Groups of videos from 2 or more different authors that share `music_id` and `duration_ms`:
 * likely the same file uploaded on several accounts. Each group counts once.
 */
export function possibleReposts<T extends RepostKey>(videos: readonly T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const v of videos) {
    if (!v.music_id || v.duration_ms === null) continue;
    const key = `${v.music_id}\u0000${v.duration_ms}`;
    const g = groups.get(key);
    if (g) g.push(v);
    else groups.set(key, [v]);
  }
  return [...groups.values()].filter((g) => new Set(g.map((v) => v.author_id)).size >= 2);
}
