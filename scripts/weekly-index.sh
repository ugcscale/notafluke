#!/usr/bin/env bash
# Weekly index, run by the maintainers' systemd timer (or inside Dockerfile.indexer). It never runs in CI.
#
# Env (set on the server, never in the repo):
#   SCRAPECREATORS_API_KEY, OPENROUTER_API_KEY
#   GH_TOKEN               fine-grained token: contents and pull requests, this repository only
#   HOOKS_FEED_URL         the JSON feed behind ugcscale.app/hooks
#   HOOKS_FEED_HEADER      optional request header for the feed (for example "apikey: ...")
#   NOTAFLUKE_EXCLUSIONS_FILE   required: JSON removal list kept on the server (the feed lists
#                               apps that must never reach the public index); may be []
#   INDEX_DAYS (7): hooks page rows read this week   INDEX_WINDOW_DAYS (28): runs the dump adds up
#   INDEX_UGCFORMATS (1): also start from UGC Formats posts (public API, src/index/ugcformats.ts)
#   INDEX_UGCFORMATS_DAYS (21): their library is pulled weekly, so it lags a few days
#   INDEX_UGCFORMATS_MAX (80): most viewed UGC Formats posts kept, so the week fits INDEX_MAX_USD
#   INDEX_KEYWORDS_FILE: private keyword list (category,keyword[,region]) for TikTok keyword search
#                        (src/index/keywords.ts); unset or missing = source off
#   INDEX_KEYWORDS_PER_WEEK (60): keywords searched each week, rotating, 1 credit each
#   INDEX_KEYWORDS_MAX (60): new accounts kept from keyword search
#   INDEX_CHARTS (1): also search apps from the Apple top free charts (US, MX, BR) by name,
#                     risers first (src/index/charts.ts); uses $INDEX_STATE/stores.sqlite if present
#   INDEX_CHARTS_APPS (30): apps searched, 1 credit each   INDEX_CHARTS_MAX (30): new accounts kept
#   INDEX_MAX_ACCOUNTS (250): hard cap on accounts scanned, so the estimate stays under INDEX_MAX_USD
#   INDEX_MAX_VIDEO (150): videos sent to the video tier at most
#   INDEX_MAX_USD (4.00): the run estimate is up to US$3.18 at these caps (1,250 credits at US$0.002
#                   plus classification); seed searches add up to 90 credits on top  INDEX_REPO (ugcscale/notafluke)  INDEX_STATE (/state)
#   INDEX_DRY_RUN=1  build the dump and stop before git (for the first runs and for tests)
set -euo pipefail

: "${HOOKS_FEED_URL:?set HOOKS_FEED_URL}"
: "${NOTAFLUKE_EXCLUSIONS_FILE:?set NOTAFLUKE_EXCLUSIONS_FILE (a JSON array, [] if empty)}"
NOTAFLUKE_EXCLUSIONS_JSON="$(cat "$NOTAFLUKE_EXCLUSIONS_FILE")"
export NOTAFLUKE_EXCLUSIONS_JSON
DAYS="${INDEX_DAYS:-7}"
WINDOW="${INDEX_WINDOW_DAYS:-28}"
MAX_USD="${INDEX_MAX_USD:-4.00}"
REPO="${INDEX_REPO:-ugcscale/notafluke}"
STATE="${INDEX_STATE:-/state}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$STATE"

git clone --quiet --depth 1 "https://x-access-token:${GH_TOKEN:-none}@github.com/${REPO}.git" "$WORK/repo"
cd "$WORK/repo"
npm ci --silent --no-audit --no-fund
npm run -s build

FEED_HEADER=()
[ -n "${HOOKS_FEED_HEADER:-}" ] && FEED_HEADER=(-H "$HOOKS_FEED_HEADER")
curl -fsS --max-time 60 "${FEED_HEADER[@]}" "$HOOKS_FEED_URL" -o "$WORK/hooks.json"
SINCE="$(date -u -d "-${DAYS} days" +%Y-%m-%dT%H:%M:%SZ)"
STATS="$WORK/stats.json"
USINCE="$SINCE"
[ "${INDEX_UGCFORMATS:-1}" = "1" ] && USINCE="$(date -u -d "-${INDEX_UGCFORMATS_DAYS:-21} days" +%Y-%m-%dT%H:%M:%SZ)"
if [ "${INDEX_UGCFORMATS:-1}" = "1" ]; then
  node --experimental-strip-types --no-warnings scripts/ugcformats-seeds.ts \
    --feed "$WORK/hooks.json" --feed-since "$SINCE" --since "$USINCE" --out "$WORK/seeds.json" \
    --max "${INDEX_UGCFORMATS_MAX:-80}" --stats "$STATS"
else
  # the feed alone, as seeds
  node -e 'const f=require(process.argv[1]);const s=Date.parse(process.argv[2]);const h=(f.hooks||[]).filter(x=>Date.parse(x.date)>=s);require("fs").writeFileSync(process.argv[3],JSON.stringify({hooks:h}));require("fs").writeFileSync(process.argv[4],JSON.stringify({hooks_page:h.length}))' \
    "$WORK/hooks.json" "$SINCE" "$WORK/seeds.json" "$STATS"
fi
if [ -n "${INDEX_KEYWORDS_FILE:-}" ] && [ -f "${INDEX_KEYWORDS_FILE}" ]; then
  node --experimental-strip-types --no-warnings scripts/keyword-seeds.ts \
    --in "$WORK/seeds.json" --out "$WORK/seeds.json" --keywords "$INDEX_KEYWORDS_FILE" \
    --since "$(date -u -d '-7 days' +%Y-%m-%dT%H:%M:%SZ)" --week "$(date -u +%V)" \
    --n "${INDEX_KEYWORDS_PER_WEEK:-60}" --max "${INDEX_KEYWORDS_MAX:-60}" --stats "$STATS"
fi
if [ "${INDEX_CHARTS:-1}" = "1" ]; then
  node --experimental-strip-types --no-warnings scripts/chart-seeds.ts \
    --in "$WORK/seeds.json" --out "$WORK/seeds.json" --stores-db "$STATE/stores.sqlite" \
    --since "$(date -u -d '-14 days' +%Y-%m-%dT%H:%M:%SZ)" --week "$(date -u +%V)" \
    --n "${INDEX_CHARTS_APPS:-30}" --max "${INDEX_CHARTS_MAX:-30}" --stats "$STATS"
fi
SEEDS="$WORK/seeds.json"
SINCE="$USINCE"

# the database lives in the state volume so classifications are cached from week to week
node dist/cli.mjs run --seeds-from "$SEEDS" --since "$SINCE" \
  --max-accounts "${INDEX_MAX_ACCOUNTS:-250}" --history-pages 2 --max-history-pages 5 --max-video "${INDEX_MAX_VIDEO:-150}" --max-usd "$MAX_USD" \
  --db "$STATE/index.sqlite" --no-report --quiet --yes

node dist/cli.mjs export --dump --days "$WINDOW" --db "$STATE/index.sqlite" --out "$WORK/dump.json"
WEEK="$(node -p "require('$WORK/dump.json').week")"
# what the week looked at and what changed against the previous snapshot (counts and pattern keys)
node --experimental-strip-types --no-warnings scripts/weekly-update.ts --dump "$WORK/dump.json" \
  --snapshots data/snapshots --seeds "$SEEDS" --stats "$STATS" --db "$STATE/index.sqlite" \
  --out "data/updates/${WEEK}.json" --summary "$WORK/summary.txt"
mkdir -p data/snapshots
cp "$WORK/dump.json" "data/snapshots/${WEEK}.json"
cp "$WORK/dump.json" data/latest.json
# the site's format pages read the newest snapshot; keep them in the same PR so the drift check passes
node site/scripts/gen-pages.mjs
npm run -s check-public
npm run -s reid-sample -- --seed "$WEEK" > "$STATE/reid-${WEEK}.txt"

if [ "${INDEX_DRY_RUN:-0}" = "1" ]; then
  echo "dry run: data/snapshots/${WEEK}.json built and checked; nothing pushed"
  cp "$WORK/dump.json" "$STATE/dump-${WEEK}.json"
  exit 0
fi

BRANCH="index/${WEEK}"
git config user.name "notafluke-index"
git config user.email "notafluke-index@users.noreply.github.com"
git checkout -q -b "$BRANCH"
git add data/snapshots data/updates data/latest.json site/src/content/docs
git commit -q -s -m "data: index ${WEEK}"
git push -q origin "$BRANCH"
ROWS="$(node -p "require('$WORK/dump.json').rows.length")"
SUMMARY="$(cat "$WORK/summary.txt")"
BODY="Weekly index ${WEEK}: ${ROWS} pattern rows, built from the runs of the last ${WINDOW} days. ${SUMMARY} Passed check-public. Merge by hand after the re-identification check (the sample is on the server)."
curl -fsS -X POST -H "Authorization: Bearer ${GH_TOKEN}" -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/${REPO}/pulls" \
  -d "$(node -e 'console.log(JSON.stringify({title: process.argv[1], head: process.argv[2], base: "main", body: process.argv[3]}))' "data: index ${WEEK}" "$BRANCH" "$BODY")" \
  > /dev/null
echo "opened the PR for ${WEEK}"
