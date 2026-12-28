// TAO vs BTC (PLAN 3.2, Dec 14, 2026): the ratio, its anchors, its 200D average, correlation, beta and volatility in
// lib/hub/charts/taoBtc.ts, on the real Dec 2, 2026 TAO and Dec 3, 2026 BTC daily candles (tests/fixtures/hub). Every
// number is checked against one worked out here by hand from the raw closes.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { DAY_MS, parseCandles } from "../lib/hub/candles.ts";
import { btcDays } from "../lib/hub/btcDaily.ts";
import { signedPct, usdPrice } from "../lib/hub/format.ts";
import {
  AVG_DAYS, TAO_BTC_DAYS, TAO_BTC_DEFAULT, TAO_BTC_KEYS, TAO_BTC_RANGES, coef, dailyReturns, layoutTaoBtc, rangePoints, ratioDays, ratioText,
  returnStats, satsText, taoBtcAnswer, taoBtcHow, taoBtcSeries, taoBtcStats, taoBtcTable, volText,
} from "../lib/hub/charts/taoBtc.ts";
import * as taoBtcMod from "../lib/hub/charts/taoBtc.ts";
import { AGE_NOTE_AFTER } from "../lib/hub/freshness.ts";
import { pairRatio } from "../lib/hub/live.ts";
import { taoDec2 } from "./hub-bt-fixtures.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const iso = (d) => new Date(d * DAY_MS).toISOString().slice(0, 10);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

const { candles, asOf: taoAsOf, markPx, prevDayPx } = taoDec2();
const btcCandles = parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles);
const btcAsOf = Date.parse("2026-12-03T21:47:23Z");
const btc = btcDays(btcCandles);
const series = taoBtcSeries(candles, taoAsOf, btc, btcAsOf);
const days = ratioDays(series);

// by hand: the raw closes of every completed UTC day, by day number
const taoBy = new Map(candles.filter((k) => k[0] + DAY_MS <= taoAsOf).map((k) => [k[0] / DAY_MS, k[4]]));
const btcBy = new Map(btc.filter(([d]) => (d + 1) * DAY_MS <= btcAsOf));
const shared = [...taoBy.keys()].filter((d) => btcBy.has(d)).sort((a, b) => a - b);

// TAO and BTC at the TAO read (Dec 2, 20:08 UTC): TAO's mark from the fixture, BTC at its Dec 2 close (the nearest BTC
// price the fixtures hold), each with its price a day before, as the marks carry them
const pair = { tao: markPx, btc: btcBy.get(day("2026-12-02")), at: taoAsOf, taoPrev: prevDayPx, btcPrev: btcBy.get(day("2026-12-01")) };
const stats = taoBtcStats(days, pair);

test("ratio: TAO close over BTC close of the same UTC day, every day both have, completed days only", () => {
  assert.equal(days.length, shared.length);
  assert.equal(days.length, 1017);
  assert.equal(iso(days[0].day), "2024-02-19", "from TAO's first day on Hyperliquid");
  // TAO's Dec 2 candle was still open at its read: the last shared day is Dec 1 (BTC's Dec 2 was complete)
  assert.equal(iso(days.at(-1).day), "2026-12-01");
  assert.ok(btcBy.has(day("2026-12-02")) && !taoBy.has(day("2026-12-02")));
  for (const [i, d] of shared.entries()) {
    assert.equal(days[i].day, d);
    assert.equal(days[i].tao, taoBy.get(d));
    assert.equal(days[i].btc, btcBy.get(d));
    assert.equal(days[i].r, taoBy.get(d) / btcBy.get(d));
  }
  assert.equal(ratioText(days.at(-1).r), "0.0030458");
  // the series the browser gets: two close columns from the first shared day, one slot a day
  assert.equal(series.d0, day("2024-02-19"));
  assert.equal(series.tao.length, day("2026-12-01") - day("2024-02-19") + 1);
  // a BTC read that ended before Dec 1 closed leaves Dec 1 out; a day BTC lacks has no ratio, never a neighbour's
  const early = ratioDays(taoBtcSeries(candles, taoAsOf, btc, Date.parse("2026-12-01T12:00:00Z")));
  assert.equal(iso(early.at(-1).day), "2026-11-30");
  const gap = btc.filter(([d]) => d !== day("2026-11-20"));
  const holed = taoBtcSeries(candles, taoAsOf, gap, btcAsOf);
  assert.equal(holed.tao[day("2026-11-20") - holed.d0], null);
  assert.equal(holed.btc[day("2026-11-20") - holed.d0], null);
  assert.ok(!ratioDays(holed).some((d) => d.day === day("2026-11-20")));
  assert.equal(taoBtcSeries(candles, taoAsOf, [], btcAsOf), null, "no shared day: Unavailable");
});

test("now: TAO mid over BTC mid, with its sats and its 24H change from each one's price a day before", () => {
  assert.equal(stats.now.r, markPx / pair.btc);
  assert.equal(ratioText(stats.now.r, 4), "0.003129");
  assert.equal(satsText(stats.now.r), "312,904 sats");
  // (TAO now / TAO a day before) / (BTC now / BTC a day before) - 1, by hand
  const ch = markPx / prevDayPx / (pair.btc / pair.btcPrev) - 1;
  assert.ok(Math.abs(stats.now.ch24 - ch) < 1e-15);
  assert.equal(signedPct(stats.now.ch24, 2), "+0.65%");
  // no price a day before: no chip
  assert.equal(taoBtcStats(days, { ...pair, btcPrev: null }).now.ch24, null);
  // no price now: n/a, and today is the day after the last close
  const none = taoBtcStats(days, null);
  assert.equal(none.now, null);
  assert.equal(iso(none.today), "2026-12-02");
  assert.ok(none.changes.every((c) => c.change === null));
});

test("ratio change: now against the UTC close 7 and 30 days before today and Dec 31 of last year; a missing day reads n/a", () => {
  assert.equal(iso(stats.today), "2026-12-02");
  assert.deepEqual(
    stats.changes.map((c) => [c.key, iso(c.day)]),
    [["7D", "2026-11-25"], ["30D", "2026-11-02"], ["YTD", "2025-12-31"]],
  );
  for (const c of stats.changes) {
    const r = taoBy.get(c.day) / btcBy.get(c.day);
    assert.equal(c.from.r, r, c.key);
    assert.equal(c.change, stats.now.r / r - 1, c.key);
  }
  assert.deepEqual(stats.changes.map((c) => signedPct(c.change, 1)), ["+4.1%", "+7.7%", "+25.1%"]);
  // in January, YTD measures from Dec 31 of the year before
  const jan = taoBtcStats(days, { ...pair, at: Date.parse("2027-01-05T10:00:00Z") });
  assert.equal(iso(jan.changes[2].day), "2026-12-31");
  assert.equal(jan.changes[2].change, null, "Dec 31, 2026 has no close in the fixture: n/a, never another day's");
  // an anchor day without both closes: n/a
  const holed = ratioDays(taoBtcSeries(candles, taoAsOf, btc.filter(([d]) => d !== day("2026-11-25")), btcAsOf));
  assert.equal(taoBtcStats(holed, pair).changes[0].change, null);
});

test("200D average: the mean of the last 200 daily ratios, null before 200; now against it", () => {
  assert.equal(AVG_DAYS, 200);
  const rs = shared.map((d) => taoBy.get(d) / btcBy.get(d));
  for (const i of [199, 500, rs.length - 1]) assert.ok(Math.abs(days[i].avg - mean(rs.slice(i - 199, i + 1))) < 1e-15, `day ${i}`);
  assert.equal(days[198].avg, null);
  assert.equal(stats.avg, days.at(-1).avg);
  assert.equal(ratioText(stats.avg), "0.0032408");
  assert.equal(stats.vsAvg, stats.now.r / stats.avg - 1);
  assert.equal(signedPct(stats.vsAvg, 2), "-3.45%");
});

/** By hand: the last n log returns over consecutive UTC days both series have, Pearson r, beta and both volatilities. */
function byHand(n) {
  const ta = [];
  const bt = [];
  for (let i = shared.length - 1; i > 0 && ta.length < n; i--) {
    const [a, b] = [shared[i - 1], shared[i]];
    if (b - a !== 1) continue;
    ta.unshift(Math.log(taoBy.get(b) / taoBy.get(a)));
    bt.unshift(Math.log(btcBy.get(b) / btcBy.get(a)));
  }
  const mt = mean(ta);
  const mb = mean(bt);
  let cov = 0;
  let vt = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (ta[i] - mt) * (bt[i] - mb);
    vt += (ta[i] - mt) ** 2;
    vb += (bt[i] - mb) ** 2;
  }
  cov /= n - 1;
  vt /= n - 1;
  vb /= n - 1;
  return { corr: cov / Math.sqrt(vt * vb), beta: cov / vb, volTao: Math.sqrt(vt) * Math.sqrt(365), volBtc: Math.sqrt(vb) * Math.sqrt(365) };
}

test("correlation, beta and volatility: daily log returns over the last 30, 90 and 365 completed days, by hand", () => {
  for (const n of [30, 90, 365]) {
    const w = stats.windows[n];
    const h = byHand(n);
    assert.equal(w.n, n);
    for (const k of ["corr", "beta", "volTao", "volBtc"]) assert.ok(Math.abs(w[k] - h[k]) < 1e-12, `${n}D ${k}: ${w[k]} vs ${h[k]}`);
    // completed days only: the last return is Dec 1's, never today's open day
    assert.equal(iso(w.to), "2026-12-01");
    assert.ok(w.corr >= -1 && w.corr <= 1);
  }
  const w = stats.windows[30];
  assert.deepEqual([coef(w.corr), coef(w.beta), volText(w.volTao), volText(w.volBtc)], ["0.80", "1.43", "81%", "46%"]);
  assert.equal(iso(w.from), "2026-11-02");
  // the live price never moves them: the same windows with or without a price now
  assert.deepEqual(taoBtcStats(days, null).windows, stats.windows);
  // a return never spans a missing day: drop Nov 20 and the window reaches one day further back
  const holed = ratioDays(taoBtcSeries(candles, taoAsOf, btc.filter(([d]) => d !== day("2026-11-20")), btcAsOf));
  const r = dailyReturns(holed, 30);
  assert.equal(r.tao.length, 30);
  assert.equal(iso(r.from), "2026-10-31");
  // too short a series: n/a
  assert.equal(returnStats(days.slice(0, 20), 30), null);
});

test("high and low: the highest and lowest daily ratio since TAO listed on Hyperliquid", () => {
  const rs = shared.map((d) => [d, taoBy.get(d) / btcBy.get(d)]);
  const hi = rs.reduce((a, b) => (b[1] > a[1] ? b : a));
  const lo = rs.reduce((a, b) => (b[1] < a[1] ? b : a));
  assert.deepEqual([iso(stats.high.day), ratioText(stats.high.r)], [iso(hi[0]), "0.012372"]);
  assert.deepEqual([iso(stats.low.day), ratioText(stats.low.r)], [iso(lo[0]), "0.0021736"]);
  assert.equal(iso(stats.high.day), "2024-02-19");
  assert.equal(iso(stats.low.day), "2026-02-11");
});

test("chart: the daily ratio and its 200D average, today's point at the mids; 30D, 90D, 1Y (default) and ALL", () => {
  // the TAO price panel's ranges and default (Jesus, Dec 15, 2026: "tao price & tao vs btc should be the same")
  assert.deepEqual(TAO_BTC_RANGES, ["30D", "90D", "1Y", "ALL"]);
  assert.equal(TAO_BTC_DEFAULT, "1Y");
  assert.deepEqual(TAO_BTC_KEYS, { ratio: "TAO/BTC", avg: "200D avg" });
  for (const range of TAO_BTC_RANGES) {
    const pts = rangePoints(days, stats, range);
    const n = TAO_BTC_DAYS[range];
    // the last N days counted back from today, today (live) included
    assert.equal(pts.length, Number.isFinite(n) ? n : days.length + 1, range);
    assert.deepEqual(pts.at(-1), { day: day("2026-12-02"), tao: pair.tao, btc: pair.btc, r: stats.now.r, avg: stats.avg, live: true });
    for (const w of [1000, 760, 324, 300]) {
      const m = layoutTaoBtc(pts, w);
      assert.ok(!/NaN|Infinity/.test(JSON.stringify(m)), `${range} ${w}`);
      assert.equal(m.h, w < 600 ? 240 : 320);
      assert.equal(m.hits.length, pts.length);
      assert.equal(m.hitMode, "x");
      const paths = m.nodes.filter((x) => x.t === "path");
      assert.deepEqual(paths.map((x) => x.c), ["tao-a200", "viz-price"], `${range} ${w}: the average under the ratio`);
      // round ratios on the right axis, at least 3, clear of each other, inside the figure
      const labels = m.nodes.filter((x) => x.t === "text" && /^0\.\d+$/.test(x.s));
      assert.ok(labels.length >= 3, `${range} ${w}: ${labels.length} ratio labels`);
      for (const l of labels) assert.ok(l.x + l.s.length * 6.6 <= m.w + 1 && l.y >= 8 && l.y <= m.h, `${range} ${w}: ${l.s} inside`);
      // date ticks inside the plot and apart
      const dates = m.nodes.filter((x) => x.t === "text" && x.a === "middle").sort((a, b) => a.x - b.x);
      for (let i = 1; i < dates.length; i++) assert.ok(dates[i].x - dates[i - 1].x >= (dates[i].s.length + dates[i - 1].s.length) * 3.3 + 8, `${range} ${w}: dates collide`);
    }
    const m = layoutTaoBtc(pts, 1000);
    const last = m.hits.at(-1);
    assert.equal(last.tip.value, ratioText(stats.now.r));
    assert.match(last.tip.name, /^Dec 2, 2026, now \(live mids\)$/);
    assert.deepEqual(last.tip.rows.map((r) => r.b ?? null), [null, "vs previous day", "TAO", "BTC", "200D avg"]);
    assert.equal(last.tip.rows[0].a, "312,904 sats");
    assert.equal(last.tip.rows[4].key, "ref", "the 200D a reference line, as its key");
  }
  // without a price now the chart ends on the last close
  const closed = rangePoints(days, taoBtcStats(days, null), "90D");
  assert.equal(closed.length, 89);
  assert.equal(iso(closed.at(-1).day), "2026-12-01");
  assert.equal(layoutTaoBtc([], 1000).nodes[0].s, "No days");
});

test("words: the svg summary, the table and How to read this, from the panel's own numbers, no dashes", () => {
  const pts = rangePoints(days, stats, "1Y");
  assert.equal(taoBtcAnswer(pts, stats, "1Y"), "TAO/BTC the past year: 0.0031290 on Dec 2, 2026, down 0.9% from 0.0031586 on Dec 3, 2025; 200D average 0.0032408.");
  // the 200D average only on the ranges that draw it: 30D draws no 200D line, key, crosshair row or column, so its
  // summary names none (review fixes, Dec 15, 2026); 90D keeps it
  const m30 = taoBtcAnswer(rangePoints(days, stats, "30D"), stats, "30D");
  assert.ok(!/200D/.test(m30), m30);
  // by hand: Nov 3, 2026 TAO close $225.93 over BTC close $77,435 is 0.0029177; now 0.0031290 is up 7.2% on it
  assert.equal(m30, "TAO/BTC the last 30 days: 0.0031290 on Dec 2, 2026, up 7.2% from 0.0029177 on Nov 3, 2026.");
  assert.equal(ratioText(taoBy.get(day("2026-11-03")) / btcBy.get(day("2026-11-03"))), "0.0029177");
  assert.equal(taoBy.get(day("2026-11-03")), 225.93);
  assert.equal(btcBy.get(day("2026-11-03")), 77435);
  assert.match(taoBtcAnswer(rangePoints(days, stats, "90D"), stats, "90D"), /; 200D average 0\.0032408\.$/);
  const t = taoBtcTable(pts, "1Y");
  assert.deepEqual(t.columns.map((c) => c.label), ["Day (UTC)", "TAO", "BTC", "TAO/BTC", "200D avg"]);
  assert.equal(t.rows.length, 365);
  assert.deepEqual(t.rows[0], ["Dec 2, 2026, live", "$184.31", "$58,903", "0.0031290", "0.0032408"]);
  assert.deepEqual(t.rows[1], ["Dec 1, 2026", "$181.74", "$59,670", "0.0030458", "0.0032408"]);
  assert.equal(t.rows.at(-1)[0], "Dec 3, 2025");
  const how = Object.fromEntries(taoBtcHow(days, stats).map((x) => [x.term, x.text]));
  assert.equal(how["7D vs"], "Nov 25, 2026 close, 0.0030059");
  assert.equal(how["YTD vs"], "Dec 31, 2025 close, 0.0025008");
  assert.equal(how.Correlation, "30D 0.80, 90D 0.76, 1Y 0.66");
  assert.equal(how.Beta, "30D 1.43, 90D 1.70, 1Y 1.31");
  assert.equal(how.High, "0.012372, Feb 19, 2024");
  assert.equal(how.Low, "0.0021736, Feb 11, 2026");
  const words = [taoBtcAnswer(pts, stats, "1Y"), t.caption, ...t.rows.flat(), ...Object.entries(how).flat()];
  for (const s of words) assert.ok(!/[–—]/.test(s) && !/locked in|forever|for life|lifetime|coming soon/i.test(s), s);
  for (const x of taoBtcHow(days, stats)) assert.ok(x.term.split(" ").length <= 3, x.term);
});

test("panel: TAO price's BTC view since Dec 16, 2026, the page's own reads (no new request), its own component and CSS block", () => {
  const bt = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  // no panel of its own: the TAO price panel's BTC view ("Tao vs btc ... should be a toggle in Tao price section")
  assert.ok(!/<TaoBtcPanel|id="taobtc"|title="TAO vs BTC"/.test(bt));
  assert.ok(!existsSync(new URL("../app/(swarm)/swarm/hub/_components/TaoBtcPanel.tsx", import.meta.url)));
  assert.match(bt, /^ {6}<TaoPanel tao=\{props\.tao\} btc=\{props\.btc\} series=\{taoBtc\} rows=\{taoDays\} marks=\{props\.marks\} renderedAt=\{renderedAt\} \/>$/m);
  // the series is the section's (HashLanding is told whether the view is offered); TAO and BTC now, lib/hub/live.ts
  assert.match(bt, /const taoBtc =\s*props\.tao\.ok && props\.btc\.ok\s*\? taoBtcSeries\(/);
  assert.match(bt, /const pair = marks\.ok \? pairNow\(marks\.data\.coins, marks\.asOf\) : null;/);
  // sent without TAO's closes when the USD view's days give them back (taoBtcWire, Dec 20, 2026)
  assert.match(bt, /btc=\{series \? \{ series: taoBtcWire\(series, rows\.t0, rows\.days\), now: pair, title: "TAO price in BTC" \} : null\}/);
  assert.match(read("app/(swarm)/swarm/hub/HubPage.tsx"), /<BittensorSection bittensor=\{bittensor\} tao=\{tao\} marks=\{marks\} bthist=\{bthist\}[^>]* btc=\{btc\} /);
  // the age note follows the read that turns old first, TAO's candles or BTC's closes (taoBtcAge, the B2 review), in the BTC view
  assert.match(bt, /const btcAge = series && tao\.ok && btc\.ok \? taoBtcAge\(tao\.asOf, btc\.asOf\) : null;/);
  const view = read("app/(swarm)/swarm/hub/_components/charts/TaoView.tsx");
  assert.match(view, /const age = view === "btc" && btcAge \? btcAge : null;/);
  assert.match(view, /source=\{age \? age\.source : props\.source\} asOf=\{age \? age\.asOf : props\.asOf\}/);
  // the cached TAO candles, the cached BTC closes and the marks: nothing new is fetched
  for (const f of ["lib/hub/charts/taoBtc.ts", "app/(swarm)/swarm/hub/_components/charts/TaoView.tsx", "app/(swarm)/swarm/hub/_components/charts/TaoBtc.tsx"]) {
    assert.ok(!/cached\(|hlInfo|fetch\(|unstable_cache/.test(read(f)), f);
  }
  const client = read("app/(swarm)/swarm/hub/_components/charts/TaoBtc.tsx");
  assert.match(client, /liveTaoBtc\(props\.now, hl\)/);
  assert.match(client, /delta: ch24 !== null \? \{ text: signedPct\(ch24, 2\), unit: "24H", room: "\+00\.00%", dir: direction\(ch24, 2\) \}/);
  // five tiles (the hub's cap), in PLAN 3.2's order, labels of 4 words at most
  const tiles = client.slice(client.indexOf("<StatTiles"), client.indexOf("<Legend"));
  const labels = [...tiles.matchAll(/\blabel: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["TAO/BTC", "Ratio change", "vs 200D avg", "Correlation 30D", "Volatility 30D"]);
  for (const l of labels) assert.ok(l.split(" ").length <= 4, l);
  // never gold, never a dash pattern
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const block = css.slice(css.indexOf("TAO vs BTC (tb- classes"));
  assert.ok(block.length > 100 && !/--swarm-gold|dasharray/.test(block));
  assert.ok(!/--swarm-gold|dasharray/.test(client + read("lib/hub/charts/taoBtc.ts")));
});

// ---------- the B2 review (Dec 14, 2026): each test here fails on the code before its fix, or guards a line no test read

test("B2 review: a price read on the last completed day keeps that day's close and adds no point; a day never shows twice", () => {
  // the marks read just before 00:00 UTC, the candles just after: today is the last completed day
  const late = { ...pair, at: Date.parse("2026-12-01T23:59:40Z") };
  const s = taoBtcStats(days, late);
  assert.equal(iso(s.today), "2026-12-01");
  for (const range of TAO_BTC_RANGES) {
    const pts = rangePoints(days, s, range);
    assert.equal(pts.at(-1), days.at(-1), `${range}: ends on the Dec 1 close, never dropped`);
    assert.ok(!pts.some((p) => p.live), `${range}: no live point for an older price`);
    assert.equal(new Set(pts.map((p) => p.day)).size, pts.length, `${range}: one point a day`);
    const n = TAO_BTC_DAYS[range];
    assert.equal(pts.length, Number.isFinite(n) ? n : days.length, range);
  }
  // a price read later than the last close: its own point after it, as before
  assert.equal(rangePoints(days, stats, "90D").at(-2), days.at(-1));
});

test("B2 review: How's 30D returns and Days lines, and the tooltip's day change never across a missing day", () => {
  const how = Object.fromEntries(taoBtcHow(days, stats).map((x) => [x.term, x.text]));
  assert.equal(how["30D returns"], "Nov 2, 2026 to Dec 1, 2026, completed UTC days");
  assert.equal(how.Days, "1,017 since Feb 19, 2024");
  // too few days for a 30D window: no 30D returns line, never n/a; no days: no Days line
  const short = days.slice(0, 20);
  const shortHow = taoBtcHow(short, taoBtcStats(short, null)).map((x) => x.term);
  assert.ok(!shortHow.includes("30D returns") && shortHow.includes("Days"));
  assert.ok(!taoBtcHow([], taoBtcStats([], null)).some((x) => x.term === "Days"));
  // BTC without Nov 20: the Nov 21 point has no "vs previous day" (its day before has no ratio), Nov 22 has Nov 21's
  const holed = ratioDays(taoBtcSeries(candles, taoAsOf, btc.filter(([d]) => d !== day("2026-11-20")), btcAsOf));
  const pts = rangePoints(holed, taoBtcStats(holed, pair), "90D");
  assert.ok(!pts.some((p) => p.day === day("2026-11-20")));
  const m = layoutTaoBtc(pts, 1000);
  const tip = (d) => m.hits[pts.findIndex((p) => p.day === day(d))].tip;
  assert.ok(!tip("2026-11-21").rows.some((r) => r.b === "vs previous day"), "never against Nov 19 across the gap");
  const r21 = taoBy.get(day("2026-11-21")) / btcBy.get(day("2026-11-21"));
  const r22 = taoBy.get(day("2026-11-22")) / btcBy.get(day("2026-11-22"));
  assert.deepEqual(tip("2026-11-22").rows[1], { a: signedPct(r22 / r21 - 1, 2), b: "vs previous day" });
  assert.deepEqual(tip("2026-11-19").rows[1].b, "vs previous day");
});

test("B2 review: the ALL table says new, never n/a, before 200 days of ratios, and its caption says so", () => {
  const t = taoBtcTable(rangePoints(days, stats, "ALL"), "ALL");
  assert.equal(t.rows.length, days.length + 1);
  assert.ok(!t.rows.flat().includes("n/a"), "no n/a cell");
  assert.equal(t.rows.filter((r) => r[4] === "new").length, 199, "the first 199 days");
  assert.deepEqual(t.rows.at(-1), ["Feb 19, 2024", usdPrice(days[0].tao), usdPrice(days[0].btc), ratioText(days[0].r), "new"]);
  assert.equal(t.rows.at(-200)[4], ratioText(days[199].avg), "day 200 has its average");
  assert.match(t.caption, /; new before 200 days of ratios$/);
  // a range whose every day has its average: no such words
  assert.ok(!/; new before/.test(taoBtcTable(rangePoints(days, stats, "1Y"), "1Y").caption));
});

test("B2 review: the age note follows whichever read turns old first, TAO's candles at 30 minutes or BTC's closes at 3 hours", () => {
  const { taoBtcAge } = taoBtcMod;
  assert.equal(typeof taoBtcAge, "function");
  assert.equal(AGE_NOTE_AFTER.tao, 30 * 60_000);
  assert.equal(AGE_NOTE_AFTER.sentiment, 3 * 3_600_000);
  const T = Date.parse("2026-12-14T12:00:00Z");
  // both fresh, BTC read 2 hours before TAO: TAO's read turns old first (12:30 before 13:00)
  assert.deepEqual(taoBtcAge(T, T - 2 * 3_600_000), { source: "tao", asOf: T });
  // the BTC refresh failing since 3 hours before the TAO read: BTC's turns old first, and the note says BTC's time
  assert.deepEqual(taoBtcAge(T, T - 3 * 3_600_000), { source: "sentiment", asOf: T - 3 * 3_600_000 });
  // a tie goes to TAO, the panel's main read
  assert.deepEqual(taoBtcAge(T, T - 2.5 * 3_600_000), { source: "tao", asOf: T });
  // the fixtures: TAO read Dec 2 20:08, BTC Dec 3 21:47, TAO's turns old first
  assert.deepEqual(taoBtcAge(taoAsOf, btcAsOf), { source: "tao", asOf: taoAsOf });
});

test("B2 review: phones keep TAO vs BTC's five tiles in two rows; the 200D is a 1 px reference line and key", () => {
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const block = css.slice(css.indexOf("TAO vs BTC (tb- classes"));
  const phone = block.slice(block.indexOf("@container (max-width: 439px) {\n  .tb-p .tiles"));
  const rule = phone.slice(0, phone.indexOf("\n}\n") + 3);
  // three columns, TAO/BTC, vs 200D avg and Correlation in the first row, Ratio change across two beside Volatility
  assert.match(rule, /\.tb-p \.tiles\[data-n="5"\] \{ grid-template-columns: minmax\(0, 1\.5fr\) minmax\(0, 1\.3fr\) minmax\(0, 1fr\); grid-auto-flow: row; \}/);
  assert.match(rule, /> \.tile:nth-child\(2\) \{ grid-column: 1 \/ span 2; grid-row: 3 \/ span 2; \}/);
  assert.match(rule, /> \.tile:nth-child\(5\) \{ grid-column: 3; grid-row: 3 \/ span 2; \}/);
  assert.ok(!/span 6|span 3/.test(rule), "no tile spans the row on phones (that made three rows)");
  // the 200D: a 1 px line in the reference token, its key 1 px, in the tooltip and the key alike
  assert.match(css, /\.c-svg \.tao-a200 \{ stroke: var\(--viz-ref\); stroke-width: 1px; \}/);
  assert.match(css, /\.tb-p \.lk-line\.k-ref \{ border-top-width: 1px; \}/);
  assert.ok(!/border-top-width: \d+\.\d+px/.test(block), "whole pixel key widths");
  assert.match(read("app/(swarm)/swarm/hub/_components/charts/TaoBtc.tsx"), /\{ label: TAO_BTC_KEYS\.avg, key: "ref", shape: "line" \}/);
  // pairRatio is what the tile and the live point both use
  assert.equal(pairRatio(pair).r, stats.now.r);
});
