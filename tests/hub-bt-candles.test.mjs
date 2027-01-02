// TAO price (BUILD-SPEC 7.5): the render-time candle functions in lib/hub/candles.ts and the layout in
// lib/hub/charts/taoPrice.ts, on the real Dec 2, 2026 TAO daily candles (tests/fixtures/hub).
import test from "node:test";
import assert from "node:assert/strict";
import { pathCommands, pathPoints } from "./hub-path-points.mjs";
import { DAY_MS, TAO_DEFAULT_RANGE, TAO_RANGES, candleDays, closeAverages, highestClose, joinDays, movingAverage, parseCandles, rangeStats, sliceRange } from "../lib/hub/candles.ts";
import {
  AVG_LABELS,
  AVG_RANGES,
  HALVING_LABEL,
  RANGE_WORDS,
  layoutTaoPrice,
  recordTile,
  taoAnswer,
  taoAverages,
  taoRange,
  taoTableRows,
  taoTiles,
  triPct,
} from "../lib/hub/charts/taoPrice.ts";
import { signedPct, usdPrice } from "../lib/hub/format.ts";
import { FIRST_HALVING } from "../lib/hub/bittensor.ts";
import { overlaps } from "../lib/hub/viz/marks.ts";
import * as taoPriceMod from "../lib/hub/charts/taoPrice.ts";
import { readFileSync } from "node:fs";
import { taoDec2 } from "./hub-bt-fixtures.mjs";

const { candles, markPx, prevDayPx } = taoDec2();
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const pct1 = (x) => (x * 100).toFixed(1);

test("candles: the TAO series parses (1,018 days from Feb 19, 2024) and bad candles throw", () => {
  assert.equal(candles.length, 1018);
  assert.equal(iso(candles[0][0]), "2024-02-19");
  assert.equal(iso(candles.at(-1)[0]), "2026-12-02");
  for (let i = 1; i < candles.length; i++) assert.equal(candles[i][0] - candles[i - 1][0], DAY_MS, "one candle a day, no gaps");
  assert.throws(() => parseCandles([{ t: 1, o: "10", h: "9", l: "8", c: "9.5", v: "1" }]), /high or low/);
});

test("ranges: the last N days by time, ending with today; 1Y is the default (TAO vs BTC's, Dec 15, 2026)", () => {
  assert.deepEqual(TAO_RANGES, ["30D", "90D", "1Y", "ALL"]);
  assert.equal(TAO_DEFAULT_RANGE, "1Y");
  const n = { "30D": 30, "90D": 90, "1Y": 365, ALL: 1018 };
  for (const r of TAO_RANGES) {
    const s = sliceRange(candles, r);
    assert.equal(s.length, n[r], r);
    assert.deepEqual(s.at(-1), candles.at(-1));
  }
  assert.equal(iso(sliceRange(candles, "90D")[0][0]), "2026-09-04");
  // a missing day never pulls in an older candle
  const gappy = candles.slice(-40).filter((_, i) => i !== 30);
  assert.equal(sliceRange(gappy, "30D").length, 29);
  assert.deepEqual(sliceRange([], "90D"), []);
});

test("stats: range change (last close / first open - 1), high and low wicks with their days", () => {
  const s90 = rangeStats(sliceRange(candles, "90D"));
  assert.equal(pct1(s90.change), "-18.3");
  assert.equal(s90.high, 341.48);
  assert.equal(s90.low, 165.47);
  assert.equal(iso(s90.lowT), "2026-11-21");
  assert.equal(pct1(rangeStats(sliceRange(candles, "30D")).change), "-17.5");
  const all = rangeStats(candles);
  assert.equal(all.high, 786.61);
  assert.equal(all.low, 120.35);
  assert.throws(() => rangeStats([]));
  // Now and the 24h change come from the marks (hub-marks-v3), not from the candles
  assert.equal(markPx, 184.31);
  // a signed change, sign and colour only (no triangle)
  assert.equal(triPct(markPx / prevDayPx - 1, 2), "-0.64%");
  assert.equal(triPct(null), "n/a");
});

test("always candles: a day's, or 3 days', a week's, two or four weeks' where a day would be under 4 px; never a line (Jan 2, 2027)", () => {
  assert.deepEqual(candleDays(40), { days: 1, bodyW: 16 });
  assert.equal(candleDays(4 / 0.72).days, 1);
  assert.equal(candleDays(5.5).days, 3);
  assert.equal(candleDays(1).days, 7);
  assert.equal(candleDays(0.7).days, 14);
  assert.equal(candleDays(0).days, 28, "a chart with no room takes the longest");
  const at = (w, range) => layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
  const bodies = (m) => m.nodes.filter((n) => n.t === "rect" && (n.c === "m-up" || n.c === "m-down"));
  for (const w of [1000, 760, 408, 324]) {
    for (const range of TAO_RANGES) {
      const m = at(w, range);
      assert.ok(!m.nodes.some((n) => /viz-price|m-hollow/.test(n.c ?? "")), `${w} ${range}: no line, no hollow body`);
      assert.equal(bodies(m).length, m.hits.length, `${w} ${range}: one body a candle`);
      assert.ok(bodies(m).every((b) => b.w >= 3.9 && b.w <= 16), `${w} ${range}: ${bodies(m)[0].w} px`);
      assert.ok(bodies(m).length >= 20, `${w} ${range}: ${bodies(m).length} candles`);
    }
  }
  assert.equal(at(1000, "30D").hits.length, 30);
  assert.equal(at(1000, "90D").hits.length, 90);
});

test("joined candles: the calendar's own periods, their open, high, low, close and volume by hand, every day in one", () => {
  const S = sliceRange(candles, "1Y");
  const week = joinDays(S, 7);
  assert.equal(new Date(week[1].k[0]).getUTCDay(), 1, "weeks from their Monday");
  assert.equal(week[0].from, 0);
  assert.equal(week.at(-1).to, S.length - 1);
  week.forEach((w, i) => {
    if (i) assert.equal(w.from, week[i - 1].to + 1);
    const days = S.slice(w.from, w.to + 1);
    assert.ok(days.length <= 7);
    assert.deepEqual(w.k.slice(0, 5), [days[0][0], days[0][1], Math.max(...days.map((d) => d[2])), Math.min(...days.map((d) => d[3])), days.at(-1)[4]]);
    assert.ok(Math.abs(w.k[5] - days.reduce((a, d) => a + d[5], 0)) < 1e-6);
  });
  assert.deepEqual(joinDays(S, 1).map((w) => w.k), S.map((k) => [...k]), "a day's candle is the day's");
  // none across the joint of two markets
  const joint = S[100][0];
  assert.ok(joinDays(S, 28, joint).every((w) => S[w.to][0] < joint || S[w.from][0] >= joint));
  assert.deepEqual(joinDays([], 7), []);
});

test("halving: at the candle that holds block 7,103,975's UTC day (Dec 15, 2025), drawn at 1Y and ALL only", () => {
  // one word on its reference line (the date is in the tooltip)
  assert.equal(HALVING_LABEL, "Halving");
  const label = (range, w = 1000) => layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w).nodes.find((n) => n.t === "text" && n.s === HALVING_LABEL);
  assert.ok(label("1Y"));
  assert.ok(label("ALL") && label("ALL", 324), "phones too");
  assert.equal(label("90D"), undefined);
  assert.equal(label("30D"), undefined);
  // the line stands on that candle: its tooltip's days hold Dec 15, 2025
  for (const w of [1000, 324]) {
    const m = layoutTaoPrice({ candles, range: "ALL", halving: FIRST_HALVING, partial: true }, w);
    const line = m.nodes.find((n) => n.t === "line" && n.c === "viz-ref");
    const hit = m.hits.find((h) => Math.abs(h.cx - line.x1) < 0.2);
const [, from, to] = /^(\w+ \d+(?:, \d+)?) to (\w+ \d+, \d+)/.exec(hit.tip.name);
    const end = Date.parse(`${to} UTC`);
    const start = Date.parse(`${/,/.test(from) ? from : `${from}, ${new Date(end).getUTCFullYear()}`} UTC`);
    assert.ok(start <= FIRST_HALVING.ts && FIRST_HALVING.ts < end + DAY_MS, hit.tip.name);
  }
});

test("layout: no NaN, one hit a candle snapping in x, today's candle in progress, labels inside and apart", () => {
  for (const w of [1000, 1040, 760, 520, 358, 300]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
      assert.ok(!/NaN|Infinity/.test(JSON.stringify(m)), `${w} ${range}`);
      assert.equal(m.hitMode, "x");
      const slice = sliceRange(candles, range);
      assert.equal(m.hits.length, joinDays(slice, candleDays((m.w - (w < 600 ? 66 : 70)) / slice.length).days).length);
      const texts = m.nodes.filter((n) => n.t === "text" && /^(Sep|Oct|Nov|Dec|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug)( \d+)?( \d{4})?$|^\d{4}$/.test(n.s));
      const boxes = texts.map((n) => ({ x: n.x - n.s.length * 3.3, y: n.y - 11, w: n.s.length * 6.6, h: 12, priority: 0 }));
      for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) assert.ok(!overlaps(boxes[a], boxes[b]), `${w} ${range}: x ticks collide`);
      for (const b of boxes) assert.ok(b.x >= 0 && b.x + b.w <= m.w + 1, `${w} ${range}: an x tick leaves the plot`);
      assert.ok(m.h === (w < 600 ? 318 : 462));
      // no caption and no annotation in the plot: the ticks carry the units, the tiles the range's change and high
      assert.ok(!m.nodes.some((n) => n.t === "text" && (n.c === "t-cap" || /^(High|Low) /.test(n.s))), `${w} ${range}: no caption, no High/Low label`);
      assert.ok(!m.nodes.some((n) => n.k === "extremes"), `${w} ${range}: no extremes dots`);
      const halving = m.nodes.find((n) => n.t === "text" && n.s === HALVING_LABEL);
      if (halving) assert.ok(halving.y >= 10 && halving.x >= 0 && halving.x + HALVING_LABEL.length * 6.6 <= m.w, `${w} ${range}: the halving label inside the figure`);
    }
  }
  const m = layoutTaoPrice({ candles, range: "90D", halving: FIRST_HALVING, partial: true }, 1000);
  const last = m.hits.at(-1);
  assert.equal(last.tip.value, "$184.25");
  assert.match(last.tip.name, /Dec 2, 2026, in progress/);
  // 90D draws the 50D and 200D averages: their values close the tooltip, today's open day at yesterday's (Dec 14, 2026)
  assert.deepEqual(
    last.tip.rows.map((r) => r.b),
    ["vs previous close", "open", "high", "low", "volume", "50D avg", "200D avg"],
  );
  assert.deepEqual(last.tip.rows.slice(5).map((r) => [r.key, r.a]), [["tick", "$223.94"], ["ref", "$231.78"]]);
  assert.equal(last.tip.rows[4].a, "17,290 TAO");
  assert.match(m.hits[0].tip.name, /Sep 4, 2026, close/);
  assert.ok(m.hits[0].tip.rows[0].b === "vs previous close", "the first day of a range still compares with the day before it");
  // the price axis says its unit ($), the volume pane's one tick says its own (TAO), so it never reads as a price
  assert.ok(m.nodes.some((n) => n.t === "text" && /^\$\d/.test(n.s)));
  assert.ok(m.nodes.some((n) => n.t === "text" && /^[\d.]+K TAO$/.test(n.s)));
});

test("the plot holds what it draws: every wick; the range's high and low are in the tooltips", () => {
  for (const w of [1000, 760, 520, 358, 324, 300]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
      const r = taoRange(candles, range);
      // the day of the range's highest and lowest trade: their tooltips carry the tiles' numbers
      const tipHigh = m.hits.some((h) => h.tip.rows.some((x) => x.b === "high" && x.a === usdPrice(r.stats.high)));
      const tipLow = m.hits.some((h) => h.tip.rows.some((x) => x.b === "low" && x.a === usdPrice(r.stats.low)));
      assert.ok(tipHigh && tipLow, `${w} ${range}: the high and low days are in the tooltips`);
      // every mark stays inside the price pane
      const ys = m.nodes.filter((n) => n.t === "circle" || (n.t === "line" && /m-wick/.test(n.c))).flatMap((n) => (n.t === "circle" ? [n.cy] : [n.y1, n.y2]));
      for (const yy of ys) assert.ok(yy >= 20 && yy <= m.h, `${w} ${range}: a mark at ${yy}`);
    }
  }
});

test("the price axis carries at least 3 labelled prices at every range and width, phones included", () => {
  for (const w of [1000, 760, 520, 358, 324, 300]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
      const labels = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick" && /^\$\d/.test(n.s));
      assert.ok(labels.length >= 3, `${w} ${range}: ${labels.length} price labels`);
      const ys = labels.map((n) => n.y).sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 14, `${w} ${range}: price labels clear of each other`);
    }
  }
});

test("volume: a bar for every candle, under it and as wide, holding all of its days", () => {
  for (const w of [1000, 760, 324]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
      const bars = m.nodes.filter((n) => n.t === "rect" && /tao-vol/.test(n.c));
      const bodies = m.nodes.filter((n) => n.t === "rect" && (n.c === "m-up" || n.c === "m-down"));
      assert.deepEqual(bars.map((b) => [b.k, b.x, b.w]), bodies.map((b) => [b.k, b.x, b.w]), `${w} ${range}`);
      const sum = m.hits.reduce((a, h) => a + Number(h.tip.rows.find((r) => /^volume/.test(r.b)).a.replace(/[^\d]/g, "")), 0);
      const all = sliceRange(candles, range).reduce((a, k) => a + k[5], 0);
      assert.ok(Math.abs(sum / all - 1) < 1e-4, `${w} ${range}: ${sum} of ${all}`);
    }
  }
});

test("stat tiles: the range's change and highest trade, the same numbers the old answer line gave; labels of 4 words at most", () => {
  const tile = (range) => {
    const t = taoTiles(candles, range);
    return { change: signedPct(t.change, 1), high: usdPrice(t.high), day: iso(t.highT) };
  };
  assert.deepEqual(tile("90D"), { change: "-18.3%", high: "$341.48", day: "2026-09-26" });
  assert.deepEqual(tile("30D"), { change: "-17.5%", high: "$239.98", day: "2026-11-04" });
  assert.equal(tile("ALL").change, "-71.5%");
  assert.equal(tile("ALL").high, "$786.61");
  // the tiles' high is the range's highest wick, range by range
  for (const r of TAO_RANGES) assert.equal(taoTiles(candles, r).high, taoRange(candles, r).stats.high, r);
  assert.equal(taoTiles([], "90D"), null, "no candles: the tiles show n/a");
  // labels: "90D change", "90D high"; ALL reads "All change", "All high" at every width (Dec 15, 2026: with MEXC's
  // candles in front ALL starts before TAO listed on Hyperliquid, so "Since listing" would be wrong)
  assert.deepEqual(TAO_RANGES.map((r) => [RANGE_WORDS[r].change, RANGE_WORDS[r].high]), [
    ["30D change", "30D high"],
    ["90D change", "90D high"],
    ["1Y change", "1Y high"],
    ["All change", "All high"],
  ]);
  for (const r of TAO_RANGES) for (const l of [RANGE_WORDS[r].change, RANGE_WORDS[r].high]) assert.ok(l.split(" ").length <= 4 && !/:$/.test(l), l);
  // Now and its 24h chip are the marks' (hub-marks-v3): Dec 2, $184.31, -0.64%
  assert.equal(usdPrice(markPx), "$184.31");
  assert.equal(signedPct(markPx / prevDayPx - 1, 2), "-0.64%");
});

test("svg text: captions and labels are 1 to 3 words (numbers and dates aside), no sentences", () => {
  // a word has a letter and is not a month, a date or a number with its unit ("300K", "11.8d")
  const words = (s) =>
    s
      .split(/[\s,]+/)
      .filter((w) => /[A-Za-z]/.test(w) && !/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.test(w) && !/^[$+-]?[\d.,]+[KMBd%]?$/.test(w)).length;
  for (const w of [1000, 520, 324]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
      for (const n of m.nodes.filter((x) => x.t === "text")) assert.ok(words(n.s) <= 3, `${w} ${range}: "${n.s}"`);
    }
  }
  assert.equal(layoutTaoPrice({ candles: [], range: "90D", halving: FIRST_HALVING, partial: false }, 1000).nodes[0].s, "No candles");
});

test("svg summary and table: plain words from the range's own numbers", () => {
  // the svg's <desc> (never shown): one sentence from the tiles' numbers
  assert.equal(taoAnswer(candles, "90D"), "Down 18.3% over 90 days; highest trade $341.48 on Sep 26, lowest $165.47 on Nov 21.");
  assert.equal(taoAnswer(candles, "30D"), "Down 17.5% over 30 days; highest trade $239.98 on Nov 4, lowest $165.47 on Nov 21.");
  assert.match(taoAnswer(candles, "ALL"), /^Down 71\.5% since it listed on Hyperliquid on Feb 19, 2024; highest trade \$786\.61 on .+, lowest \$120\.35 on .+\.$/);
  for (const r of TAO_RANGES) assert.equal(taoAnswer(candles, r).split(". ").length, 1, `${r}: one sentence`);
  assert.deepEqual(TAO_RANGES.map((r) => RANGE_WORDS[r].table), ["the last 30 days", "the last 90 days", "the past year", "since listing"]);
  const rows = taoTableRows(candles, "90D", true);
  assert.equal(rows.length, 90);
  assert.deepEqual(rows[0], ["Dec 2, 2026, in progress", "$181.81", "$185.15", "$179.89", "$184.25", "17,290"]);
  assert.equal(rows.at(-1)[0], "Sep 4, 2026");
  for (const s of [taoAnswer(candles, "1Y"), ...rows.flat()]) assert.ok(!/[–—]/.test(s));
});

// Dec 14, 2026: the 5th tile (From record close) and the 50D and 200D lines (PLAN 3.1)
const completed = candles.slice(0, -1); // the Dec 2 candle is still open in the fixture
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

test("record close: the highest completed daily close (not the highest wick), the earliest on a tie; today's open candle never counts", () => {
  const rec = highestClose(candles, true);
  assert.deepEqual(rec, { t: Date.parse("2024-03-07"), close: 731.62 });
  // the wick is higher and on another day: the tile measures from a close, as the BTC panel's From record close
  const wick = candles.reduce((a, k) => (k[2] > a[2] ? k : a));
  assert.equal(wick[2], 786.61);
  assert.notEqual(wick[0], rec.t);
  assert.equal(Math.max(...completed.map((k) => k[4])), 731.62, "by hand");
  // an open candle above the record is not a record yet; once closed it is
  const hot = [...completed, [candles.at(-1)[0], 700, 800, 690, 799, 1]];
  assert.equal(highestClose(hot, true).close, 731.62);
  assert.equal(highestClose(hot, false).close, 799);
  // a tie keeps the first day
  const tie = [...completed, [candles.at(-1)[0], 700, 740, 690, 731.62, 1]];
  assert.equal(highestClose(tie, false).t, Date.parse("2024-03-07"));
  assert.equal(highestClose([], false), null);
  // the tile: Now against it, with the close and its day under it ("$731.62, Mar 7, 2024")
  const tile = recordTile(candles, true, markPx);
  assert.equal(tile.close, 731.62);
  assert.equal(signedPct(tile.change, 1), "-74.8%");
  assert.equal((markPx / 731.62 - 1).toFixed(6), tile.change.toFixed(6), "by hand");
  assert.equal(recordTile(candles, true, null).change, null, "no price now: n/a, the close still known");
});

test("50D and 200D averages: the mean of the last N completed closes, null before N; today's open candle repeats yesterday's", () => {
  const { d50, d200 } = closeAverages(candles, true);
  assert.equal(d50.length, candles.length);
  assert.equal(d200.length, candles.length);
  const last = completed.length - 1;
  assert.ok(Math.abs(d50[last] - mean(completed.slice(-50).map((k) => k[4]))) < 1e-9, "50D by hand");
  assert.ok(Math.abs(d200[last] - mean(completed.slice(-200).map((k) => k[4]))) < 1e-9, "200D by hand");
  assert.equal(usdPrice(d50[last]), "$223.94");
  assert.equal(usdPrice(d200[last]), "$231.78");
  // today's open candle carries yesterday's averages: a live tick never moves them
  assert.equal(d50.at(-1), d50[last]);
  assert.equal(d200.at(-1), d200[last]);
  // every day: the mean of the N closes ending that day, by hand
  for (const i of [49, 120, 199, 500, last]) {
    assert.ok(Math.abs(d50[i] - mean(candles.slice(i - 49, i + 1).map((k) => k[4]))) < 1e-9, `50D on day ${i}`);
    if (i >= 199) assert.ok(Math.abs(d200[i] - mean(candles.slice(i - 199, i + 1).map((k) => k[4]))) < 1e-9, `200D on day ${i}`);
  }
  assert.equal(d50[48], null, "fewer than 50 closes: no average");
  assert.equal(d200[198], null, "fewer than 200 closes: no average");
  // a missing value voids every window it is in
  assert.deepEqual(movingAverage([1, 2, null, 4, 5, 6], 2), [null, 1.5, null, null, 4.5, 5.5]);
  // without an open candle the last close counts
  const closed = closeAverages(completed, false);
  assert.equal(closed.d50.at(-1), d50[last]);
});

test("50D and 200D lines: drawn on 90D, 1Y and ALL only, never on 30D; solid paths, no key colour of a series", () => {
  assert.deepEqual(AVG_RANGES, ["90D", "1Y", "ALL"]);
  assert.deepEqual(AVG_LABELS, { d50: "50D avg", d200: "200D avg" });
  const avgs = taoAverages(candles, true);
  for (const w of [1000, 760, 324]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true, avgs }, w);
      const lines = m.nodes.filter((n) => n.t === "path" && /^tao-a(50|200)$/.test(n.c));
      if (range === "30D") {
        assert.equal(lines.length, 0, `${w} 30D: no average lines`);
        assert.ok(m.hits.every((h) => !h.tip.rows.some((r) => /avg$/.test(r.b ?? ""))), `${w} 30D: no average in the tooltip`);
        assert.equal(taoTableRows(candles, range, true, avgs)[0].length, 6, "30D: no average columns");
      } else {
        assert.deepEqual(lines.map((n) => n.c), ["tao-a50", "tao-a200"], `${w} ${range}`);
        // straight segments only (moves and lines, read back from the short form): the first run has a line
        const plain = (d) => {
          const c = pathCommands(d);
          return c.length > 1 && c[0].c === "M" && c[1].c === "L" && c.every((p) => p.c === "M" || p.c === "L");
        };
        assert.ok(lines.every((n) => plain(n.d)), `${w} ${range}: plain line paths`);
        // drawn under the price marks, inside the price pane
        const first = m.nodes.findIndex((n) => /^tao-a/.test(n.c ?? ""));
        const marks = m.nodes.findIndex((n) => /m-wick|m-up|m-down/.test(n.c ?? ""));
        assert.ok(first < marks, `${w} ${range}: lines under the price`);
        const ys = lines.flatMap((n) => pathPoints(n.d).map((p) => p[1]));
        assert.ok(ys.every((y) => y >= 0 && y <= (w < 600 ? 318 : 462)), `${w} ${range}: inside the figure`);
        assert.equal(taoTableRows(candles, range, true, avgs)[0].length, 8, `${range}: the 50D and 200D columns`);
      }
    }
  }
  // the table: after Close, before Volume, today's open day at yesterday's averages
  assert.deepEqual(taoTableRows(candles, "90D", true, avgs)[0], ["Dec 2, 2026, in progress", "$181.81", "$185.15", "$179.89", "$184.25", "$223.94", "$231.78", "17,290"]);
  // the layout works out the averages itself when none are passed (the server's figure)
  assert.deepEqual(layoutTaoPrice({ candles, range: "1Y", halving: FIRST_HALVING, partial: true }, 1000), layoutTaoPrice({ candles, range: "1Y", halving: FIRST_HALVING, partial: true, avgs }, 1000));
});

// ---------- the B2 review (Dec 14, 2026): each test here fails on the code before its fix, or on a one line break of
// what it guards (a column shifted a day, the axis without the averages)

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("B2 review: every table row's 50D and 200D cells are that day's own averages, by hand; new before 50 or 200 closes, never n/a", () => {
  const avgs = taoAverages(candles, true);
  const byHand = (j, n) => (j + 1 >= n ? usdPrice(mean(candles.slice(j + 1 - n, j + 1).map((k) => k[4]))) : "new");
  for (const range of AVG_RANGES) {
    const slice = sliceRange(candles, range);
    const first = candles.length - slice.length;
    const rows = taoTableRows(candles, range, true, avgs).reverse();
    assert.equal(rows.length, slice.length, range);
    for (let i = 0; i < slice.length; i++) {
      // the open candle (today) carries yesterday's averages
      const j = first + i === candles.length - 1 ? first + i - 1 : first + i;
      assert.equal(rows[i][4], usdPrice(slice[i][4]), `${range} row ${i}: the close`);
      assert.equal(rows[i][5], byHand(j, 50), `${range} ${iso(slice[i][0])}: 50D`);
      assert.equal(rows[i][6], byHand(j, 200), `${range} ${iso(slice[i][0])}: 200D`);
    }
    assert.ok(!rows.flat().includes("n/a"), `${range}: no n/a`);
  }
  // a one day shift would show: the 50D differs from the day before's on most rows
  const rows = taoTableRows(candles, "1Y", true, avgs).reverse();
  assert.ok(rows.filter((r, i) => i > 0 && r[5] !== rows[i - 1][5]).length > 300);
  // ALL: TAO's first 49 days have no 50D, its first 199 no 200D
  const all = taoTableRows(candles, "ALL", true, avgs).reverse();
  assert.equal(all.filter((r) => r[5] === "new").length, 49);
  assert.equal(all.filter((r) => r[6] === "new").length, 199);
  assert.equal(taoPriceMod.AVG_NEW, "new");
  // the caption says so on ALL, only where the average columns are (taoTableCaption, the panel's own caption)
  assert.match(taoPriceMod.taoTableCaption(candles, "ALL", true), /newest first; new before 50 or 200 closes$/);
  assert.ok(!/new before/.test(taoPriceMod.taoTableCaption(candles, "1Y", true)));
  assert.ok(!/new before/.test(taoPriceMod.taoTableCaption(candles, "30D", false)));
  assert.match(read("app/(swarm)/swarm/hub/_components/charts/TaoPrice.tsx"), /caption=\{taoTableCaption\(candles, range, lines, h0\)\}/);
});

test("B2 review: the price axis stretches to hold the average lines when the price falls far under them", () => {
  // 400 days at $400, then 90 at $200: on 90D the candles span $198 to $202, the 200D runs $399 down to $310
  const t0 = Date.parse("2025-08-01T00:00:00Z");
  const synth = Array.from({ length: 490 }, (_, i) => {
    const p = i < 400 ? 400 : 200;
    return [t0 + i * DAY_MS, p, p * 1.01, p * 0.99, p, 1000];
  });
  const avgs = taoAverages(synth, false);
  for (const [w, bottom] of [[1000, 362], [760, 362], [358, 242], [300, 242]]) {
    for (const range of ["90D", "1Y"]) {
      const m = layoutTaoPrice({ candles: synth, range, halving: FIRST_HALVING, partial: false, avgs }, w);
      const lines = m.nodes.filter((n) => n.t === "path" && /^tao-a(50|200)$/.test(n.c));
      assert.equal(lines.length, 2, `${w} ${range}`);
      const ys = lines.flatMap((n) => pathPoints(n.d).map((p) => p[1]));
      // inside the price pane (22 to 362 px, 242 on phones), the highest average near its top
      assert.ok(ys.every((y) => y >= 22 - 0.5 && y <= bottom + 0.5), `${w} ${range}: ${Math.min(...ys)} to ${Math.max(...ys)}`);
      assert.ok(Math.min(...ys) <= 22 + (bottom - 22) * 0.1, `${w} ${range}: the axis reaches the averages`);
      // and the axis labels a price above the candles
      assert.ok(m.nodes.some((n) => n.t === "text" && /^\$\d/.test(n.s) && Number(n.s.replace(/[$,]/g, "")) >= 300), `${w} ${range}: a $300+ label`);
    }
  }
});

test("B2 review: the averages are solid and legible (2 px tick colour, 1 px reference), keys in whole pixels; no context grey", () => {
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const block = css.slice(0, css.indexOf("TAO vs BTC (tb- classes"));
  assert.match(css, /\.c-svg \.tao-a50 \{ stroke: var\(--viz-tick\); stroke-width: 2px; \}/);
  assert.match(css, /\.c-svg \.tao-a200 \{ stroke: var\(--viz-ref\); stroke-width: 1px; \}/);
  assert.match(css, /\.tao-p \.lk-line\.k-tick \{ border-top-width: 2px; \}/);
  assert.match(css, /\.tao-p \.lk-line\.k-ref, \.tb-p \.lk-line\.k-ref \{ border-top-width: 1px; \}/);
  assert.ok(!/\.tao-a(50|200)[^}]*--viz-other|\.tao-p \.lk-line\.k-other/.test(css), "never the context grey (2.04:1)");
  assert.ok(!/border-top-width: \d+\.\d+px/.test(block), "a border's width rounds down to whole pixels");
  // both tokens read at least 4.5:1 on the panel
  const tokens = read("app/(swarm)/swarm/hub/viz-tokens.css");
  const hex = (name) => tokens.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))[1];
  const lum = (h) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  for (const t of ["viz-tick", "viz-ref"]) assert.ok(ratio(hex(t), hex("viz-surface")) >= 4.5, `${t} ${ratio(hex(t), hex("viz-surface")).toFixed(2)}:1`);
  const tsx = read("app/(swarm)/swarm/hub/_components/charts/TaoPrice.tsx");
  assert.match(tsx, /\{ label: AVG_LABELS\.d50, key: "tick", shape: "line" \},\s*\{ label: AVG_LABELS\.d200, key: "ref", shape: "line" \}/);
});

test("B2 review: TAO price keeps one row of five tiles from a 640 px panel body, short labels under 880 px, one height at every range", () => {
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  assert.match(css, /\.tao-p \.tiles\[data-n="5"\] \{ grid-template-columns: minmax\(0, 1\.4fr\) repeat\(4, minmax\(0, 1fr\)\); \}\n@container \(max-width: 639px\) \{\n  \.tao-p \.tiles\[data-n="5"\] \{ grid-template-columns: repeat\(6, minmax\(0, 1fr\)\); \}/);
  const narrow = css.slice(css.indexOf("@container (max-width: 879px) {\n  .tao-p .tile-kl"));
  assert.match(narrow, /^@container \(max-width: 879px\) \{\n  \.tao-p \.tile-kl:has\(\+ \.tile-ks\) \{ position: absolute;[^}]+\}\n  \.tao-p \.tile-ks \{ display: inline; \}\n\}/);
  // every range's two labels are short ones ("All change" and "All high" on ALL since Dec 15, 2026), so none needs a
  // shorter form under 880 px; From record close still has one ("From record")
  for (const r of TAO_RANGES) for (const l of [RANGE_WORDS[r].change, RANGE_WORDS[r].high]) assert.ok(l.length <= 10, l);
  const tsx = read("app/(swarm)/swarm/hub/_components/charts/TaoPrice.tsx");
  assert.match(tsx, /\{ label: words\.change, value: /);
  assert.match(tsx, /\{ label: words\.high, value: /);
  assert.match(tsx, /label: "From record close",\n\s+short: "From record",/);
  // the record tile says its basis at every width: "close $731.62, Mar 7, 2024"
  assert.match(tsx, /sub: record \? `close \$\{usdPrice\(record\.close\)\}, \$\{utcDate\(record\.t\)\.replace\(\/ \/g, "\\u00a0"\)\}` : undefined,/);
});
