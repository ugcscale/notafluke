import { expect, test } from "vitest";
import { parseCsv } from "../src/adapters/csv.ts";
import { mapHooksPage, mapSheetCsv, parseTikTokLink } from "../src/adapters/sheet.ts";
import { runScore } from "../src/ops/score.ts";

const OBS = "2026-12-16T00:00:00Z";

test("CSV parser handles quotes, commas, newlines and BOM", () => {
  const rows = parseCsv('﻿a,b\r\n"x, ""y""","line1\nline2"\r\n,\r\n');
  expect(rows).toEqual([{ a: 'x, "y"', b: "line1\nline2" }]);
});

test("links give ID, kind and handle", () => {
  expect(parseTikTokLink("https://www.tiktok.com/@nf_test_a/video/7110642235061947123")).toEqual({
    id: "7110642235061947123",
    kind: "video",
    handle: "nf_test_a",
  });
  expect(parseTikTokLink("https://www.tiktok.com/@nf_test_a/photo/7110642235061947124")?.kind).toBe(
    "slideshow",
  );
  expect(parseTikTokLink("https://example.test/x")).toBeNull();
});

test("Base Tiktok and Hooks columns map to ScoreInput", () => {
  const base = mapSheetCsv(
    'keyword,link_video,descripcion,fecha,views\nk,https://www.tiktok.com/@nf_test_a/video/7110642235061947123,d,2026-11-01T10:00:00.000Z,"120,000"\nk,bad,d,2026-11-01,5\nk2,https://www.tiktok.com/@nf_test_a/video/7110642235061947123,d,2026-11-01T10:00:00.000Z,1\n',
    OBS,
  );
  expect(base.skipped).toBe(1);
  expect(base.duplicates).toBe(1);
  expect(base.inputs[0]).toMatchObject({
    id: "7110642235061947123",
    author_id: "nf_test_a",
    views: 120000,
  });
  const hooks = mapSheetCsv(
    "Category,Company,Date,Link_video,Views\nc,FictionalApp,2026-11-01T10:00:00.000Z,https://www.tiktok.com/@nf_test_b/video/7110642235061947125,90000\n",
    OBS,
  );
  expect(hooks.inputs).toHaveLength(1);
  const page = mapHooksPage(
    {
      hooks: [
        {
          link: "https://www.tiktok.com/@nf_test_c/video/7110642235061947126",
          date: "2026-11-01T10:00:00Z",
          views: 50000,
        },
      ],
    },
    OBS,
  );
  expect(page.inputs[0]?.id).toBe("7110642235061947126");
});

test("score reads JSON lines and keeps 19-digit IDs exact", () => {
  const line = JSON.stringify({
    id: "7110642235061947123",
    author_id: "1",
    create_time: "2026-11-01T00:00:00Z",
    observed_at: "2026-11-06T00:00:00Z",
    views: 500000,
    followers: 900,
    market: "US",
  });
  const r = runScore(`${line}\n\n`, {}, OBS);
  expect(r.errors).toEqual([]);
  const out = JSON.parse(r.lines[0] as string);
  expect(out.id).toBe("7110642235061947123");
  expect(out.status).toBe("candidate");
  const e = runScore(line, { explain: true }, OBS);
  expect(e.lines[0]).toContain("x normal");
});

test("bad input is reported, not thrown", () => {
  const r = runScore('{"id": 5}', {}, OBS);
  expect(r.lines).toEqual([]);
  expect(r.errors[0]).toMatch(/input 1/);
});
