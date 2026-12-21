// TAO price made the same as TAO vs BTC (Jesus, Dec 15, 2026: "tao price & tao vs btc should be the same"): TAO price's
// ALL reaches back to Mar 4, 2023 on MEXC's spot candles (lib/hub/taoEarly.ts) then Hyperliquid's, as TAO vs BTC's and
// TAO DCA's do; both panels have the same ranges and default, draw their averages on the same ranges and carry the
// same source line in the same place. On the real Dec 2, 2026 TAO and Dec 3, 2026 BTC daily candles (tests/fixtures/hub)
// with the committed seed; every number checked against one worked out here by hand from the raw candles.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { DAY_MS, RANGE_DAYS, TAO_DEFAULT_RANGE, TAO_RANGES, highestClose, parseCandles, sliceRange, withEarlyCandles } from "../lib/hub/candles.ts";
import {
  AVG_RANGES,
  SOURCE_EARLY,
  TAO_SOURCE,
  averagesNow,
  isEarly,
  layoutTaoPrice,
  rangeSpan,
  recordTile,
  taoAnswer,
  taoAverages,
  taoRange,
  taoSource,
  taoSourceLines,
  taoTableCaption,
  taoTableRows,
  taoTiles,
  volumeBinDays,
  volumeBins,
} from "../lib/hub/charts/taoPrice.ts";
import {
  TAO_BTC_DAYS,
  TAO_BTC_DEFAULT,
  TAO_BTC_RANGES,
  TAO_BTC_SOURCE,
  avgDrawn,
  layoutTaoBtc,
  rangePoints,
  ratioDays,
  taoBtcSeries,
  taoBtcSource,
  taoBtcStats,
  taoBtcHow,
  taoBtcTable,
} from "../lib/hub/charts/taoBtc.ts";
import { DCA_SOURCE_EARLY } from "../lib/hub/charts/dca.ts";
import { bittensorDefinitions } from "../lib/hub/definitions.ts";
import { FIRST_HALVING } from "../lib/hub/bittensor.ts";
import { btcDays } from "../lib/hub/btcDaily.ts";
import { EARLY_BTC, EARLY_D0, EARLY_TAO, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO_OPEN, EARLY_TAO_VOL } from "../lib/hub/taoEarly.ts";
import { taoDec2 } from "./hub-bt-fixtures.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const ms = (isoDay) => Date.parse(`${isoDay}T00:00:00Z`);
const words = (s) => s.trim().split(/\s+/).length;

const { candles, asOf, markPx, prevDayPx } = taoDec2();
const EARLY = { d0: EARLY_D0, o: EARLY_TAO_OPEN, h: EARLY_TAO_HIGH, l: EARLY_TAO_LOW, c: EARLY_TAO, v: EARLY_TAO_VOL };
const joined = withEarlyCandles(candles, EARLY);
const all = joined.candles;
const h0 = joined.h0;
const avgs = taoAverages(all, true);
const hlAvgs = taoAverages(candles, true);
const at = (isoDay) => all.findIndex((k) => iso(k[0]) === isoDay);
const input = (range, c = all, a = avgs, h = h0) => ({ candles: c, range, halving: FIRST_HALVING, partial: true, avgs: a, h0: h });

// by hand: the mean of the `n` completed closes up to day i (the last candle is today's, open: it carries yesterday's)
function byHand(c, i, n) {
  const k = Math.min(i, c.length - 2);
  if (k + 1 < n) return null;
  let s = 0;
  for (let j = k - n + 1; j <= k; j++) s += c[j][4];
  return s / n;
}

test("ranges: both panels have the same four ranges, the same default (1Y), the same day counts and average ranges", () => {
  assert.deepEqual(TAO_RANGES, ["30D", "90D", "1Y", "ALL"]);
  assert.equal(TAO_BTC_RANGES, TAO_RANGES, "one list, not a copy that can drift");
  assert.equal(TAO_DEFAULT_RANGE, "1Y");
  assert.equal(TAO_BTC_DEFAULT, TAO_DEFAULT_RANGE);
  assert.equal(TAO_BTC_DAYS, RANGE_DAYS);
  assert.deepEqual(AVG_RANGES, ["90D", "1Y", "ALL"]);
  for (const r of TAO_RANGES) assert.equal(avgDrawn(r), AVG_RANGES.includes(r), r);
  // the source words: TAO DCA's for a range that starts on MEXC's days, at most 5 words, no full stop
  assert.equal(SOURCE_EARLY, DCA_SOURCE_EARLY);
  assert.equal(SOURCE_EARLY, "MEXC spot, then Hyperliquid perp");
  for (const s of [SOURCE_EARLY, TAO_SOURCE, TAO_BTC_SOURCE]) assert.ok(words(s) <= 5 && !/[.!?]$/.test(s) && !/[–—]/.test(s), s);
});

test("withEarlyCandles: MEXC's 352 candles in front of Hyperliquid's first, each day once, Hyperliquid's untouched", () => {
  assert.equal(all.length, 352 + 1018);
  assert.equal(h0, candles[0][0]);
  assert.equal(iso(h0), "2024-02-19");
  assert.deepEqual(all[0], [ms("2023-03-04"), 100.48, 106.97, 95, 101, 41397.29]);
  assert.deepEqual(all[351], [ms("2024-02-18"), 655.84, 664.17, 620.02, 637.31, 15613.37]);
  for (let i = 0; i < 352; i++) assert.deepEqual(all[i], [(EARLY_D0 + i) * DAY_MS, EARLY_TAO_OPEN[i], EARLY_TAO_HIGH[i], EARLY_TAO_LOW[i], EARLY_TAO[i], EARLY_TAO_VOL[i]]);
  for (let i = 0; i < candles.length; i++) assert.equal(all[352 + i], candles[i], "the same Hyperliquid candle");
  for (let i = 1; i < all.length; i++) assert.equal(all[i][0] - all[i - 1][0], DAY_MS, "one candle a day, no gap at the joint");
  // the joined candles pass the same checks as Hyperliquid's
  assert.equal(parseCandles(all.map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v }))).length, all.length);
  assert.ok(all.every((k) => isEarly(k[0], h0) === k[0] < ms("2024-02-19")));
});

test("withEarlyCandles: Hyperliquid wins an overlap; a bad MEXC candle is left out, never mended; nothing earlier, nothing added", () => {
  const d0 = 100;
  const row = (d, c) => [d * DAY_MS, c, c + 1, c - 1, c, 10];
  const hl = [row(103, 50), row(104, 51)];
  const early = { d0, o: [10, 11, 12, 13, 14], h: [11, 12, 13, 14, 15], l: [9, 10, 11, 12, 13], c: [11, 12, 13, 14, 15], v: [1, 2, 3, 4, 5] };
  const j = withEarlyCandles(hl, early);
  assert.deepEqual(j.candles.map((k) => k[0] / DAY_MS), [100, 101, 102, 103, 104]);
  assert.equal(j.candles[3], hl[0], "day 103 is Hyperliquid's, not MEXC's 13 to 14");
  assert.equal(j.h0, 103 * DAY_MS);
  // high under the close, a negative volume, a NaN close, a zero low: each such day is left out
  const bad = { d0, o: [10, 11, 12], h: [11, 10, 13], l: [9, 10, 11], c: [11, 12, 13], v: [1, 2, -3] };
  assert.deepEqual(withEarlyCandles(hl, bad).candles.map((k) => k[0] / DAY_MS), [100, 103, 104]);
  assert.deepEqual(withEarlyCandles(hl, { ...early, c: [NaN, 12, 13, 14, 15] }).candles.map((k) => k[0] / DAY_MS), [101, 102, 103, 104]);
  assert.deepEqual(withEarlyCandles(hl, { ...early, l: [0, 10, 11, 12, 13] }).candles.map((k) => k[0] / DAY_MS), [101, 102, 103, 104]);
  // Hyperliquid's first day before the seed's first, no Hyperliquid candle, or no day number: the candles as they are
  assert.deepEqual(withEarlyCandles([row(99, 5)], early), { candles: [row(99, 5)], h0: null });
  assert.deepEqual(withEarlyCandles([], early), { candles: [], h0: null });
  assert.deepEqual(withEarlyCandles(hl, { ...early, d0: 100.5 }), { candles: hl, h0: null });
});

test("TAO price ALL from Mar 4, 2023: the change, the high and low trade, the answer, by hand from the raw candles", () => {
  const r = taoRange(all, "ALL");
  assert.equal(r.slice.length, 1370);
  assert.equal(iso(r.slice[0][0]), "2023-03-04");
  // the change from the range's first open to the last price; the highest and lowest trade over every candle
  const hi = all.reduce((a, k) => (k[2] > a[2] ? k : a));
  const lo = all.reduce((a, k) => (k[3] < a[3] ? k : a));
  assert.equal(r.stats.change, all.at(-1)[4] / 100.48 - 1);
  assert.equal(r.stats.change.toFixed(3), "0.834");
  assert.deepEqual([r.stats.high, iso(r.stats.highT)], [hi[2], iso(hi[0])]);
  assert.deepEqual([r.stats.high, iso(r.stats.highT)], [786.61, "2024-04-11"]);
  assert.deepEqual([r.stats.low, iso(r.stats.lowT)], [lo[3], iso(lo[0])]);
  assert.deepEqual([r.stats.low, iso(r.stats.lowT)], [29, "2023-05-08"]);
  assert.deepEqual(taoTiles(all, "ALL"), { change: r.stats.change, high: 786.61, highT: ms("2024-04-11") });
  assert.equal(
    taoAnswer(all, "ALL", h0),
    "Up 83.4% since Mar 4, 2023 (MEXC spot); highest trade $786.61 on Apr 11, 2024, lowest $29.00 on May 8, 2023 (MEXC).",
  );
  // without the seed, as before
  assert.equal(taoAnswer(candles, "ALL"), "Down 71.5% since it listed on Hyperliquid on Feb 19, 2024; highest trade $786.61 on Apr 11, 2024, lowest $120.35 on Oct 10, 2025.");
  // the record close is Hyperliquid's Mar 7, 2024 either way: MEXC's best close was 670.10 on Feb 15, 2024
  assert.deepEqual(highestClose(all, true), highestClose(candles, true));
  assert.deepEqual(highestClose(all, true), { t: ms("2024-03-07"), close: 731.62 });
  assert.equal(Math.max(...EARLY_TAO), 670.1);
  assert.equal(EARLY_TAO.indexOf(670.1), ms("2024-02-15") / DAY_MS - EARLY_D0);
  assert.deepEqual(recordTile(all, true, markPx), recordTile(candles, true, markPx));
});

test("TAO price 50D and 200D across the joint: the mean of the last 50 or 200 completed closes, MEXC's then Hyperliquid's, by hand", () => {
  assert.equal(avgs.d50.length, all.length);
  // the first 50D on Apr 22, 2023 (MEXC's 50th close), the first 200D on Sep 19, 2023 (its 200th)
  assert.equal(avgs.d50[at("2023-04-21")], null);
  assert.equal(avgs.d200[at("2023-09-18")], null);
  for (const d of ["2023-04-22", "2023-09-19", "2024-02-18", "2024-02-19", "2024-04-08", "2024-09-05", "2026-12-01", "2026-12-02"]) {
    const i = at(d);
    for (const [n, arr] of [[50, avgs.d50], [200, avgs.d200]]) {
      const want = byHand(all, i, n);
      if (want === null) assert.equal(arr[i], null, `${d} ${n}D`);
      else assert.ok(Math.abs(arr[i] - want) < 1e-9, `${d} ${n}D ${arr[i]} vs ${want}`);
    }
  }
  assert.equal(avgs.d50[at("2023-04-22")].toFixed(2), "68.90");
  assert.equal(avgs.d200[at("2023-09-19")].toFixed(5), "59.37565");
  assert.deepEqual([avgs.d50[at("2024-02-19")].toFixed(2), avgs.d200[at("2024-02-19")].toFixed(2)], ["377.32", "196.19"]);
  // from Sep 5, 2024 (Hyperliquid's 200th completed day) every average is Hyperliquid's alone, as before the seed
  for (let i = at("2024-09-05"); i < all.length; i++) {
    assert.ok(Math.abs(avgs.d50[i] - hlAvgs.d50[i - 352]) < 1e-9 && Math.abs(avgs.d200[i] - hlAvgs.d200[i - 352]) < 1e-9, iso(all[i][0]));
  }
  // before the seed Hyperliquid's first 200D was Sep 5, 2024; now Feb 19, 2024 already has one
  assert.equal(hlAvgs.d200[198], null);
  assert.equal(iso(candles[199][0]), "2024-09-05");
  // the averages now, the cross and now against the 200D: the last days', Hyperliquid's, unchanged
  assert.deepEqual(averagesNow(all, avgs, true, markPx), averagesNow(candles, hlAvgs, true, markPx));
  const now = averagesNow(all, avgs, true, markPx);
  assert.deepEqual([now.d50.toFixed(4), now.d200.toFixed(5), iso(now.cross.t), now.cross.under, (now.vs200 * 100).toFixed(1)], ["223.9384", "231.77685", "2026-11-26", true, "-20.5"]);
});

test("TAO price ALL table and words: MEXC's rows by hand, new before 50 or 200 closes, the caption, How's source lines", () => {
  const rows = taoTableRows(all, "ALL", true, avgs);
  assert.equal(rows.length, 1370);
  const oldest = [...rows].reverse();
  assert.deepEqual(oldest[0], ["Mar 4, 2023", "$100.48", "$106.97", "$95.00", "$101.00", "new", "new", "41,397"]);
  assert.deepEqual(oldest[at("2023-05-08")].slice(0, 5), ["May 8, 2023", "$42.63", "$44.50", "$29.00", "$40.73"]);
  assert.deepEqual(oldest[351], ["Feb 18, 2024", "$655.84", "$664.17", "$620.02", "$637.31", "$369.83", "$193.32", "15,613"]);
  assert.deepEqual(oldest[352], ["Feb 19, 2024", "$645.44", "$648.94", "$597.87", "$641.11", "$377.32", "$196.19", "2,083"]);
  assert.equal(oldest.filter((r) => r[5] === "new").length, 49);
  assert.equal(oldest.filter((r) => r[6] === "new").length, 199);
  assert.equal(
    taoTableCaption(all, "ALL", true, h0),
    "TAO daily prices, 50D and 200D averages, in US dollars and volume in TAO, since Mar 4, 2023, newest first; new before 50 or 200 closes; MEXC spot candles to Feb 18, 2024, Hyperliquid's from Feb 19, 2024",
  );
  assert.equal(taoTableCaption(all, "1Y", true, h0), "TAO daily prices, 50D and 200D averages, in US dollars and volume in TAO, the past year, newest first");
  assert.equal(taoTableCaption(all, "30D", false, h0), "TAO daily prices in US dollars and volume in TAO, the last 30 days, newest first");
  // the source line in the key row: TAO DCA's words on ALL, Hyperliquid's on the rest
  assert.equal(taoSource(sliceRange(all, "ALL"), h0), SOURCE_EARLY);
  for (const r of ["30D", "90D", "1Y"]) assert.equal(taoSource(sliceRange(all, r), h0), TAO_SOURCE, r);
  assert.equal(taoSource(sliceRange(candles, "ALL"), null), TAO_SOURCE);
  assert.equal(rangeSpan(sliceRange(all, "ALL"), "ALL", h0), "since Mar 4, 2023");
  assert.equal(rangeSpan(sliceRange(candles, "ALL"), "ALL", null), "since it listed on Hyperliquid");
  // How to read this: Hyperliquid's and MEXC's lines with their spans (as TAO vs BTC's), one Prices line without the seed
  assert.deepEqual(taoSourceLines(all, h0), [
    { term: "Hyperliquid", text: "TAO perp, UTC daily candles and volume from Feb 19, 2024" },
    { term: "MEXC spot", text: "TAO/USDT, UTC daily candles and volume to Feb 18, 2024" },
  ]);
  assert.deepEqual(taoSourceLines(candles, null), [{ term: "Prices", text: "Hyperliquid's TAO perpetual, UTC daily candles and volume" }]);
  for (const s of [taoTableCaption(all, "ALL", true, h0), taoAnswer(all, "ALL", h0), ...taoSourceLines(all, h0).map((x) => x.text)]) assert.ok(!/[–—]/.test(s), s);
});

test("TAO price 30D, 90D and 1Y are exactly as before: only ALL reaches the seed", () => {
  for (const r of ["30D", "90D", "1Y"]) {
    assert.deepEqual(taoRange(all, r), taoRange(candles, r), r);
    assert.deepEqual(taoTableRows(all, r, true, avgs), taoTableRows(candles, r, true, hlAvgs), r);
    assert.equal(taoAnswer(all, r, h0), taoAnswer(candles, r), r);
    assert.equal(taoTableCaption(all, r, AVG_RANGES.includes(r), h0), taoTableCaption(candles, r, AVG_RANGES.includes(r)), r);
    for (const w of [1000, 760, 324]) {
      assert.deepEqual(layoutTaoPrice(input(r), w), layoutTaoPrice(input(r, candles, hlAvgs, undefined), w), `${r} ${w}`);
    }
  }
});

test("volume at the joint: bins counted from Feb 19, 2024 both ways, so no bar mixes MEXC's volume with Hyperliquid's", () => {
  // by hand: 10 candles, 3 a bar, the joint at 4: [0], [1..3], [4..6], [7..9]; without one, from the first candle
  assert.deepEqual(volumeBins(10, 3, 4), [{ i0: 0, i1: 0 }, { i0: 1, i1: 3 }, { i0: 4, i1: 6 }, { i0: 7, i1: 9 }]);
  assert.deepEqual(volumeBins(10, 3), [{ i0: 0, i1: 2 }, { i0: 3, i1: 5 }, { i0: 6, i1: 8 }, { i0: 9, i1: 9 }]);
  assert.deepEqual(volumeBins(9, 3, 6), [{ i0: 0, i1: 2 }, { i0: 3, i1: 5 }, { i0: 6, i1: 8 }]);
  assert.deepEqual(volumeBins(3, 1, 2), [{ i0: 0, i1: 0 }, { i0: 1, i1: 1 }, { i0: 2, i1: 2 }]);
  for (const bin of [1, 7, 14, 30]) {
    const b = volumeBins(1370, bin, 352);
    assert.equal(b[0].i0, 0);
    assert.equal(b.at(-1).i1, 1369);
    for (let k = 1; k < b.length; k++) assert.equal(b[k].i0, b[k - 1].i1 + 1, "every candle in one bar");
    assert.ok(b.every((x) => x.i1 < 352 || x.i0 >= 352), `${bin}: no bar across the joint`);
    assert.ok(b.every((x) => x.i1 - x.i0 + 1 <= bin));
  }
  // the ALL chart: weekly bars (a day under 2.5 px), MEXC's in front; the tooltip says whose candle and volume
  for (const [w, bars] of [[1000, 197], [760, 197], [324, 99]]) {
    const m = layoutTaoPrice(input("ALL"), w);
    assert.ok(!/NaN|Infinity|gold|#F5C542/i.test(JSON.stringify(m)), `${w}`);
    assert.equal(m.nodes.filter((n) => n.t === "rect" && /tao-vol/.test(n.c)).length, bars, `${w}`);
    assert.equal(m.hits.length, 1370);
    assert.equal(m.hits[0].tip.name, "Mar 4, 2023, MEXC close (UTC day)");
    assert.deepEqual(m.hits[0].tip.rows.map((r) => r.b), ["open", "high", "low", "volume, MEXC spot"]);
    assert.equal(m.hits[351].tip.name, "Feb 18, 2024, MEXC close (UTC day)");
    assert.equal(m.hits[352].tip.name, "Feb 19, 2024, close (UTC day)");
    assert.ok(!m.hits[352].tip.rows.some((r) => /MEXC/.test(r.b ?? "")));
  }
  assert.equal(volumeBinDays(1), 7);
});

// ---------- TAO vs BTC: the same ranges, the 200D on the same ranges as TAO price's averages, the same source line

const btcCandles = parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles);
const btcAsOf = Date.parse("2026-12-03T21:47:23Z");
const btc = btcDays(btcCandles);
const series = taoBtcSeries(candles, asOf, btc, btcAsOf, { d0: EARLY_D0, tao: EARLY_TAO, btc: EARLY_BTC });
const days = ratioDays(series);
const TODAY = ms("2026-12-02") / DAY_MS;
const btcBy = new Map(btc);
const stats = taoBtcStats(days, { tao: markPx, btc: btcBy.get(TODAY), at: asOf, taoPrev: prevDayPx, btcPrev: btcBy.get(TODAY - 1) });

test("TAO vs BTC: 30D draws no 200D (no line, no crosshair row, no table column), as TAO price's averages; the source line", () => {
  for (const r of TAO_BTC_RANGES) {
    const pts = rangePoints(days, stats, r);
    const avg = avgDrawn(r);
    for (const w of [1000, 760, 324]) {
      const m = layoutTaoBtc(pts, w, avg);
      assert.ok(!/NaN|Infinity|gold|#F5C542/i.test(JSON.stringify(m)), `${r} ${w}`);
      assert.deepEqual(m.nodes.filter((x) => x.t === "path").map((x) => x.c), avg ? ["tao-a200", "viz-price"] : ["viz-price"], `${r} ${w}`);
      assert.equal(m.hits.at(-1).tip.rows.some((x) => x.b === "200D avg"), avg, `${r} ${w}`);
    }
    const t = taoBtcTable(pts, r);
    assert.equal(t.columns.length, avg ? 5 : 4, r);
    assert.ok(t.rows.every((row) => row.length === t.columns.length), r);
    assert.equal(taoBtcSource(pts), r === "ALL" ? SOURCE_EARLY : TAO_BTC_SOURCE, r);
  }
  // 30D's scale follows the ratio alone: its lowest and highest label sit on the month's ratios, not the 200D's
  const m30 = layoutTaoBtc(rangePoints(days, stats, "30D"), 1000, false);
  const withAvg = layoutTaoBtc(rangePoints(days, stats, "30D"), 1000, true);
  assert.notDeepEqual(m30.nodes.filter((x) => x.t === "text" && /^0\.\d+$/.test(x.s)).map((x) => x.s), withAvg.nodes.filter((x) => x.t === "text" && /^0\.\d+$/.test(x.s)).map((x) => x.s));
  assert.equal(taoBtcTable(rangePoints(days, stats, "30D"), "30D").caption, "TAO and BTC daily closes in US dollars, and TAO in BTC, the last 30 days, newest first; today at the live mids");
  assert.deepEqual(taoBtcTable(rangePoints(days, stats, "30D"), "30D").columns.map((c) => c.label), ["Day (UTC)", "TAO", "BTC", "TAO/BTC"]);
  // without the seed ALL is all Hyperliquid's
  assert.equal(taoBtcSource(rangePoints(ratioDays(taoBtcSeries(candles, asOf, btc, btcAsOf)), stats, "ALL")), TAO_BTC_SOURCE);
  assert.equal(taoBtcSource([]), TAO_BTC_SOURCE);
});

test("How's Days: the same count in both panels, completed days since Mar 4, 2023 (today's open candle is TAO price's last one open)", () => {
  // the browser review of rel7 (Dec 15, 2026) read 1,383 on TAO price against 1,382 on TAO vs BTC for the same span
  const ratioHow = Object.fromEntries(taoBtcHow(days, stats).map((x) => [x.term, x.text]));
  assert.equal(all.length - 1, days.length, "every completed TAO candle has its ratio day on the fixture");
  assert.equal(ratioHow.Days, `${(all.length - 1).toLocaleString("en-US")} since Mar 4, 2023`);
  const price = read("app/(swarm)/swarm/hub/_components/charts/TaoPrice.tsx");
  assert.match(price, /const done = candles\.length - \(partial \? 1 : 0\);/);
  assert.match(price, /\.\.\.\(done > 0\n\s+\? \[\n\s+\{\n\s+term: "Days",/);
  assert.match(price, /<span className="num">\{num\(done\)\}<\/span> since \{utcDate\(candles\[0\]\[0\]\)\}/);
  assert.match(price, /\{ term: "Range", text: `\$\{num\(n\)\} days\$\{partial \? ", last one open" : ""\}` \}/);
});

test("the two panels' markup: tiles, then the key row (key, source line, range toggle), chart, phone toggle, How and table", () => {
  const price = read("app/(swarm)/swarm/hub/_components/charts/TaoPrice.tsx");
  const ratio = read("app/(swarm)/swarm/hub/_components/charts/TaoBtc.tsx");
  const order = (src, marks) => {
    const at = marks.map((m) => src.indexOf(m));
    assert.ok(at.every((x) => x >= 0), marks.filter((m, i) => at[i] < 0).join(", "));
    for (let i = 1; i < at.length; i++) assert.ok(at[i] > at[i - 1], `${marks[i - 1]} before ${marks[i]}`);
  };
  order(price, ['<div className="c-top">', '<div className="c-bar tao-bar" data-avg={lines ? undefined : "off"}>', '<div className="tao-end">', "<SourceLine text={taoSource(slice, h0)} words={[SOURCE_EARLY, TAO_SOURCE]} />", '<div className="ctrls tao-ctl-top">{seg}</div>', "<ChartFigure", '<div className="ctrls tao-ctl-under">{seg}</div>', "how={<HowTo items={how} />}"]);
  order(ratio, ['<div className="c-top">', '<div className="c-bar tb-bar" data-avg={avg ? undefined : "off"}>', '<div className="tao-end">', "<SourceLine text={taoBtcSource(points)} words={[SOURCE_EARLY, TAO_BTC_SOURCE]} />", '<div className="ctrls tb-ctl-top">{seg}</div>', "<ChartFigure", '<div className="ctrls tb-ctl-under">{seg}</div>', "how={<HowTo items={how} />}"]);
  // one range for the panel's two views since Dec 16, 2026 (charts/TaoView.tsx): each view shows the one it is given
  assert.match(read("app/(swarm)/swarm/hub/_components/charts/TaoView.tsx"), /useState<TaoRange>\(TAO_DEFAULT_RANGE\)/);
  for (const src of [price, ratio]) {
    assert.ok(!/useState</.test(src), "no range state of its own");
    assert.match(src, /const \{ range, onRange \} = props;/);
    assert.match(src, /<Seg label="Time range" options=\{RANGE_OPTIONS\} value=\{range\} onChange=\{onRange\} \/>/);
  }
  assert.match(ratio, /layoutTaoBtc\(points, w, avg\)/);
  // the source line keeps its box as wide as its longer words: both drawn unseen from data attributes by ::before and
  // ::after, so the page's text holds only the selected range's words (review fixes, Dec 15, 2026: without styles the
  // two ran together, "Hyperliquid TAO perp daily candlesMEXC spot, then Hyperliquid perp")
  const line = read("app/(swarm)/swarm/hub/_components/charts/SourceLine.tsx");
  assert.match(line, /<p className="c-src tao-src" data-w0=\{words\[0\]\} data-w1=\{words\[1\]\}>\s*<span>\{text\}<\/span>\s*<\/p>/);
  assert.match(line, /words: readonly \[string, string\]/);
  assert.ok(!/\.map\(|aria-hidden/.test(line), "no other words in the markup");
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  assert.match(css, /\.tao-end \{ display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 16px; margin-left: auto; \}/);
  assert.match(css, /\.tao-src > span, \.tao-src::before, \.tao-src::after \{ grid-area: 1 \/ 1; \}/);
  assert.match(css, /\.tao-src::before \{ content: attr\(data-w0\); visibility: hidden; \}/);
  assert.match(css, /\.tao-src::after \{ content: attr\(data-w1\); visibility: hidden; \}/);
  assert.match(css, /\.tao-bar\[data-avg="off"\] \.legend,\s*\.tb-bar\[data-avg="off"\] \.legend li:nth-child\(2\) \{ visibility: hidden; \}/);
  assert.ok(!/\.tao-bar \.tao-ctl-top \{ margin-left: auto; \}|\.tb-bar \.tb-ctl-top \{ margin-left: auto; \}/.test(css), "the toggle sits in .tao-end now");
  for (const src of [price, ratio, line]) assert.ok(!/[–—]|#F5C542|gold/i.test(src.replace(/\/\/.*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/g, "")));
});

test("footer: TAO price's record close and averages name MEXC spot before Feb 19, 2024; the TAO/BTC 200D its ranges", () => {
  const defs = Object.fromEntries(bittensorDefinitions().map((d) => [d.term, d.text]));
  assert.match(defs["TAO record close"], /\(MEXC spot before Feb 19, 2024\)/);
  assert.match(defs["50D and 200D avg"], /on Hyperliquid \(MEXC spot before Feb 19, 2024\), drawn on 90D, 1Y and ALL/);
  assert.match(defs["TAO/BTC 200D avg"], /drawn on 90D, 1Y and ALL/);
  for (const t of ["TAO record close", "50D and 200D avg", "TAO/BTC 200D avg"]) assert.ok(defs[t].length <= 244 && !/[–—]/.test(defs[t]), t);
});
