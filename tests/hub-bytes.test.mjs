// The hub's byte cuts of Dec 20, 2026, each checked against what it replaced:
// - chart paths written short (lib/hub/viz/marks.ts pathPen, linePath, areaPath): the absolute points read back from
//   the new path data are exactly the old builders' points (the old builders are copied here as they were), on real
//   fixture series and on the edge cases (negative, zero-length, a single point, gaps, values on a rounding half);
// - long decimals to six significant digits where nothing shown changes (format.ts sig6 and dataValue, the perps'
//   open interest and volume, the stake flow's days);
// - data sent once: TAO's daily closes ride in the TAO price view's rows only (taoBtcWire, dcaWire), and the stake
//   flow's days go as columns with 30D as 90D's last days (stakeFlowWire).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { DAY_MS, parseCandles, withEarlyCandles } from "../lib/hub/candles.ts";
import { areaPath, linePath, pathPen } from "../lib/hub/viz/marks.ts";
import { compactUsd, dataValue, sig6 } from "../lib/hub/format.ts";
import { btcDays, joinDays, parseFng } from "../lib/hub/fng.ts";
import { layoutSentiment } from "../lib/hub/charts/sentiment.ts";
import { dcaSeries, dcaFromDays, dcaWire, withEarly, runDca, DCA_DEFAULT } from "../lib/hub/dca.ts";
import { layoutDca } from "../lib/hub/charts/dca.ts";
import { taoBtcFromDays, taoBtcSeries, taoBtcWire } from "../lib/hub/charts/taoBtc.ts";
import { EARLY_BTC, EARLY_D0, EARLY_TAO, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO_OPEN, EARLY_TAO_VOL } from "../lib/hub/taoEarly.ts";
import { parseMarks, perpRates } from "../lib/hub/hyperliquid.ts";
import { fundingTone, layoutPerps, perpRows, perpRowsForPage, perpsAnswer, perpsHow, perpsSummary, perpsTable } from "../lib/hub/charts/perps.ts";
import { layoutFlowDays, stakeFlowFromWire, stakeFlowViews, stakeFlowWire } from "../lib/hub/charts/stakeFlow.ts";
import { netPlan, parseNetDaySeed } from "../lib/hub/supply.ts";
import { NET_DAY_SEED, NET_DAY_SEED_META } from "../lib/hub/netDaySeed.ts";
import { pathCommands, pathKey, pathPoints, subpaths } from "./hub-path-points.mjs";
import { taoDec2 } from "./hub-bt-fixtures.mjs";

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

// ---------- the builders as they were (f529c46), copied: absolute M and L, one decimal

const r1 = (v) => Math.round(v * 10) / 10;

function oldLinePath(points) {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${r1(p[0])},${r1(p[1])}`;
    pen = true;
  }
  return d;
}

function oldAreaPath(points, baseY) {
  let d = "";
  let run = [];
  const flush = () => {
    if (run.length > 1) {
      d += `M${r1(run[0][0])},${r1(baseY)}`;
      for (const [x, y] of run) d += `L${r1(x)},${r1(y)}`;
      d += `L${r1(run[run.length - 1][0])},${r1(baseY)}Z`;
    }
    run = [];
  };
  for (const p of points) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) flush();
    else run.push(p);
  }
  flush();
  return d;
}

/** The sentiment chart's dots as they were: "M x,y h0" each. */
const oldDots = (points) => points.map(([x, y]) => `M${r1(x)},${r1(y)}h0`).join("");
/** The new dots: the same pen moves the sentiment chart makes. */
function newDots(points) {
  const pen = pathPen();
  for (const [x, y] of points) {
    pen.hop(x, y);
    pen.dot();
  }
  return pen.d();
}

/** Same points, command by command, in tenths; and the same px points as the old string printed them. */
function sameDrawing(neu, old, label) {
  assert.equal(pathKey(neu), pathKey(old), label);
  assert.deepEqual(pathPoints(neu), pathPoints(old), label);
}

// ---------- real series: TAO and BTC daily closes, the Fear & Greed days, scaled as the charts scale them

const { candles: TAO, asOf: TAO_AS_OF, markPx } = taoDec2();
const BTC_CANDLES = parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles);
const BTC = btcDays(BTC_CANDLES);
const JOINED = joinDays(parseFng(gz("fng-2026-12-03.json.gz")).days, BTC);

/** A series in a box of a chart's width and height (y down), a null where a value is missing. */
function scaled(values, w, h, top = 12) {
  const ok = values.filter((v) => v !== null);
  const lo = Math.min(...ok);
  const hi = Math.max(...ok);
  return values.map((v, i) => (v === null ? null : [4 + (i * (w - 60)) / Math.max(1, values.length - 1), top + ((hi - v) / (hi - lo || 1)) * h]));
}

/** A simple moving average with nulls before it has its days (the averages' leading gap). */
const sma = (xs, n) => xs.map((_, i) => (i < n - 1 ? null : xs.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n));

test("short paths: on real TAO, BTC and Fear & Greed series, the points read back are the old builders' points exactly", () => {
  const taoCloses = TAO.map((k) => k[4]);
  const btcCloses = BTC.map(([, c]) => c);
  const series = {
    tao: taoCloses,
    btc: btcCloses,
    tao50: sma(taoCloses, 50),
    btc200: sma(btcCloses, 200),
    // a gap every 37 days, never bridged
    taoGaps: taoCloses.map((c, i) => (i % 37 === 5 ? null : c)),
    fng: JOINED.map((d) => d[2]),
  };
  let oldBytes = 0;
  let newBytes = 0;
  for (const [w, h] of [[240, 180], [324, 240], [760, 340], [1000, 360], [1400, 360]]) {
    for (const [name, values] of Object.entries(series)) {
      const pts = scaled(values, w, h);
      const neu = linePath(pts);
      const old = oldLinePath(pts);
      sameDrawing(neu, old, `${name} line at ${w}`);
      assert.equal(subpaths(neu), subpaths(old), `${name} at ${w}: the same runs`);
      oldBytes += old.length;
      newBytes += neu.length;
      // the 10% washes down to the plot's bottom (TAO price, the subnet price, supply)
      const area = areaPath(pts, 12 + h);
      sameDrawing(area, oldAreaPath(pts, 12 + h), `${name} area at ${w}`);
      oldBytes += oldAreaPath(pts, 12 + h).length;
      newBytes += area.length;
    }
    // the sentiment chart's dots: every day a moveto and a zero-length segment, the same place as before
    const dots = scaled(JOINED.map((d) => d[1]), w, h);
    sameDrawing(newDots(dots), oldDots(dots), `dots at ${w}`);
    assert.equal(subpaths(newDots(dots)), dots.length);
    oldBytes += oldDots(dots).length;
    newBytes += newDots(dots).length;
  }
  // and it is the point: the same drawing in about two thirds of the bytes
  assert.ok(newBytes < oldBytes * 0.8, `${newBytes} of ${oldBytes} bytes`);
});

test("short paths: edge cases draw exactly what the old builders drew", () => {
  const cases = {
    empty: [],
    "all gaps": [null, null],
    "one point": [[5, 5]],
    "one point between gaps": [null, [5.55, -3.25], null],
    "two points": [[0, 0], [10, 10]],
    negative: [[-10.04, -3.36], [-20.5, 7.75], [-0.05, -0.15], [0.05, 0.15], [-1e-9, 1e-9]],
    "zero length": [[3, 3], [3, 3], [3.04, 2.96], [3, 3]],
    "a step along one axis": [[0, 5], [10, 5], [10, 0], [10, 0], [0, 0]],
    "rounding halves": [[0.05, 0.15], [0.25, 0.35], [1.45, -1.45], [2.55, -2.55], [1.005, 1.015]],
    "tiny steps that round to nothing": [[1, 1], [1.04, 1.04], [1.08, 1.08], [1.12, 1.12]],
    gaps: [null, [1, 1], [2, 2], null, null, [3, 3], null, [4, 4], [5, 5], null],
    "not finite": [[1, 1], [Number.NaN, 2], [3, 3], [4, Infinity], [5, 5], [6, 6]],
    large: [[123456.78, -98765.43], [123457.71, -98760.01], [0, 0]],
    "decimal runs": [[0, 0], [0.5, 0.5], [1, 1], [1.5, 0.5], [2, -0.5], [2.5, -0.1]],
  };
  for (const [name, pts] of Object.entries(cases)) {
    sameDrawing(linePath(pts), oldLinePath(pts), `line: ${name}`);
    sameDrawing(areaPath(pts, 10), oldAreaPath(pts, 10), `area: ${name}`);
    const ok = pts.filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    sameDrawing(newDots(ok), oldDots(ok), `dots: ${name}`);
  }
  // the exact text of the simple ones: nothing, a lone point as before, one relative segment
  assert.equal(linePath([]), "");
  assert.equal(linePath([null]), "");
  assert.equal(linePath([[5, 5]]), "M5,5");
  assert.equal(linePath([[0, 0], [10, 10]]), "M0,0l10 10");
  assert.equal(areaPath([[1, 1]], 10), "", "one point: no area, as before");
  // numbers drop a leading zero and need no separator before a minus, or before ".5" after a number with a point
  assert.equal(linePath([[0, 0], [0.5, 0.5], [1, 1], [1.5, 0.5]]), "M0,0l.5.5.5.5.5-.5");
  assert.deepEqual(pathPoints("M0,0l.5.5.5.5.5-.5"), [[0, 0], [0.5, 0.5], [1, 1], [1.5, 0.5]]);
  // a step along one axis is h or v (the command not repeated); a zero-length segment stays one (round caps draw it)
  assert.equal(linePath([[0, 5], [10, 5], [10, 0], [10, 0]]), "M0,5h10v-5 0");
});

test("short paths: 20,000 random polylines (seeded) draw exactly the old points", () => {
  let seed = 20261220;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let k = 0; k < 20000; k++) {
    const n = Math.floor(rnd() * 12);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const r = rnd();
      if (r < 0.1) pts.push(null);
      // on a half of a tenth, where rounding is decided
      else if (r < 0.3) pts.push([Math.round(rnd() * 2000 - 1000) / 10 + 0.05, Math.round(rnd() * 2000 - 1000) / 10 - 0.05]);
      else if (r < 0.4 && pts.length && pts[pts.length - 1]) pts.push([...pts[pts.length - 1]]);
      else pts.push([rnd() * 2400 - 200, rnd() * 900 - 100]);
    }
    const base = rnd() * 400;
    assert.equal(pathKey(linePath(pts)), pathKey(oldLinePath(pts)), JSON.stringify(pts));
    assert.equal(pathKey(areaPath(pts, base)), pathKey(oldAreaPath(pts, base)), JSON.stringify(pts));
  }
});

test("short paths in the charts: the sentiment dots and the DCA value line land on their hits' points, every day", () => {
  for (const w of [324, 760, 1000]) {
    for (const range of ["1Y", "ALL"]) {
      const m = layoutSentiment({ days: JOINED, range, partial: true }, w);
      // each hit's dot (r1 of the day's x and close's y, as the old "M x,y h0" wrote it) is where its class's path moves
      const byClass = new Map();
      for (const h of m.hits) {
        const k = h.dots[0].c.slice(-1);
        if (!byClass.has(k)) byClass.set(k, []);
        byClass.get(k).push([h.cx * 10, h.cy * 10].map(Math.round));
      }
      for (const n of m.nodes.filter((x) => x.k && /^c\d$/.test(x.k))) {
        const moves = pathCommands(n.d).filter((p) => p.c === "M").map((p) => [p.x, p.y]);
        assert.deepEqual(moves, byClass.get(n.k[1]), `${range} at ${w}: class ${n.k}`);
      }
    }
  }
  const series = dcaSeries(TAO);
  const r = runDca(series, { px: markPx, at: TAO_AS_OF }, DCA_DEFAULT);
  for (const w of [240, 324, 760, 1000]) {
    const m = layoutDca(r, w);
    const line = m.nodes.find((n) => n.c === "viz-line s-price");
    const hits = m.hits.filter((h) => h.tip.value !== "No candle").map((h) => [h.cx, h.cy]);
    assert.deepEqual(pathPoints(line.d), hits, `DCA value line at ${w}`);
  }
});

// ---------- six significant digits

test("sig6 and dataValue: six significant digits, never fewer than a number's whole part; whole numbers as they are", () => {
  assert.equal(sig6(8619.428093679), 8619.43);
  assert.equal(sig6(0.13326461403630674), 0.133265);
  assert.equal(sig6(null), null);
  assert.equal(sig6(Number.NaN), null);
  assert.equal(dataValue(32179.767811797876), "32179.8");
  assert.equal(dataValue(1234567.89), "1234568");
  assert.equal(dataValue(-0.004856425094372563), "-0.00485643");
  assert.equal(dataValue(0.000001039132061952941), "0.00000103913");
  assert.equal(dataValue(42), "42");
  assert.equal(dataValue(-7), "-7");
  assert.equal(dataValue(2158017982.833895), "2158017983");
  // a machine reading the value gets the shown figure's number to more digits than any cell shows
  for (const x of [0.0123449999, -0.17022467090997495, 19834.014863445, 0.0022714504315755816]) {
    assert.ok(Math.abs(Number(dataValue(x)) - x) <= Math.abs(x) * 5e-6, `${x}`);
  }
  // the four cells that carry one write it this way
  for (const f of ["Num.tsx", "ScreenerTable.tsx", "charts/SubnetText.tsx"]) {
    const src = read(`app/(swarm)/swarm/hub/_components/${f}`);
    assert.ok(/<data value=\{dataValue\(/.test(src) && !/<data value=\{String\(/.test(src), f);
  }
});

const META = gz("hl-meta-ctxs-2026-12-14.json.gz");

/** Every text the Perps view shows, at every width a reader can have. */
function perpsEverything(rows) {
  const s = perpsSummary(rows);
  return JSON.stringify([
    [240, 324, 480, 599, 600, 760, 1000, 1400].map((w) => [layoutPerps(rows, w), perpsAnswer(rows, s, w)]),
    perpsHow(s, 1),
    perpsTable(rows, 1),
    [compactUsd(s.oi), compactUsd(s.vol), s.oi > 0 ? (s.vol / s.oi).toFixed(2) : null, fundingTone(s.weighted), s.weighted === null ? null : (s.weighted * 8760 * 100).toFixed(2)],
  ]);
}

test("perps: open interest and volume go to six significant digits, and every tile, table row and chart reads the same", () => {
  const rows = perpRows(parseMarks(META).coins, perpRates(META));
  const page = perpRowsForPage(rows);
  assert.notEqual(page, rows, "rounded");
  assert.equal(page.length, rows.length);
  for (let i = 0; i < rows.length; i++) {
    assert.equal(page[i].coin, rows[i].coin, "the same order");
    assert.equal(page[i].rate, rows[i].rate, "rates as they are");
    assert.equal(page[i].oi, sig6(rows[i].oi));
    assert.equal(page[i].vol, sig6(rows[i].vol));
  }
  assert.equal(perpsEverything(page), perpsEverything(rows));
  assert.ok(JSON.stringify(page).length < JSON.stringify(rows).length * 0.85, `${JSON.stringify(page).length} of ${JSON.stringify(rows).length}`);
  // a value whose six digits would show another figure ($1.12M at full precision, $1.13M at 1.12500M; 26950.004 is
  // "$27.0K", 26950 "$26.9K" in binary): that value keeps every digit, the rest go to six
  const flip = [1124999.99, 1124999.999, 11249999.9, 112499.999].find((v) => compactUsd(v) !== compactUsd(sig6(v)));
  assert.ok(flip !== undefined, "a value that shows differently at six digits");
  assert.notEqual(compactUsd(26950.004), compactUsd(sig6(26950.004)), "the binary tie the Dec 14 meta held (MOODENG volume)");
  const odd = [rows[0], { coin: "ZZZ", oi: flip, vol: 26950.004, rate: 0.00001 }, ...rows.slice(1)];
  const oddPage = perpRowsForPage(odd);
  assert.notEqual(oddPage, odd, "still rounded");
  assert.equal(oddPage[1].oi, flip, "the flipping open interest whole");
  assert.equal(oddPage[1].vol, 26950.004, "the flipping volume whole");
  assert.equal(oddPage[0].oi, sig6(rows[0].oi), "the others at six digits");
  assert.equal(perpsEverything(oddPage), perpsEverything(odd));
  // no cell flips but a total does (three of 374999.997 show "$375K" each either way; their sum reads $1.12M in full,
  // $1.13M at six digits): every row keeps every digit
  const third = [374999.997, 374999.9997, 3749999.97].find((v) => compactUsd(v) === compactUsd(sig6(v)) && compactUsd(3 * v) !== compactUsd(3 * sig6(v)));
  assert.ok(third !== undefined, "a total that shows differently at six digits");
  const sum = ["A", "B", "C"].map((coin) => ({ coin, oi: third, vol: 1, rate: 0.00001 }));
  assert.equal(perpRowsForPage(sum), sum);
});

/** The committed net-day seed at its own head: 30D and 90D whole (tests/hub-bt-netday-seed.test.mjs). */
function seedViews() {
  const M = NET_DAY_SEED_META;
  const plan = netPlan(M.head);
  const net = { head: M.head, d30: plan.d30, f30: plan.f30, f90: plan.f90, monthly: plan.monthly, days: parseNetDaySeed(NET_DAY_SEED).days };
  return stakeFlowViews({ flows: null, headTs: null, subnets: null, root: null, net });
}

const FLOW_WIDTHS = [240, 300, 360, 479, 480, 600, 760, 1000, 1400];

test("stake flow: the days go as columns, 30D as 90D's last days; the browser's views draw exactly as the server's", () => {
  const views = seedViews();
  assert.ok(views["30D"].ok && views["90D"].ok);
  const wire = stakeFlowWire(views);
  assert.deepEqual(wire["30D"].days, { tail: views["30D"].days.length });
  const cols = wire["90D"].days;
  assert.deepEqual(Object.keys(cols), ["from", "to", "fromTs", "ts", "net", "inflow", "outflow", "root", "rootGap", "compared"]);
  assert.equal(cols.ts.length, views["90D"].days.length);
  // the floats at six significant digits, the block numbers and times as they are
  views["90D"].days.forEach((d, i) => {
    assert.equal(cols.from[i], d.from);
    assert.equal(cols.ts[i], d.ts);
    assert.equal(cols.net[i], sig6(d.net));
    assert.equal(cols.inflow[i], sig6(d.inflow));
  });
  const back = stakeFlowFromWire(wire);
  for (const win of ["1D", "7D", "30D", "90D"]) {
    const { days: a, ...restA } = back[win];
    const { days: b, ...restB } = views[win];
    assert.deepEqual(restA, restB, `${win}: everything but the days as it was`);
    if (b === null) {
      assert.equal(a, null);
      continue;
    }
    assert.equal(a.length, b.length);
    for (const w of FLOW_WIDTHS) assert.equal(JSON.stringify(layoutFlowDays(a, w)), JSON.stringify(layoutFlowDays(b, w)), `${win} at ${w}`);
  }
  const before = JSON.stringify(views).length;
  const after = JSON.stringify(wire).length;
  assert.ok(after < before * 0.7, `${after} of ${before}`);
});

test("stake flow: 30D's own days when they are not 90D's last; every digit when six would draw another chart", () => {
  const views = seedViews();
  // a 30D window that ends a day earlier than 90D: its own columns
  const early = { ...views, "30D": { ...views["30D"], days: views["90D"].days.slice(-31, -1) } };
  const w1 = stakeFlowWire(early);
  assert.ok("ts" in w1["30D"].days);
  assert.deepEqual(stakeFlowFromWire(w1)["30D"].days.map((d) => d.ts), early["30D"].days.map((d) => d.ts));
  // a day whose net flow shows a whole TAO apart at six digits (signedTao): the window keeps every digit
  const days = views["90D"].days.map((d) => ({ ...d }));
  const at = days.findIndex((d) => d.net !== null);
  days[at] = { ...days[at], net: 1234.4999999 };
  const odd = { ...views, "30D": { ...views["30D"], days: null }, "90D": { ...views["90D"], days } };
  const w2 = stakeFlowWire(odd);
  assert.equal(w2["90D"].days.net[at], 1234.4999999);
  assert.deepEqual(w2["90D"].days.net, days.map((d) => d.net));
  for (const w of FLOW_WIDTHS) assert.equal(JSON.stringify(layoutFlowDays(stakeFlowFromWire(w2)["90D"].days, w)), JSON.stringify(layoutFlowDays(days, w)));
  // a root gap survives the trip, absent stays absent
  const gap = days.map((d, i) => (i === 3 ? { ...d, rootGap: -12.5 } : d));
  const back = stakeFlowFromWire(stakeFlowWire({ ...odd, "90D": { ...odd["90D"], days: gap } }))["90D"].days;
  assert.equal(back[3].rootGap, -12.5);
  assert.ok(!("rootGap" in back[4]));
});

// ---------- TAO's daily closes once

/** TAO price's rows as BittensorSection makes them (taoRows): the seed's candles in front, volumes whole. */
function taoRows(candles) {
  const joined = withEarlyCandles(candles, { d0: EARLY_D0, o: EARLY_TAO_OPEN, h: EARLY_TAO_HIGH, l: EARLY_TAO_LOW, c: EARLY_TAO, v: EARLY_TAO_VOL });
  const all = joined.candles.map(([t, o, h, l, c, v]) => [t, o, h, l, c, Math.round(v)]);
  const t0 = all[0][0];
  return { t0, days: all.map(([t, o, h, l, c, v]) => [(t - t0) / DAY_MS, o, h, l, c, v]) };
}

test("TAO in BTC: TAO's closes come from the TAO price rows, exactly; today's open candle stays out", () => {
  const btcAsOf = Date.parse("2026-12-03T21:47:23Z");
  const { t0, days } = taoRows(TAO);
  for (const early of [undefined, { d0: EARLY_D0, tao: EARLY_TAO, btc: EARLY_BTC }]) {
    const series = taoBtcSeries(TAO, TAO_AS_OF, BTC, btcAsOf, early);
    const wire = taoBtcWire(series, t0, days);
    assert.ok(!("tao" in wire), "sent without TAO's closes");
    assert.deepEqual(taoBtcFromDays(wire, t0, days), series);
    assert.equal(JSON.stringify(wire).length < JSON.stringify(series).length * 0.6, true);
    // today (Dec 2, read at 20:08 UTC) is in TAO price's rows, never in the ratio's days
    const today = Math.floor(TAO_AS_OF / DAY_MS);
    assert.equal(t0 / DAY_MS + days.at(-1)[0], today);
    const back = taoBtcFromDays(wire, t0, days);
    assert.ok(back.d0 + back.tao.length - 1 < today || back.tao[today - back.d0] === null);
  }
  // rows that do not give the closes back (a close changed): the series goes whole, its own closes with it
  const series = taoBtcSeries(TAO, TAO_AS_OF, BTC, btcAsOf);
  const bent = days.map((r, i) => (i === days.length - 10 ? [r[0], r[1], r[2], r[3], r[4] * 1.01, r[5]] : r));
  assert.equal(taoBtcWire(series, t0, bent), series);
  assert.deepEqual(taoBtcFromDays(series, t0, bent), series);
});

test("TAO DCA: its closes come from the TAO price rows, exactly, today's candle included; else the series goes whole", () => {
  const { t0, days } = taoRows(TAO);
  for (const series of [dcaSeries(TAO), withEarly(dcaSeries(TAO), { d0: EARLY_D0, c: EARLY_TAO })]) {
    const wire = dcaWire(series, t0, days);
    assert.ok(!("c" in wire), "sent without the closes");
    assert.deepEqual(wire, series.h0 === undefined ? { d0: series.d0, n: series.c.length } : { d0: series.d0, n: series.c.length, h0: series.h0 });
    assert.deepEqual(dcaFromDays(wire, t0, days), series);
    assert.equal(dcaFromDays(wire, t0, days).c.at(-1), TAO.at(-1)[4], "today's close, as dcaSeries has it");
  }
  const series = withEarly(dcaSeries(TAO), { d0: EARLY_D0, c: EARLY_TAO });
  const bent = days.map((r, i) => (i === 3 ? [r[0], r[1], r[2], r[3], r[4] + 0.01, r[5]] : r));
  assert.equal(dcaWire(series, t0, bent), series);
  assert.equal(dcaFromDays(series, t0, bent), series);
  // the page: one rows array for both panels, so it travels once (React sends a repeated object once)
  const bt = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  assert.match(bt, /days: rows\.days,/);
  assert.match(bt, /days=\{rows \? rows\.days : \[\]\}/);
});
