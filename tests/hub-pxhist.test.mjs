// TAO DCA and TAO vs BTC before Hyperliquid (Jesus, Dec 15, 2026: "for TAO DCA can we go further back, 2022 for the
// ALL", then "same for TAO BTC"): the committed seed lib/hub/taoEarly.ts (MEXC spot TAO/USDT and BTC/USDT daily
// closes, Mar 4, 2023 to Feb 18, 2024) put in front of Hyperliquid's daily candles by the server. The joined series (no
// gap and no duplicate day at the joint, Hyperliquid preferred on any overlap), ALL's DCA scenarios against an
// independent count over the raw closes, the 3M to 2Y windows unchanged, TAO/BTC ALL's first and last points, its 200D
// average across the joint by hand, and the words that say where the early closes are from. On the real Dec 2, 2026
// TAO and Dec 3, 2026 BTC daily candles (tests/fixtures/hub).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { DAY_MS, parseCandles } from "../lib/hub/candles.ts";
import { DCA_RANGES, addMonths, dcaRangeOptions, dcaSeries, runDca, withEarly } from "../lib/hub/dca.ts";
import { DCA_SOURCE, DCA_SOURCE_EARLY, dcaHow, dcaSource, dcaTable, dcaTiles, layoutDca } from "../lib/hub/charts/dca.ts";
import { btcDays } from "../lib/hub/btcDaily.ts";
import { TAO_BTC_RANGES, layoutTaoBtc, rangePoints, ratioDays, taoBtcAnswer, taoBtcHow, taoBtcSeries, taoBtcStats, taoBtcTable } from "../lib/hub/charts/taoBtc.ts";
import { bittensorDefinitions } from "../lib/hub/definitions.ts";
import { EARLY_BTC, EARLY_D0, EARLY_TAO } from "../lib/hub/taoEarly.ts";
import { taoDec2 } from "./hub-bt-fixtures.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const iso = (d) => new Date(d * DAY_MS).toISOString().slice(0, 10);
const words = (s) => s.split(" ").length;

const { candles, asOf, markPx, prevDayPx } = taoDec2();
const hl = dcaSeries(candles);
const EARLY = { d0: EARLY_D0, c: EARLY_TAO };
const joined = withEarly(hl, EARLY);
const now = { px: markPx, at: asOf };
const TODAY = Math.floor(asOf / DAY_MS);
const HL0 = day("2024-02-19");

// ---------- the joined DCA series

test("joined series: the seed's 352 MEXC closes, then Hyperliquid's from Feb 19, 2024, each day once, no gap at the joint", () => {
  assert.equal(iso(hl.d0), "2024-02-19");
  assert.equal(joined.d0, EARLY_D0);
  assert.equal(iso(joined.d0), "2023-03-04");
  assert.equal(joined.h0, HL0);
  assert.equal(joined.c.length, EARLY_TAO.length + hl.c.length);
  assert.equal(joined.c.length, 352 + 1018);
  // index i is day d0 + i: the seed's days exactly, then Hyperliquid's exactly
  assert.deepEqual(joined.c.slice(0, 352), [...EARLY_TAO]);
  assert.deepEqual(joined.c.slice(352), hl.c);
  // the joint: MEXC's Feb 18 close, then Hyperliquid's Feb 19 candle, no day between and none twice
  assert.equal(joined.c[HL0 - 1 - joined.d0], 637.31);
  assert.equal(joined.c[HL0 - joined.d0], candles[0][4]);
  assert.equal(candles[0][0], HL0 * DAY_MS);
  assert.ok(joined.c.slice(0, 352).every((x) => typeof x === "number" && x > 0), "no gap in the seed's part");
  // the last day is still Hyperliquid's latest candle
  assert.equal(joined.d0 + joined.c.length - 1, hl.d0 + hl.c.length - 1);
  assert.equal(iso(joined.d0 + joined.c.length - 1), "2026-12-02");
  // the browser gets one series: the h0 marker is the only addition, about 2.3 KB of closes
  assert.deepEqual(Object.keys(joined), ["d0", "c", "h0"]);
  const extra = JSON.stringify(joined).length - JSON.stringify(hl).length;
  assert.ok(extra > 1500 && extra < 2600, `${extra} characters`);
});

test("joined series: Hyperliquid wins on any overlap, a Hyperliquid day without a candle stays without one, a day neither has is null", () => {
  const h = { d0: day("2024-02-19"), c: [10, null, 12, 13] };
  // an early series that runs 3 days into Hyperliquid's, with other closes there
  const e = { d0: day("2024-02-15"), c: [1, 2, 3, 4, 99, 98, 97] };
  const j = withEarly(h, e);
  assert.deepEqual(j, { d0: day("2024-02-15"), c: [1, 2, 3, 4, 10, null, 12, 13], h0: day("2024-02-19") });
  // an early series ending two days before Hyperliquid's first: those two days are null, never guessed
  assert.deepEqual(withEarly(h, { d0: day("2024-02-13"), c: [1, 2, 3, 4] }), { d0: day("2024-02-13"), c: [1, 2, 3, 4, null, null, 10, null, 12, 13], h0: day("2024-02-19") });
  // a bad early close is a gap, not a price
  assert.deepEqual(withEarly(h, { d0: day("2024-02-16"), c: [5, 0, Number.NaN] }).c.slice(0, 4), [5, null, null, 10]);
  // nothing earlier than Hyperliquid's first day, no Hyperliquid days, nothing early: the series as it is, no h0
  assert.equal(withEarly(h, { d0: day("2024-02-19"), c: [5, 6] }), h);
  assert.equal(withEarly(h, { d0: day("2024-02-17"), c: [] }), h);
  assert.equal(withEarly(h, { d0: day("2024-02-17"), c: [0, null] }), h);
  const none = { d0: 0, c: [] };
  assert.equal(withEarly(none, EARLY), none);
});

// ---------- DCA

/** By hand: the close of a day from the raw arrays (Hyperliquid's candles from their first day, the seed's before). */
const hlBy = new Map(candles.map((k) => [k[0] / DAY_MS, k[4]]));
function closeByHand(d) {
  if (d === TODAY) return markPx;
  if (d >= HL0) return hlBy.get(d) ?? null;
  const i = d - EARLY_D0;
  return i >= 0 && i < EARLY_TAO.length ? EARLY_TAO[i] : null;
}

/** By hand: the ALL scenario from Mar 4, 2023 to today, every day, every 7 days or on the 4th of each month. */
function allByHand(amount, every) {
  const days = [];
  if (every === "month") {
    for (let k = 0; ; k++) {
      const d = Date.UTC(2023, 2 + k, 4) / DAY_MS;
      if (d > TODAY) break;
      days.push(d);
    }
  } else for (let d = EARLY_D0; d <= TODAY; d += every === "week" ? 7 : 1) days.push(d);
  let tao = 0;
  let n = 0;
  for (const d of days) {
    const px = closeByHand(d);
    assert.ok(px !== null, `${iso(d)} has a price`);
    tao += amount / px;
    n++;
  }
  return { n, invested: amount * n, tao, value: tao * markPx, first: days[0], last: days.at(-1), lumpTao: (amount * n) / closeByHand(days[0]) };
}

test("DCA ALL from Mar 4, 2023: $100 a week, a month and a day against an independent count over the raw closes", () => {
  const expect = {
    week: { n: 196, invested: "$19,600", tao: "115.40", value: "$21,269", profit: "+$1,669", pct: "+8.5%", lump: "$35,767", last: "2026-11-28" },
    month: { n: 45, invested: "$4,500", tao: "27.12", value: "$4,998", profit: "+$498", pct: "+11.1%", lump: "$8,212", last: "2026-11-04" },
    day: { n: 1370, invested: "$137K", tao: "805.57", value: "$148K", profit: "+$11.5K", pct: "+8.4%", lump: "$250K", last: "2026-12-02" },
  };
  for (const every of ["week", "month", "day"]) {
    const r = runDca(joined, now, { amount: 100, every, range: "ALL" });
    const h = allByHand(100, every);
    assert.equal(r.start, EARLY_D0);
    assert.equal(r.h0, HL0);
    assert.equal(r.buys.length, h.n, every);
    assert.equal(r.invested, h.invested);
    assert.ok(Math.abs(r.tao - h.tao) < 1e-9, `${every}: ${r.tao} against ${h.tao}`);
    assert.ok(Math.abs(r.value - h.value) < 1e-6);
    assert.equal(r.buys[0].day, EARLY_D0);
    assert.equal(r.buys[0].px, 101);
    assert.equal(iso(r.buys.at(-1).day), expect[every].last);
    assert.ok(Math.abs(r.lump.tao - h.lumpTao) < 1e-9);
    assert.deepEqual(r.missed, []);
    // every buy before Feb 19, 2024 paid the seed's close, every one from it Hyperliquid's (or today's live price)
    for (const b of r.buys) assert.equal(b.px, closeByHand(b.day), iso(b.day));
    assert.ok(r.buys.some((b) => b.day < HL0) && r.buys.some((b) => b.day >= HL0));
    const t = dcaTiles(r);
    assert.deepEqual(
      { n: r.buys.length, invested: t.invested, tao: t.tao, value: t.value, profit: t.profit, pct: t.pct, lump: t.lump, last: iso(r.buys.at(-1).day) },
      expect[every],
    );
    assert.equal(t.lumpSub, "All on Mar 4, 2023");
  }
  // the weekly buys straddle the joint on Feb 17 and Feb 24, 2024 (Mar 4, 2023 plus 50 and 51 weeks)
  const wk = runDca(joined, now, { amount: 100, every: "week", range: "ALL" });
  const at = (iso2) => wk.buys.find((b) => b.day === day(iso2));
  assert.equal(at("2024-02-17").px, EARLY_TAO[day("2024-02-17") - EARLY_D0]);
  assert.equal(at("2024-02-24").px, hlBy.get(day("2024-02-24")));
  // monthly on the 4th: Feb 4, 2024 from the seed, Mar 4, 2024 from Hyperliquid
  const mo = runDca(joined, now, { amount: 100, every: "month", range: "ALL" });
  assert.equal(mo.buys.find((b) => b.day === day("2024-02-04")).px, EARLY_TAO[day("2024-02-04") - EARLY_D0]);
  assert.equal(mo.buys.find((b) => b.day === day("2024-03-04")).px, hlBy.get(day("2024-03-04")));
  assert.equal(addMonths(EARLY_D0, 12, 4), day("2024-03-04"));
});

test("DCA: the 3M, 6M, 1Y and 2Y windows are exactly as before; ALL is the only range that reaches the seed", () => {
  for (const range of DCA_RANGES.filter((r) => r !== "ALL")) {
    for (const every of ["day", "week", "month"]) {
      const choice = { amount: 100, every, range };
      const a = runDca(joined, now, choice);
      const b = runDca(hl, now, choice);
      assert.deepEqual(a, b, `${range} ${every}`);
      assert.equal(a.h0, null);
      assert.ok(a.start >= HL0);
      assert.equal(dcaSource(a), DCA_SOURCE);
    }
  }
  // the range control: every range offered, none longer than the history and no new one (3Y would fit since Mar 4,
  // 2023, but is not added: Jesus asked for ALL)
  assert.deepEqual(DCA_RANGES, ["3M", "6M", "1Y", "2Y", "ALL"]);
  assert.ok(dcaRangeOptions(joined, TODAY).every((o) => !o.disabled));
  // before the seed, ALL started on Hyperliquid's first candle
  assert.equal(runDca(hl, now, { amount: 100, every: "week", range: "ALL" }).start, HL0);
});

test("DCA words on ALL: the source line, How's two price lines, the table caption and the tooltip say where the closes are from", () => {
  const r = runDca(joined, now, { amount: 100, every: "week", range: "ALL" });
  assert.equal(dcaSource(r), DCA_SOURCE_EARLY);
  assert.equal(DCA_SOURCE_EARLY, "MEXC spot, then Hyperliquid perp");
  assert.equal(dcaSource(null), DCA_SOURCE);
  for (const s of [DCA_SOURCE, DCA_SOURCE_EARLY]) assert.ok(words(s) <= 5 && !/[.!?]$/.test(s), s);
  const how = dcaHow(r);
  assert.deepEqual(how.map((h) => h.term), ["Schedule", "First buy", "Last buy", "Buy price", "Now", "Lump sum", "Fees", "Hyperliquid", "MEXC spot"]);
  const by = Object.fromEntries(how.map((h) => [h.term, h.text]));
  assert.equal(by.Schedule, "$100 every week, 1,370 days");
  assert.equal(by["First buy"], "Mar 4, 2023 at $101.00");
  assert.equal(by.Hyperliquid, "TAO perp daily closes from Feb 19, 2024");
  assert.equal(by["MEXC spot"], "TAO/USDT daily closes to Feb 18, 2024");
  for (const h of how) assert.ok(words(h.text) <= 8 && !/[–—]/.test(h.text), h.text);
  // not on 1Y
  assert.ok(!dcaHow(runDca(joined, now, { amount: 100, every: "week", range: "1Y" })).some((h) => /MEXC|Hyperliquid/.test(h.term)));
  for (const every of ["week", "day"]) {
    const c = dcaTable(runDca(joined, now, { amount: 100, every, range: "ALL" })).caption;
    assert.ok(c.endsWith("; MEXC spot closes to Feb 18, 2024, Hyperliquid's from Feb 19, 2024"), c);
  }
  assert.ok(!dcaTable(runDca(joined, now, { amount: 100, every: "week", range: "1Y" })).caption.includes("MEXC"));
  // the crosshair names a seed day's close as MEXC's, Hyperliquid's as before; one hit a day, no NaN
  const mdl = layoutDca(r, 1000);
  assert.equal(mdl.hits.length, 1370);
  assert.equal(mdl.hits[0].tip.name, "Mar 4, 2023, MEXC close (UTC day), a buy");
  assert.equal(mdl.hits[351].tip.name, "Feb 18, 2024, MEXC close (UTC day)");
  assert.equal(mdl.hits[352].tip.name, "Feb 19, 2024, close (UTC day)");
  assert.ok(!/NaN|Infinity|gold/i.test(JSON.stringify(mdl)));
});

// ---------- TAO vs BTC

const btcCandles = parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles);
const btcAsOf = Date.parse("2026-12-03T21:47:23Z");
const btc = btcDays(btcCandles);
const PAIR = { d0: EARLY_D0, tao: EARLY_TAO, btc: EARLY_BTC };
const series = taoBtcSeries(candles, asOf, btc, btcAsOf, PAIR);
const hlOnly = taoBtcSeries(candles, asOf, btc, btcAsOf);
const days = ratioDays(series);
const btcBy = new Map(btc);
const pair = { tao: markPx, btc: btcBy.get(TODAY), at: asOf, taoPrev: prevDayPx, btcPrev: btcBy.get(TODAY - 1) };
const stats = taoBtcStats(days, pair);

test("TAO/BTC joined: the seed's MEXC TAO over MEXC BTC before Feb 19, 2024, Hyperliquid's from it, each day once", () => {
  assert.equal(series.d0, EARLY_D0);
  assert.equal(series.h0, HL0);
  assert.equal(series.tao.length, hlOnly.tao.length + 352);
  assert.deepEqual(series.tao.slice(352), hlOnly.tao);
  assert.deepEqual(series.btc.slice(352), hlOnly.btc);
  assert.deepEqual(series.tao.slice(0, 352), [...EARLY_TAO]);
  // the seed's own BTC, never Hyperliquid's BTC beside MEXC's TAO (Hyperliquid has BTC candles on those days)
  assert.deepEqual(series.btc.slice(0, 352), [...EARLY_BTC]);
  assert.ok(btcBy.has(day("2024-02-18")) && btcBy.get(day("2024-02-18")) !== EARLY_BTC.at(-1));
  // days: one per day, consecutive across the joint
  assert.equal(days.length, 352 + ratioDays(hlOnly).length);
  assert.equal(new Set(days.map((d) => d.day)).size, days.length);
  const j = days.findIndex((d) => d.day === HL0);
  assert.equal(days[j - 1].day, HL0 - 1);
  assert.deepEqual(days[j - 1], { day: HL0 - 1, tao: 637.31, btc: 52136.55, r: 637.31 / 52136.55, avg: days[j - 1].avg, early: true });
  assert.equal(days[j].early, undefined);
  assert.equal(days[j].tao, candles[0][4]);
  assert.equal(days[j].btc, btcBy.get(HL0));
  // Hyperliquid wins on an overlap: an early pair running into Hyperliquid's days is cut at its first TAO candle
  const over = taoBtcSeries(candles, asOf, btc, btcAsOf, { d0: HL0 - 2, tao: [1, 2, 3, 4], btc: [10, 20, 30, 40] });
  assert.deepEqual(over.tao.slice(0, 3), [1, 2, candles[0][4]]);
  assert.deepEqual(over.btc.slice(0, 3), [10, 20, btcBy.get(HL0)]);
  assert.equal(over.h0, HL0);
  // ... and a Hyperliquid day without both closes inside that overlap stays without them: the seed never fills a
  // Hyperliquid gap (review, Dec 15, 2026: dropping the cut at Hyperliquid's first day passed every test before this)
  const gapDay = HL0 + 1;
  const gap = taoBtcSeries(candles, asOf, btc.filter(([d]) => d !== gapDay), btcAsOf, { d0: HL0 - 2, tao: [1, 2, 3, 4, 5], btc: [10, 20, 30, 40, 50] });
  assert.equal(gap.d0, HL0 - 2);
  assert.deepEqual(gap.tao.slice(0, 2), [1, 2]);
  assert.equal(gap.tao[gapDay - gap.d0], null);
  assert.equal(gap.btc[gapDay - gap.d0], null);
  assert.equal(gap.tao[HL0 - gap.d0], candles[0][4]);
  assert.equal(gap.tao[HL0 + 2 - gap.d0], hlOnly.tao[2]);
  assert.ok(!ratioDays(gap).some((d) => d.day === gapDay));
  // without the seed, the series is as before (no h0)
  assert.equal(hlOnly.h0, undefined);
  assert.equal(iso(hlOnly.d0), "2024-02-19");
});

test("TAO/BTC ALL: first point Mar 4, 2023 at MEXC's 101 over 22,346.70, last point live; 90D and 1Y as before", () => {
  const all = rangePoints(days, stats, "ALL");
  assert.deepEqual(all[0], { day: EARLY_D0, tao: 101, btc: 22346.7, r: 101 / 22346.7, avg: null, early: true });
  assert.equal(all[0].r.toFixed(7), "0.0045197");
  const last = all.at(-1);
  assert.equal(last.live, true);
  assert.equal(last.day, TODAY);
  assert.equal(last.r, markPx / btcBy.get(TODAY));
  assert.equal(all.length, days.length + 1);
  const hlStats = taoBtcStats(ratioDays(hlOnly), pair);
  for (const r of TAO_BTC_RANGES.filter((x) => x !== "ALL")) assert.deepEqual(rangePoints(days, stats, r), rangePoints(ratioDays(hlOnly), hlStats, r), r);
  // tiles: the 200D average now, the changes, correlation, beta and volatility are of the last days, all Hyperliquid's
  assert.equal(stats.avg, hlStats.avg);
  assert.deepEqual(stats.changes, hlStats.changes);
  assert.deepEqual(stats.windows, hlStats.windows);
  assert.equal(taoBtcAnswer(all, stats, "ALL"), "TAO/BTC since Mar 4, 2023: 0.0031290 on Dec 2, 2026, down 30.8% from 0.0045197 on Mar 4, 2023 (MEXC spot); 200D average 0.0032408.");
  const mdl = layoutTaoBtc(all, 1000);
  assert.equal(mdl.hits.length, all.length);
  assert.equal(mdl.hits[0].tip.name, "Mar 4, 2023, MEXC close (UTC day)");
  assert.equal(mdl.hits[352].tip.name, "Feb 19, 2024, close (UTC day)");
  assert.ok(!/NaN|Infinity|gold/i.test(JSON.stringify(mdl)));
});

test("TAO/BTC 200D average across the joint: the mean of the last 200 joined ratios, by hand", () => {
  const ratios = [];
  for (let i = 0; i < series.tao.length; i++) if (series.tao[i] !== null && series.btc[i] !== null) ratios.push({ day: series.d0 + i, r: series.tao[i] / series.btc[i] });
  const byHand = (d) => {
    const k = ratios.findIndex((x) => x.day === d);
    if (k < 199) return null;
    return ratios.slice(k - 199, k + 1).reduce((a, x) => a + x.r, 0) / 200;
  };
  const avgOn = (d) => days.find((x) => x.day === d).avg;
  // the seed's 200th day is its first with an average; Hyperliquid's first day takes 199 of the seed's ratios
  assert.equal(days[198].avg, null);
  assert.ok(Math.abs(days[199].avg - byHand(days[199].day)) < 1e-15);
  assert.equal(iso(days[199].day), "2023-09-19");
  for (const iso2 of ["2024-02-18", "2024-02-19", "2024-03-01", "2024-09-05", "2024-09-06", "2026-12-01"]) {
    assert.ok(Math.abs(avgOn(day(iso2)) - byHand(day(iso2))) < 1e-15, iso2);
  }
  // before the seed the average started only on Sep 5, 2024 (Hyperliquid's 200th completed day)
  assert.equal(ratioDays(hlOnly)[198].avg, null);
  assert.equal(iso(ratioDays(hlOnly)[199].day), "2024-09-05");
  // the high and low over every completed day are now the seed's, by hand
  const hi = ratios.reduce((a, x) => (x.r > a.r ? x : a));
  const lo = ratios.reduce((a, x) => (x.r < a.r ? x : a));
  assert.equal(stats.high.day, hi.day);
  assert.equal(stats.low.day, lo.day);
  assert.equal(iso(hi.day), "2024-02-15");
  assert.equal(iso(lo.day), "2023-05-15");
});

test("TAO/BTC words: ALL's span, How's two price lines, High and Low marked MEXC, the table caption; no dashes", () => {
  const how = Object.fromEntries(taoBtcHow(days, stats).map((x) => [x.term, x.text]));
  assert.equal(how.Hyperliquid, "TAO and BTC perps, UTC daily closes from Feb 19, 2024");
  assert.equal(how["MEXC spot"], "TAO/USDT and BTC/USDT daily closes to Feb 18, 2024");
  assert.equal(how.Prices, undefined);
  assert.equal(how.High, "0.012916, Feb 15, 2024, MEXC");
  assert.equal(how.Low, "0.0012473, May 15, 2023, MEXC");
  assert.equal(how.Days, "1,369 since Mar 4, 2023");
  for (const x of taoBtcHow(days, stats)) assert.ok(words(x.term) <= 3 && !/[–—]/.test(x.term + x.text), x.term);
  // without the seed: the one Prices line, as before
  assert.equal(Object.fromEntries(taoBtcHow(ratioDays(hlOnly), stats).map((x) => [x.term, x.text])).Prices, "Hyperliquid's TAO and BTC perpetuals, UTC daily closes");
  const t = taoBtcTable(rangePoints(days, stats, "ALL"), "ALL");
  assert.equal(
    t.caption,
    "TAO and BTC daily closes in US dollars, TAO in BTC and its 200 day average, since Mar 4, 2023, newest first; today at the live mids; new before 200 days of ratios; MEXC spot closes to Feb 18, 2024, Hyperliquid's from Feb 19, 2024",
  );
  assert.equal(t.rows.at(-1)[0], "Mar 4, 2023");
  assert.ok(!taoBtcTable(rangePoints(days, stats, "1Y"), "1Y").caption.includes("MEXC"));
  assert.ok(!/[–—]/.test(t.caption));
});

// ---------- wiring and footer

test("wiring: the server puts the seed in front; the browser's modules never import it (one copy, in the page's data)", () => {
  const bt = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  assert.match(bt, /import \{ EARLY_BTC, EARLY_D0, EARLY_TAO, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO_OPEN, EARLY_TAO_VOL \} from "@\/lib\/hub\/taoEarly";/);
  // TAO price (Dec 15, 2026): MEXC's candles in front of Hyperliquid's, on the server too
  assert.match(bt, /withEarlyCandles\(tao\.data\.candles, \{ d0: EARLY_D0, o: EARLY_TAO_OPEN, h: EARLY_TAO_HIGH, l: EARLY_TAO_LOW, c: EARLY_TAO, v: EARLY_TAO_VOL \}\)/);
  assert.match(bt, /const series = tao\.ok \? withEarly\(dcaSeries\(tao\.data\.candles\), \{ d0: EARLY_D0, c: EARLY_TAO \}\) : null;/);
  // TAO price's BTC view (TAO vs BTC's panel until Dec 16, 2026): its series made in the same server component
  assert.ok(!/^"use client"/.test(bt));
  assert.match(bt, /taoBtcSeries\(props\.tao\.data\.candles, props\.tao\.asOf, props\.btc\.data\.days, props\.btc\.asOf, \{ d0: EARLY_D0, tao: EARLY_TAO, btc: EARLY_BTC \}\)/);
  for (const f of [
    "app/(swarm)/swarm/hub/_components/charts/TaoView.tsx",
    "app/(swarm)/swarm/hub/_components/taoViewStore.ts",
    "app/(swarm)/swarm/hub/_components/charts/TaoDca.tsx",
    "app/(swarm)/swarm/hub/_components/charts/TaoBtc.tsx",
    "lib/hub/dca.ts",
    "lib/hub/charts/dca.ts",
    "lib/hub/charts/taoBtc.ts",
    "app/(swarm)/swarm/hub/_components/charts/TaoPrice.tsx",
    "app/(swarm)/swarm/hub/_components/charts/SourceLine.tsx",
    "lib/hub/charts/taoPrice.ts",
    "lib/hub/candles.ts",
  ]) {
    assert.ok(!/from "[^"]*taoEarly/.test(read(f)), `${f} imports the seed`);
  }
  assert.match(read("app/(swarm)/swarm/hub/_components/charts/TaoDca.tsx"), /<p className="c-src">\{dcaSource\(r\)\}<\/p>/);
});

test("footer: TAO DCA's and TAO/BTC's lines name MEXC spot before Feb 19, 2024", () => {
  const defs = bittensorDefinitions();
  const t = (term) => defs.find((d) => d.term === term).text;
  assert.ok(t("TAO DCA").includes("close on Hyperliquid (MEXC spot before Feb 19, 2024)"), t("TAO DCA"));
  assert.ok(t("TAO/BTC").includes("on Hyperliquid (MEXC spot before Feb 19, 2024)"), t("TAO/BTC"));
  for (const term of ["TAO DCA", "TAO/BTC"]) assert.ok(t(term).length <= 244 && !/[–—]/.test(t(term)), term);
});
