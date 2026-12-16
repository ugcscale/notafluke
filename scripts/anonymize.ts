// Turns raw ScrapeCreators recordings (fixtures/raw/, gitignored) into synthetic contract fixtures
// (fixtures/scrapecreators/). Keeps only the fields the normalizer reads; every ID, handle, caption,
// URL and metric is replaced. Run: npm run anonymize
import { readFileSync, writeFileSync } from "node:fs";
import { mulberry32 } from "../src/core/random.ts";

type Raw = Record<string, any>;
const rand = mulberry32(7);
const ids = new Map<string, string>();
let next = 1;
const fakeId = (real: unknown) => {
  const k = String(real);
  if (!ids.has(k)) ids.set(k, `7110642235${String(next++).padStart(9, "0")}`);
  return ids.get(k) as string;
};
const handles = new Map<string, string>();
const fakeHandle = (real: unknown) => {
  const k = String(real);
  if (!handles.has(k)) handles.set(k, `nf_test_${handles.size + 1}`);
  return handles.get(k) as string;
};
const jitter = (n: unknown) => (typeof n === "number" ? Math.round(n * (0.7 + 0.6 * rand())) : n);
let caption = 0;

function item(x: Raw): Raw {
  const out: Raw = {};
  if (x.aweme_id !== undefined) out.aweme_id = fakeId(x.aweme_id);
  if (x.id !== undefined) out.id = fakeId(x.id);
  out.create_time = typeof x.create_time === "number" ? x.create_time - 86400 * 30 : x.create_time;
  out.desc = `synthetic caption ${++caption} #nf_test`;
  for (const k of [
    "desc_language",
    "region",
    "is_ad",
    "is_top",
    "aweme_type",
    "content_type",
    "is_paid_partnership",
  ])
    if (k in x) out[k] = x[k];
  if (x.image_post_info) out.image_post_info = { images: [] };
  out.author = {
    uid: fakeId(x.author?.uid),
    unique_id: fakeHandle(x.author?.unique_id),
    follower_count: jitter(x.author?.follower_count),
  };
  const s = x.statistics ?? {};
  out.statistics = Object.fromEntries(
    ["play_count", "digg_count", "comment_count", "share_count", "collect_count"].map((k) => [
      k,
      jitter(s[k]),
    ]),
  );
  if (x.music)
    out.music = {
      id_str: x.music.id_str ? fakeId(x.music.id_str) : null,
      mid: x.music.mid ? fakeId(x.music.mid) : null,
    };
  out.video = {
    duration: x.video?.duration ?? null,
    play_addr: { url_list: [`https://media.example.test/v/${out.aweme_id ?? out.id}.mp4`] },
  };
  return out;
}

function file(src: string, dest: string, n: number) {
  const b: Raw = JSON.parse(readFileSync(`fixtures/raw/${src}`, "utf8"));
  const out: Raw = {};
  for (const k of ["success", "credits_charged", "cursor", "has_more", "max_cursor"])
    if (k in b) out[k] = b[k];
  if (b.search_item_list)
    out.search_item_list = b.search_item_list
      .slice(0, n)
      .map((x: Raw) => ({ aweme_info: item(x.aweme_info) }));
  if (b.items) out.items = b.items.slice(0, n).map(item);
  if (b.aweme_list) out.aweme_list = b.aweme_list.slice(0, n).map(item);
  writeFileSync(`fixtures/scrapecreators/${dest}`, `${JSON.stringify(out, null, 2)}\n`);
}

file("search-keyword-untrimmed.json", "search-keyword.json", 8);
file("search-top.json", "search-top.json", 8);
file("profile-videos-untrimmed.json", "profile-videos.json", 10);
console.log(`anonymized: ${ids.size} ids, ${handles.size} handles`);
