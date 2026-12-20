// Market sentiment: alternative.me's Fear & Greed readings joined by UTC day with Hyperliquid's BTC daily closes, on the
// real Dec 3, 2026 reads (tests/fixtures/hub, read 21:47 UTC): the cache transforms (hub-fng-v1, hub-hl-btc-1d-v3 in
// lib/hub/sources-sentiment.ts; its month opens are tested in hub-cycle.test.mjs), the tiles, the packed props and the
// chart layout (lib/hub/charts/sentiment.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { subpaths } from "./hub-path-points.mjs";
import { gunzipSync } from "node:zlib";
import { parseCandles } from "../lib/hub/candles.ts";
import { monthOpens } from "../lib/hub/cycle.ts";
import { FNG_CLASSES, FNG_URL, SENTIMENT_DEFINITIONS, btcDays, fngClass, fngTiles, joinDays, packDays, parseFng, unpackDays } from "../lib/hub/fng.ts";
import {
  CLASS_DRAW_ORDER,
  SENTIMENT_DEFAULT_RANGE,
  SENTIMENT_RANGES,
  classCounts,
  dotRadius,
  emptySentiment,
  layoutSentiment,
  sentimentAnswer,
  sentimentTableRows,
  sliceDays,
} from "../lib/hub/charts/sentiment.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const DAY = 86_400_000;
const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY;

const RAW = gz("fng-2026-12-03.json.gz");
const FNG = parseFng(RAW);
const BTC = btcDays(parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles));
const JOINED = joinDays(FNG.days, BTC);
/** A small reply in alternative.me's shape, newest first. */
const reply = (rows, error = null) => ({ name: "Fear and Greed Index", data: rows, metadata: { error } });
const row = (value, cls, iso) => ({ value: String(value), value_classification: cls, timestamp: String(Date.parse(`${iso}T00:00:00Z`) / 1000) });

// ---------- hub-fng-v1

test("parseFng: every reading since Feb 1, 2018, oldest first, [day, value, class] only, alternative.me's own class", () => {
  assert.equal(FNG_URL, "https://api.alternative.me/fng/?limit=0&format=json");
  assert.equal(RAW.data.length, 3224);
  assert.equal(FNG.days.length, 3224);
  assert.deepEqual(FNG.days[0], [day("2018-02-01"), 30, 1]);
  assert.deepEqual(FNG.days.at(-1), [day("2026-12-03"), 13, 0]);
  for (let i = 1; i < FNG.days.length; i++) assert.ok(FNG.days[i][0] > FNG.days[i - 1][0], "ascending, one per day");
  for (const d of FNG.days) {
    assert.equal(d.length, 3);
    assert.ok(Number.isInteger(d[1]) && d[1] >= 0 && d[1] <= 100);
    assert.ok([0, 1, 2, 3, 4].includes(d[2]));
  }
  // the class is the row's own word, never derived from the value
  for (const r of RAW.data) {
    const d = FNG.days.find((x) => x[0] === Number(r.timestamp) / 86_400);
    assert.equal(FNG_CLASSES[d[2]].toLowerCase(), r.value_classification.toLowerCase());
  }
  // alternative.me's own gaps stay gaps
  const gaps = [];
  for (let i = 1; i < FNG.days.length; i++) if (FNG.days[i][0] - FNG.days[i - 1][0] !== 1) gaps.push(FNG.days[i][0] - FNG.days[i - 1][0]);
  assert.deepEqual(gaps, [4, 2]);
});

test("fngClass reads alternative.me's words and nothing else", () => {
  assert.equal(fngClass("Extreme Fear"), 0);
  assert.equal(fngClass("fear"), 1);
  assert.equal(fngClass(" Neutral "), 2);
  assert.equal(fngClass("Greed"), 3);
  assert.equal(fngClass("Extreme  Greed"), 4);
  for (const bad of ["constructor", "toString", "__proto__", "Panic", "", null, 3]) assert.equal(fngClass(bad), null, String(bad));
});

test("parseFng fails the read on a source error, no rows, a bad latest row or more than 1% bad rows", () => {
  const good = (n) => Array.from({ length: n }, (_, i) => row(50, "Neutral", new Date(Date.UTC(2026, 11, 3) - i * DAY).toISOString().slice(0, 10)));
  assert.throws(() => parseFng(reply(good(5), "rate limited")), { name: "BadData" });
  assert.throws(() => parseFng(reply([])), { name: "BadData" });
  assert.throws(() => parseFng({}), { name: "BadData" });
  assert.throws(() => parseFng(null), { name: "BadData" });
  assert.throws(() => parseFng(reply([row(101, "Greed", "2026-12-03"), ...good(200).slice(1)])), { name: "BadData" });
  // 1 bad row in 200 is dropped; 3 in 200 fail the read
  const one = good(200);
  one[50] = row(50, "Panic", "2026-07-16");
  assert.equal(parseFng(reply(one)).days.length, 199);
  const three = good(200);
  for (const i of [10, 20, 30]) three[i] = { ...three[i], value: "4.5" };
  assert.throws(() => parseFng(reply(three)), { name: "BadData" });
  // a day before 2018 is not a reading
  const old = good(200);
  old[199] = row(40, "Fear", "2017-06-01");
  assert.equal(parseFng(reply(old)).days.length, 199);
});

test("parseFng keeps the newest row of a day and sorts oldest first", () => {
  const out = parseFng(reply([row(13, "Extreme Fear", "2026-12-03"), row(12, "Extreme Fear", "2026-12-02"), row(40, "Fear", "2026-12-02"), row(26, "Fear", "2026-11-03")]));
  assert.deepEqual(out.days, [
    [day("2026-11-03"), 26, 1],
    [day("2026-12-02"), 12, 0],
    [day("2026-12-03"), 13, 0],
  ]);
});

// ---------- hub-hl-btc-1d-v3

test("btcDays: Hyperliquid's BTC daily closes, traded days only (from Feb 26, 2023), [day, close] only, no gaps", () => {
  // the series starts Aug 19, 2020, but its first 921 candles have no volume and no trades (filled in): left out
  const raw = gz("hl-btc-1d-2026-12-03.json.gz").candles;
  assert.equal(raw.length, 2298);
  assert.equal(raw.findIndex((k) => Number(k.v) > 0), 921);
  assert.ok(raw.slice(0, 921).every((k) => Number(k.v) === 0 && k.n === 0));
  assert.equal(BTC.length, 2298 - 921);
  assert.deepEqual(BTC[0], [day("2023-02-26"), 23550]);
  assert.deepEqual(BTC.at(-1), [day("2026-12-03"), 53828]);
  for (let i = 1; i < BTC.length; i++) assert.equal(BTC[i][0] - BTC[i - 1][0], 1);
});

test("the cache entries are small: about 42 KB and 34 KB, far under the 1.8 MB limit", () => {
  const asOf = Date.parse("2026-12-03T21:47:23Z");
  const fng = JSON.stringify({ data: FNG, asOf }).length;
  const btc = JSON.stringify({ data: { days: BTC, opens: monthOpens(parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles)) }, asOf }).length;
  assert.ok(fng < 50_000 && fng > 30_000, `fng ${fng}`);
  assert.ok(btc < 25_000 && btc > 15_000, `btc ${btc}`);
});

// ---------- render time

test("joinDays: only days with both a close and a reading", () => {
  assert.equal(JOINED.length, 1376, "Oct 26, 2024 has no reading");
  assert.deepEqual(JOINED[0], [day("2023-02-26"), 23550, 51, 2]);
  assert.deepEqual(JOINED.at(-1), [day("2026-12-03"), 53828, 13, 0]);
  assert.ok(!JOINED.some((d) => d[0] === day("2024-10-26")));
  assert.deepEqual(joinDays([[5, 50, 2]], [[4, 1], [6, 2]]), []);
});

test("fngTiles: now, yesterday, last week and last month by date (Dec 3, 2026: 13, 12, 11, 26)", () => {
  const t = fngTiles(FNG.days);
  assert.deepEqual(t.now, [day("2026-12-03"), 13, 0]);
  assert.deepEqual(t.yesterday, [day("2026-12-02"), 12, 0]);
  assert.deepEqual(t.week, [day("2026-11-26"), 11, 0]);
  assert.deepEqual(t.month, [day("2026-11-03"), 26, 1]);
  // a missing day is null, never the row next to it
  const gap = fngTiles([[100, 40, 1], [102, 45, 2], [131, 60, 3]]);
  assert.deepEqual(gap, { now: [131, 60, 3], yesterday: null, week: null, month: null });
  assert.deepEqual(fngTiles([]), { now: null, yesterday: null, week: null, month: null });
});

test("packDays / unpackDays round-trip the joined days at about half the size", () => {
  const p = packDays(JOINED);
  assert.deepEqual(p.gaps, [[608, 2]]);
  assert.equal(p.k.length, JOINED.length);
  assert.deepEqual(unpackDays(p), JOINED);
  assert.ok(JSON.stringify(p).length < JSON.stringify(JOINED).length * 0.6);
  assert.deepEqual(unpackDays(packDays([])), []);
});

test("ranges: 3M and 1Y by date from the latest day, ALL every joined day; class counts", () => {
  assert.deepEqual(SENTIMENT_RANGES, ["3M", "1Y", "ALL"]);
  assert.equal(SENTIMENT_DEFAULT_RANGE, "1Y");
  const m3 = sliceDays(JOINED, "3M");
  const y1 = sliceDays(JOINED, "1Y");
  const all = sliceDays(JOINED, "ALL");
  assert.equal(m3.length, 90);
  assert.equal(m3[0][0], day("2026-09-05"));
  assert.equal(y1.length, 365);
  assert.equal(y1[0][0], day("2025-12-04"));
  assert.equal(all.length, 1376);
  assert.deepEqual(classCounts(m3), [22, 12, 12, 43, 1]);
  assert.deepEqual(classCounts(y1), [182, 99, 23, 60, 1]);
  assert.deepEqual(classCounts(all), [233, 281, 239, 526, 97]);
  // by date: a gap never pulls an older day in
  assert.deepEqual(sliceDays([[1, 1, 50, 2], [200, 2, 50, 2]], "3M"), [[200, 2, 50, 2]]);
  assert.deepEqual(sliceDays([], "ALL"), []);
});

test("the svg summary and the table rows, newest first, the open day marked", () => {
  assert.equal(
    sentimentAnswer(JOINED, "1Y"),
    "Over the past year: 182 days of Extreme fear, 99 of Fear, 23 of Neutral, 60 of Greed, 1 of Extreme greed. Latest: BTC $53,828 on Dec 3, 2026, index 13, Extreme fear.",
  );
  assert.match(sentimentAnswer(JOINED, "ALL"), /^Since Feb 26, 2023: 233 days of Extreme fear/);
  const rows = sentimentTableRows(JOINED, "3M", true);
  assert.equal(rows.length, 90);
  assert.deepEqual(rows[0], ["Dec 3, 2026, in progress", "$53,828", "13", "Extreme fear"]);
  assert.deepEqual(rows[1], ["Dec 2, 2026", "$58,903", "12", "Extreme fear"]);
  assert.deepEqual(rows.at(-1), ["Sep 5, 2026", "$79,804", "73", "Greed"]);
  assert.equal(sentimentTableRows(JOINED, "3M", false)[0][0], "Dec 3, 2026");
  assert.equal(sentimentTableRows(JOINED, "ALL", false).length, 1376);
});

test("layout: a dot a day in its class colour, one path per class, extremes drawn last, x-mode hits", () => {
  assert.deepEqual(CLASS_DRAW_ORDER, [2, 1, 3, 0, 4]);
  for (const w of [1000, 760, 324]) {
    for (const range of SENTIMENT_RANGES) {
      const m = layoutSentiment({ days: JOINED, range, partial: true }, w);
      const n = sliceDays(JOINED, range).length;
      assert.equal(m.w, w);
      assert.equal(m.h, w < 600 ? 278 : 398);
      assert.equal(m.hitMode, "x");
      assert.equal(m.hits.length, n);
      const dots = m.nodes.filter((x) => x.k);
      assert.deepEqual(dots.map((x) => x.k), ["c2", "c1", "c3", "c0", "c4"].filter((k) => classCounts(sliceDays(JOINED, range))[Number(k[1])] > 0));
      let count = 0;
      for (const d of dots) {
        assert.match(d.c, /^snt-dots snt-c[0-4] snt-r[1-4]$/);
        assert.ok(!/NaN|Infinity/.test(d.d));
        // a dot is a moveto and a zero-length line (written short: "m dx dy h0"; read back as absolute points)
        count += subpaths(d.d);
      }
      assert.equal(count, n, "one dot a day");
      for (const node of m.nodes) assert.ok(!/NaN/.test(JSON.stringify(node)), JSON.stringify(node).slice(0, 80));
      // tick labels inside the frame
      for (const t of m.nodes.filter((x) => x.t === "text")) assert.ok(t.x >= 0 && t.x <= w && t.y > 0 && t.y <= m.h, `${w} ${range} ${t.s}`);
      // the crosshair spans the plot
      assert.deepEqual(m.crosshair, { y0: 12, y1: 12 + (w < 600 ? 240 : 360) });
    }
  }
  const m = layoutSentiment({ days: JOINED, range: "1Y", partial: true }, 1000);
  const last = m.hits.at(-1);
  assert.deepEqual(last.dots, [{ x: last.cx, y: last.cy, c: "snt-h0" }]);
  assert.deepEqual(last.tip, { value: "$53,828", name: "Dec 3, 2026, BTC last price (day in progress)", rows: [{ a: "13 Extreme fear", b: "Fear & Greed" }] });
  assert.equal(m.hits.at(-2).tip.name, "Dec 2, 2026, BTC close (UTC day)");
  // no gold, no dashes anywhere in the model
  assert.ok(!/gold|#F5C542|dash/i.test(JSON.stringify(m)));
});

test("layout: dot size by day width; empty frames at the plot's height", () => {
  assert.equal(dotRadius(11), 3.5);
  assert.equal(dotRadius(2.6), 2.75);
  assert.equal(dotRadius(1.2), 2.25);
  assert.equal(dotRadius(0.4), 1.75);
  const e = layoutSentiment({ days: [], range: "1Y", partial: false }, 1000);
  assert.equal(e.h, 398);
  assert.equal(e.hits.length, 0);
  assert.equal(emptySentiment(324, "BTC price unavailable").h, 278);
  // one day draws, with no NaN
  const one = layoutSentiment({ days: [[day("2026-12-03"), 53828, 13, 0]], range: "3M", partial: false }, 760);
  assert.equal(one.hits.length, 1);
  assert.ok(!/NaN/.test(JSON.stringify(one)));
});

test("Sources and method lines: plain words, no dashes", () => {
  assert.deepEqual(SENTIMENT_DEFINITIONS.map((d) => d.term), ["Source", "Fear & Greed", "Days", "Funding", "Perps totals", "ETH/BTC"]);
  for (const d of SENTIMENT_DEFINITIONS) assert.ok(!/[–—]/.test(d.text) && d.text.length < 140, d.text);
});
