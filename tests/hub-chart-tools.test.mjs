// Drawing and indicators on the Terminal's charts (Dec 28, 2026; Jesus: "people should be able to draw indicators for
// their charts on the swarm terminal"): the indicators against worked examples, and the lines kept in the browser.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../lib/hub/chartTools.ts";
import { LEAD, closesBefore } from "../lib/hub/subnetCandles.ts";
import { TILES, parseLayout } from "../lib/hub/terminal.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const near = (a, b, e = 1e-9) => assert.ok(a !== null && Math.abs(a - b) <= e, `${a} is not ${b}`);
const HOUR = 3_600_000;

test("the exponential average starts as the plain average and then leans on the newest price", () => {
  // 3 periods: k = 1/2
  assert.deepEqual(C.ema([2, 4, 6, 8, 4], 3), [null, null, 4, 6, 5]);
  assert.deepEqual(C.ema([1, 2], 3), [null, null]);
  assert.ok(C.ema(Array(30).fill(7), 9).slice(8).every((x) => Math.abs(x - 7) < 1e-12));
});

test("Bollinger Bands are the 20 close average and two standard deviations either side", () => {
  const v = Array.from({ length: 21 }, (_, i) => (i % 2 ? 11 : 9));
  const b = C.bands(v);
  assert.equal(b.mid[18], null);
  near(b.mid[19], 10);
  near(b.up[19], 12);
  near(b.lo[19], 8);
  const flat = C.bands(Array(20).fill(5));
  assert.deepEqual([flat.up[19], flat.mid[19], flat.lo[19]], [5, 5, 5]);
});

test("RSI is Wilder's: the textbook's 14 day example, 100 when it only rose, 0 when it only fell, 50 when it stood still", () => {
  // the example StockCharts and Wilder's book are checked with
  const v = [44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.614, 46.282, 46.282, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439];
  const r = C.rsi(v);
  assert.ok(r.slice(0, 14).every((x) => x === null));
  near(r[14], 70.53, 0.01);
  near(r[15], 66.32, 0.01);
  near(r[16], 66.55, 0.01);
  near(r[19], 57.97, 0.06);
  assert.equal(C.rsi(Array.from({ length: 20 }, (_, i) => i + 1))[19], 100);
  assert.equal(C.rsi(Array.from({ length: 20 }, (_, i) => 40 - i))[19], 0);
  assert.equal(C.rsi(Array(20).fill(3))[19], 50);
});

test("MACD is the 12 less the 26, its signal the 9 of that, and the bars what is between them", () => {
  const v = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 5) * 8 + i / 4);
  const m = C.macd(v);
  assert.equal(m.line[24], null);
  near(m.line[25], C.ema(v, 12)[25] - C.ema(v, 26)[25]);
  assert.equal(m.signal[32], null);
  near(m.signal[33], m.line.slice(25, 34).reduce((a, x) => a + x, 0) / 9);
  near(m.bars[59], m.line[59] - m.signal[59]);
  assert.ok(C.macd([1, 2, 3]).line.every((x) => x === null));
});

test("an indicator is worked out with the closes before the chart, so it is there from the first candle", () => {
  const all = Array.from({ length: 90 }, (_, i) => 10 + Math.cos(i / 7));
  const candles = all.slice(LEAD).map((c, i) => [i * HOUR, c, c, c, c, null]);
  const row = C.overCandles(all.slice(0, LEAD), candles, (v) => C.ema(v, 50), (m, k) => m.slice(k));
  assert.equal(row.length, candles.length);
  assert.ok(row.every((x) => x !== null));
  near(row[0], C.ema(all, 50)[LEAD]);
});

test("the closes before a chart are a step apart, oldest first, and stop where a reading is missing", () => {
  const pts = Array.from({ length: 100 }, (_, i) => [i * HOUR + 1, i + 1, null]);
  const got = closesBefore(pts, HOUR, 50 * HOUR);
  assert.equal(got.length, 50);
  assert.equal(got.at(-1), 50);
  assert.equal(got.at(-2), 49);
  assert.equal(closesBefore(pts, HOUR, 90 * HOUR).length, LEAD);
  const hole = pts.filter((_, i) => i < 20 || i > 39);
  assert.ok(closesBefore(hole, HOUR, 50 * HOUR).length < 25);
  assert.deepEqual(closesBefore([], HOUR, 50 * HOUR), []);
});

// ---------- the lines

const geo = { n: 10, t0: 0, step: HOUR, sel: null, x: (t) => (t / (10 * HOUR)) * 100, y: (p) => 100 - p, time: (x) => (x / 100) * 10 * HOUR, price: (y) => 100 - y };
const size = { w: 200, h: 100 };

test("what is kept in the browser is made safe: only lines this version draws, with real times and prices", () => {
  const line = ["line", 1, 2, 3, 4];
  const text = JSON.stringify({ v: 1, by: { "64usd": [line, ["level", 5], ["fib", 1, 2, 3, 4], ["level", -1], ["level", "9"], ["line", 1, 2], ["oval", 1], null, ["line", 1, 2, 3, null]], "0tao": [], "x": [line], "<b>": [line], "99999usd": [line] } });
  assert.deepEqual(C.parseBook(text), { "64usd": [line, ["level", 5], ["fib", 1, 2, 3, 4]] });
  for (const bad of [null, "", "{", "[]", "7", '{"v":2,"by":{}}', '{"v":1,"by":3}']) assert.deepEqual(C.parseBook(bad), {});
  assert.equal(C.parseBook(JSON.stringify({ v: 1, by: { "1usd": Array.from({ length: 99 }, (_, i) => ["level", i + 1]) } }))["1usd"].length, C.MOST);
  const book = C.putLines({ "1usd": [line] }, "2tao", [["level", 3]]);
  assert.deepEqual(Object.keys(book), ["1usd", "2tao"]);
  assert.deepEqual(C.putLines(book, "1usd", []), { "2tao": [["level", 3]] });
  assert.equal(C.bookKey(64, "usd"), "64usd");
});

test("a finger lands on the nearest candle, and on its high or low when that is close", () => {
  const candles = [[2 * HOUR, 40, 60, 30, 50, null]];
  assert.deepEqual(C.pinTo({ x: 55, y: 43 }, geo, size, candles), [2.5 * HOUR, 60]);
  assert.deepEqual(C.pinTo({ x: 55, y: 20 }, geo, size, candles), [2.5 * HOUR, 80]);
  // beyond the sides: the first and the last candle's place
  assert.equal(C.pinTo({ x: -40, y: 50 }, geo, size, candles)[0], 0.5 * HOUR);
  assert.equal(C.pinTo({ x: 900, y: 50 }, geo, size, candles)[0], 9.5 * HOUR);
});

test("a line goes on to the right side, is found by a finger near it, and moves whole", () => {
  const d = ["line", 2 * HOUR, 20, 6 * HOUR, 40];
  assert.deepEqual(C.onward(d, geo), { x: 100, y: 40 });
  assert.deepEqual(C.onward(["line", 6 * HOUR, 40, 2 * HOUR, 20], geo), { x: 100, y: 40 });
  assert.equal(C.onward(["line", 2 * HOUR, 20, 2 * HOUR, 40], geo), null);
  near(C.farFrom(d, { x: 80, y: 70 }, geo, size), 0);
  near(C.farFrom(d, { x: 180, y: 45 }, geo, size), 0, 1e-6);
  assert.ok(C.farFrom(d, { x: 80, y: 20 }, geo, size) > 30);
  assert.equal(C.farFrom(["level", 25], { x: 3, y: 70 }, geo, size), 5);
  assert.deepEqual(C.shift(d, HOUR, 5), ["line", 3 * HOUR, 25, 7 * HOUR, 45]);
  assert.deepEqual(C.shift(["level", 5], HOUR, -9), ["level", 5]);
});

test("Fibonacci levels run from where the move ended back to where it began", () => {
  assert.equal(C.fibPrice(100, 200, 0), 200);
  assert.equal(C.fibPrice(100, 200, 1), 100);
  near(C.fibPrice(100, 200, 0.618), 138.2);
  assert.equal(C.farFrom(["fib", 4 * HOUR, 20, 6 * HOUR, 40], { x: 10, y: 60 }, geo, size), Infinity);
  assert.equal(C.farFrom(["fib", 4 * HOUR, 20, 6 * HOUR, 40], { x: 150, y: 70 }, geo, size), 0);
});

// ---------- the tile

test("a chart keeps its indicators; no other tile has them, and unknown ones are dropped", () => {
  const of = (kind, ind) => parseLayout({ v: 1, tiles: [{ id: "a", kind, ind }] }).tiles[0].ind;
  assert.deepEqual(of("chart", ["rsi", "ema9", "nope", "rsi"]), ["ema9", "rsi"]);
  assert.equal(of("chart", []), undefined);
  assert.equal(of("chart", "rsi"), undefined);
  assert.ok(Object.hasOwn(TILES, "list") && of("list", ["rsi"]) === undefined);
});

test("every indicator is named and explained in a few words, and nothing says what a price will do", () => {
  for (const x of [...C.INDICATORS.map((i) => [i.name, i.line]), ...C.TOOLS.map((t) => [t.name, t.how])]) {
    assert.ok(x[0].split(" ").length <= 3 && x[1].split(" ").length <= 7, x.join(": "));
    assert.ok(!/[\u2013\u2014]|\b(buy|sell|will|guarantee)\b/i.test(x.join(" ")), x.join(": "));
  }
});

test("the chart only takes the finger while Draw is on, and what is drawn never leaves the browser", () => {
  const css = read("app/(swarm)/swarm/terminal/_components/terminal.css");
  assert.match(css, /\.ti-lines \{[^}]*pointer-events: none/);
  assert.match(css, /\.ti-lines\[data-draw\] \{[^}]*touch-action: none/);
  for (const f of ["ChartTools.tsx", "lines.ts"]) assert.ok(!/\bfetch\(|sendBeacon|XMLHttpRequest/.test(read(`app/(swarm)/swarm/terminal/_components/${f}`)), f);
});
