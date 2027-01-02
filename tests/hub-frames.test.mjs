// The Terminal's seven time frames (Dec 30, 2026; Jesus: "y can i only do this timeframe on fuse subnet / all subnets
// should have 1m, 30m, 1h, 4h, 1d, 30d, 1w timeframes"): what each folds from, what is read for the shortest, what a
// browser kept from before, and the dates under them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import * as F from "../lib/hub/fineCandles.ts";
import { FIRST_FRAME, frameKept, frameOf, FRAMES, opensWith } from "../lib/hub/frames.ts";
import * as P from "../lib/hub/pastChart.ts";
import { DAY, foldCandles, HOUR, MINUTE, startOf, WEEK, withLive } from "../lib/hub/subnetCandles.ts";
import { joinBars, withBars } from "../lib/hub/taoPrice.ts";
import * as T from "../lib/hub/terminal.ts";

const { parseLayout } = T;

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const near = (a, b, part = 0.001) => assert.ok(Math.abs(a - b) <= Math.abs(b) * part + 1e-12, `${a} is not ${b}`);
/** A Monday. */
const T0 = Date.UTC(2026, 11, 14);

test("the seven, from the shortest to the longest, the same list for every chart; it opens on the candles that come first", () => {
  assert.deepEqual(FRAMES.map((f) => f.label), ["1m", "30m", "1h", "4h", "1D", "1W", "30D"]);
  assert.deepEqual(FRAMES.map((f) => f.step / MINUTE), [1, 30, 60, 240, 1440, 10_080, 43_200]);
  assert.ok(FRAMES.every((f) => f.span % f.step === 0 && f.span / f.step >= 24 && f.span / f.step <= 90));
  assert.equal(FIRST_FRAME, "4h");
  assert.equal(frameOf(FIRST_FRAME).set, "7d");
  const tile = read("app/(swarm)/swarm/terminal/_components/Tiles.tsx");
  assert.match(tile, /ranges=\{FRAMES\}/, "no subnet has a list of its own");
  // the button and its list say the length and nothing else
  assert.match(read("app/(swarm)/swarm/subnets/_components/Frames.tsx"), /\{on\.label\}[\s\S]*>\{o\.label\}<\/button>/);
});

test("a range a browser kept from before is the nearest frame, never a chart that does not open", () => {
  assert.deepEqual(["1d", "7d", "30d", "90d", "1y", "all"].map(frameKept), ["1h", "4h", "1D", "1D", "1W", "1W"]);
  for (const f of FRAMES) assert.equal(frameKept(f.key), f.key);
  for (const x of [undefined, null, 7, "", "9y", "constructor", "__proto__", {}]) assert.equal(frameKept(x), undefined);
  const kept = (range) => parseLayout({ v: 1, tiles: [{ id: "a", kind: "chart", w: 6, h: 6, n: 47, range }] }).tiles[0];
  assert.equal(kept("1d").range, "1h");
  assert.equal(kept("30D").range, "30D");
  assert.ok(!("range" in kept("2h")));
  // kept once more, it stays what it was
  assert.equal(parseLayout(JSON.parse(JSON.stringify({ v: 1, tiles: [kept("90d")] }))).tiles[0].range, "1D");
});

test("a chart stays on the frame its member picked (Jesus, Jan 1, 2027: \"I want it to stick to the 1m if im on it\")", () => {
  // a signal that was tapped: the same frame, with more candles where its moment is not too far back, else as always
  for (const f of FRAMES) assert.equal(opensWith(f.key), f.span / f.step + 1);
  for (const [key, ago, want] of [["1m", 20 * MINUTE, 46], ["1m", HOUR, 63], ["1m", 3 * HOUR, 46], ["4h", 2 * HOUR, 43], ["4h", 9 * DAY, 57], ["4h", 29 * DAY, 43], ["1D", 29 * DAY, 91]]) assert.equal(opensWith(key, ago), want, `${key} ${ago / HOUR} h`);
  const at = (f) => read(`app/(swarm)/swarm/${f}`);
  // nothing but the menu of frames sets one, and what is on the screen is what was picked
  const [travel, tiles, terminal] = ["useTravel.ts", "Tiles.tsx", "Terminal.tsx"].map((f) => at(`terminal/_components/${f}`));
  assert.equal(travel.match(/onRange\(/g).length, 1);
  assert.match(travel, /const pick = \(k: FrameKey\) => \{[^}]*onRange\(k\);/);
  assert.match(travel, /const range = chosen \?\? FIRST_FRAME;/);
  // the whole screen shows twice as many of the same candles, once they are there, and not fatter ones
  assert.match(travel, /const wide = big && \(short \? half !== undefined && half\[0\] >= whole\.end - opening \* 2 \* step : older !== null\) \? opening \* 2 : opening;/);
  assert.match(tiles, /big: desk\.big === t\.id,/);
  assert.match(tiles, /range=\{trip\.range\}\n\s*onRange=\{trip\.pick\}/);
  assert.ok(!/range:/.test(terminal));
  assert.equal(tiles.match(/\{ range: /g).length, 1);
  // another subnet: the tile goes there as it is; another chart: on the frame of the one that is there
  const mine = T.setTile(T.START, T.START.tiles.find((t) => t.kind === "chart").id, { range: "1m" });
  for (const n of [0, 8, 120]) assert.equal(T.lookAt(mine, n).tiles.find((t) => t.kind === "chart").range, "1m");
  assert.equal(T.addTile(mine, "chart").tiles.at(-1).range, "1m");
  assert.ok(!("range" in T.addTile(T.START, "chart").tiles.at(-1)));
});

test("the other charts open on what was picked last, where they have it, and never write over it", async () => {
  register("./hub-node-hooks.mjs", import.meta.url);
  const { spanOf } = await import("../app/(swarm)/swarm/subnets/_components/span.ts");
  assert.equal(spanOf("1d", "7d", ["1d", "7d", "30d", "90d"]), "1d");
  assert.equal(spanOf(undefined, "7d", ["1d", "7d"]), "7d");
  // a young subnet has no 90 days: the first it has, and the choice is still there for the next one
  assert.equal(spanOf("90d", "7d", ["1d"]), "1d");
  assert.equal(spanOf("90d", "7d", []), "7d");
  const at = (f) => read(`app/(swarm)/swarm/${f}`);
  for (const f of ["subnets/_components/CandleChart.tsx", "whales/_components/SubnetCard.tsx", "whales/_components/WhalePort.tsx", "hub/_components/SubnetDetail.tsx", "hub/_components/charts/TaoView.tsx", "crypto/_components/CoinCard.tsx", "crypto/_components/Market.tsx", "price/_components/TaoChart.tsx", "venice/_components/Panels.tsx"]) {
    assert.match(at(f), /const \[range, setRange\] = useSpan/, f);
    assert.ok(!/useState<\w*Range/.test(at(f)), f);
  }
});

test("a candle begins on the clock, and a week on its Monday", () => {
  for (const { step } of FRAMES) for (const t of [T0, T0 + 1, T0 + 3 * DAY + 5 * HOUR + 7 * MINUTE + 12_000]) {
    const at = startOf(t, step);
    assert.ok(at <= t && t < at + step);
    assert.equal(startOf(at, step), at);
    assert.equal(startOf(at - 1, step), at - step);
  }
  assert.equal(new Date(startOf(T0 + 6.9 * DAY, WEEK)).getUTCDay(), 1);
  assert.equal(startOf(T0 + 6.9 * DAY, WEEK), T0);
});

test("every length folds from the same readings: its open is the last price before it, its close the last in it, and nothing traded is lost", () => {
  // hourly readings a minute before the hour, three months of them
  const from = T0 - 90 * DAY;
  const points = Array.from({ length: 91 * 24 }, (_, i) => [from + i * HOUR - MINUTE, 1 + Math.sin(i / 50) / 2 + i / 5000, i * 2]);
  for (const { key, step } of FRAMES.filter((f) => f.step >= HOUR)) {
    const c = P.pastCandles({ points, rate: points.map(() => 250) }, step, "tao");
    assert.ok(c.length > 1, key);
    c.forEach(([t, o, h, l, k, v], i) => {
      const own = points.filter((x) => x[0] >= t && x[0] < t + step);
      const before = points.findLast((x) => x[0] < t);
      assert.equal(t, startOf(t, step));
      assert.equal(k, own.at(-1)[1], `${key} ${i}`);
      assert.equal(o, (before ?? own[0])[1]);
      assert.equal(h, Math.max(o, ...own.map((x) => x[1])));
      assert.equal(l, Math.min(o, ...own.map((x) => x[1])));
      if (before) assert.equal(v, own.at(-1)[2] - before[2]);
    });
    // the live price goes into the one that is open, and starts the next
    const last = c.at(-1);
    assert.equal(withLive(c, step, last[0] + step - 1, 9).length, c.length);
    assert.deepEqual(withLive(c, step, last[0] + step, 9).at(-1), [last[0] + step, last[4], 9, last[4], 9, null]);
  }
});

test("where a price was kept once a day, a day's candle runs from one to the next, at the day it is mostly in", () => {
  // at 0:13 the price is the day before's last, at 20:20 its own day's
  // the one at 0:13 also has the day still open after its last price; nothing is known before the first
  for (const [at, day, many] of [[13 * MINUTE, 199, 400], [20.33 * HOUR, 200, 399]]) {
    const points = Array.from({ length: 400 }, (_, i) => [T0 - (400 - i) * DAY + at, 1 + i / 100, i * 10]);
    const past = { points, rate: points.map(() => 250) };
    const c = P.pastCandles(past, DAY, "tao");
    assert.equal(c.length, many);
    assert.deepEqual(c.find((x) => x[0] === T0 - (400 - day) * DAY).slice(1), [2.99, 3, 2.99, 3, 10]);
    assert.deepEqual(P.pastCandles(past, DAY, "usd").find((x) => x[0] === T0 - (400 - day) * DAY).slice(1), [747.5, 750, 747.5, 750, 2500]);
    // a day nobody read stays a gap
    const gap = P.pastCandles({ points: points.filter((_, i) => i !== 200), rate: points.slice(1).map(() => 250) }, DAY, "tao");
    assert.ok(gap.length < c.length && gap.every((x) => c.some((y) => y[0] === x[0] && y[1] === x[1] && y[4] === x[4])));
    // four hours of such days there are none
    assert.equal(P.pastCandles(past, 4 * HOUR, "tao").length <= 1, true);
  }
});

test("a young subnet has as many candles as it has lived, and no more; its window is never narrower than a dozen", () => {
  const born = T0 + 5 * HOUR;
  const points = Array.from({ length: 9 * 24 }, (_, i) => [born + i * HOUR, 0.01 + i / 1e5, i]);
  const past = P.joinPast(null, { v: null, first: born, ...P.packSince(points, () => 250, 0, 50 * MINUTE) });
  const of = (key) => P.pastCandles(past, frameOf(key).step, "usd");
  // nine times 24 hours from a Monday morning: ten days, two weeks, and one 30 day candle or two
  assert.equal(of("1D").length, 10);
  assert.deepEqual(of("1W").map((c) => c[0]), [T0, T0 + WEEK]);
  assert.ok(of("30D").length <= 2);
  assert.ok(of("1h").length >= 9 * 24 - 1);
  const track = P.trackOf(of("1W"), WEEK);
  assert.equal(P.windowOf({ n: 53, end: null }, track).n, P.LEAST);
});

// ---------- minutes and half hours

const HEAD = { b: 9_000_000, t: T0 + 10 * HOUR + 24_000 };
const at = (b) => HEAD.t - (HEAD.b - b) * F.BLOCK;
/** A pool: its price steps up by a hundredth in the blocks given, where 5 TAO are traded; the chain buys a little in every block. */
const pool = (trades) => (b) => {
  const done = trades.filter((x) => x <= b).length;
  return { t: at(b), p: 0.02 * 1.01 ** done, v: 1000 + (b - HEAD.b) * 0.03 + done * 5 };
};
/** Reads until nothing is left to read, as the browser does; how many blocks in each turn. */
function readAll(of, step, from, had = F.NONE_HAD, reads = new Map()) {
  const turns = [];
  for (;;) {
    const left = F.needs(reads, HEAD, step, from, had);
    if (!left.length) return { reads, turns };
    assert.ok(turns.length < 5);
    assert.ok(left.every((x, i) => i === 0 || x.b !== left[i - 1].b));
    turns.push(left.length);
    for (const { b, t, v } of left) {
      near(t, at(b), 1e-9);
      const x = of(b);
      reads.set(b, { t: v ? x.t : t, p: x.p, v: v ? x.v : (reads.get(b)?.v ?? null) });
    }
  }
}

test("the last block before a minute, counted from one whose time is known", () => {
  const edge = T0 + 10 * HOUR;
  assert.equal(at(F.blockBefore(HEAD, edge)), edge - F.BLOCK);
  assert.equal(at(F.blockBefore(HEAD, HEAD.t)), HEAD.t - F.BLOCK);
  assert.equal(at(F.blockBefore(HEAD, edge - 5 * MINUTE)), edge - 5 * MINUTE - F.BLOCK);
});

test("1m: one block a minute, and all of a minute's blocks only where somebody traded", () => {
  const start = T0 + 10 * HOUR - 45 * MINUTE;
  const first = F.blockBefore(HEAD, start);
  // two trades within one minute, up at its second block and at its fourth
  const busy = F.blockBefore(HEAD, start + 20 * MINUTE);
  const { reads, turns } = readAll(pool([busy + 2, busy + 4]), MINUTE, start);
  assert.deepEqual(turns, [46, 4]);
  const c = F.fineCandles(reads.values(), [], MINUTE, () => 1);
  assert.equal(c.length, 45);
  assert.equal(c[0][0], start);
  assert.ok(c.every((x, i) => !i || x[0] - c[i - 1][0] === MINUTE));
  const [, o, h, l, k, v] = c[20];
  near(o, 0.02);
  near(k, 0.02 * 1.01 ** 2);
  assert.deepEqual([h, l], [k, o]);
  near(v, 10 + 5 * 0.03, 0.01);
  // a quiet minute is flat because the pool stood still, with the little the chain bought itself
  assert.deepEqual(c[7].slice(1, 5), [0.02, 0.02, 0.02, 0.02]);
  near(c[7][5], 0.15, 0.01);
  assert.ok(reads.size < 60 && first === Math.min(...reads.keys()));
  // everything traded is in one of them
  near(c.reduce((s, x) => s + x[5], 0), 45 * 0.15 + 10, 0.01);
});

test("1m: a price that came back within the minute is in its wick", () => {
  const start = T0 + 10 * HOUR - 10 * MINUTE;
  const b0 = F.blockBefore(HEAD, start + 3 * MINUTE);
  const flat = pool([]);
  const of = (b) => ({ ...flat(b), p: b === b0 + 2 ? 0.03 : 0.02, v: flat(b).v + (b >= b0 + 2 ? 4 : 0) + (b >= b0 + 3 ? 4 : 0) });
  const c = F.fineCandles(readAll(of, MINUTE, start).reads.values(), [], MINUTE, () => 1);
  assert.deepEqual(c[3].slice(1, 5), [0.02, 0.03, 0.02, 0.02]);
});

test("a minute whose block was not read has no candle, and what was traded next to it is not made up", () => {
  const start = T0 + 10 * HOUR - 10 * MINUTE;
  const { reads } = readAll(pool([]), MINUTE, start);
  reads.delete(F.blockBefore(HEAD, start + 4 * MINUTE));
  const c = F.fineCandles(reads.values(), [], MINUTE, () => 1);
  assert.equal(c.length, 9);
  assert.ok(!c.some((x) => x[0] === start + 3 * MINUTE));
  const after = c.find((x) => x[0] === start + 4 * MINUTE);
  assert.equal(after[5], null, "since when is not known");
  assert.equal(c.find((x) => x[0] === start + 5 * MINUTE)[5] === null, false);
  // the running candle knows its price from the blocks heard, and what was traded only once it is counted
  reads.set(HEAD.b, { t: HEAD.t, p: 0.021, v: null });
  assert.deepEqual(F.fineCandles(reads.values(), [], MINUTE, () => 1).at(-1), [T0 + 10 * HOUR, 0.02, 0.021, 0.02, 0.021, null]);
});

test("30m: the server's ten minutes in between for the past day, and before that the blocks themselves", () => {
  const start = T0 + 10 * HOUR - 6 * HOUR;
  const of = pool([HEAD.b - 700, HEAD.b - 1300]);
  const from10 = start + 3 * HOUR + 4 * MINUTE;
  const own = Array.from({ length: 18 }, (_, i) => ({ t: from10 + i * 10 * MINUTE, p: 0 })).filter((x) => x.t <= HEAD.t).map((x) => ({ t: x.t, p: of(Math.floor(HEAD.b - (HEAD.t - x.t) / F.BLOCK)).p }));
  const { reads, turns } = readAll(of, 30 * MINUTE, start, F.hadOf(own.map((x) => x.t), new Map(), 30 * MINUTE));
  // 13 marks and the newest block; then two in each of the 6 candles that began before the server's readings
  assert.deepEqual(turns, [14, 12]);
  // it missed two of three in one half hour: that one is read like the older ones
  const holes = own.map((x) => x.t).filter((t) => t < start + 5 * HOUR || t > start + 5 * HOUR + 15 * MINUTE);
  assert.deepEqual(readAll(of, 30 * MINUTE, start, F.hadOf(holes, new Map(), 30 * MINUTE)).turns, [14, 14]);
  const c = F.fineCandles(reads.values(), own, 30 * MINUTE, () => 200);
  assert.equal(c.length, 13);
  assert.ok(c.every((x, i) => (!i || x[0] - c[i - 1][0] === 30 * MINUTE) && x[5] !== null));
  near(c.at(-1)[4], 0.02 * 1.01 ** 2 * 200);
  near(c.reduce((s, x) => s + x[5], 0), (10 + ((HEAD.t - start) / F.BLOCK) * 0.03) * 200, 0.02);
  // before any block is read, the server's own are there
  assert.equal(F.fineCandles([], own, 30 * MINUTE, () => 200)[0][0], startOf(from10, 30 * MINUTE) + 30 * MINUTE);
});

test("what is read once is not asked for again, and a new minute asks for one block", () => {
  const start = T0 + 10 * HOUR - 45 * MINUTE;
  const { reads } = readAll(pool([]), MINUTE, start);
  const later = { b: HEAD.b + 5, t: HEAD.t + MINUTE };
  assert.deepEqual(F.needs(reads, later, MINUTE, start, F.NONE_HAD).map((x) => [x.b, x.v]), [[F.blockBefore(later, T0 + 10 * HOUR + MINUTE), true]]);
  // half hours: the running one is counted again after two minutes, not at every block
  const seen = F.hadOf(Array.from({ length: 12 }, (_, i) => start + i * 10 * MINUTE), new Map(), 30 * MINUTE);
  const half = readAll(pool([]), 30 * MINUTE, start, seen).reads;
  assert.deepEqual(F.needs(half, later, 30 * MINUTE, start, seen), []);
  assert.deepEqual(F.needs(half, { b: HEAD.b + 10, t: HEAD.t + 2 * MINUTE }, 30 * MINUTE, start, seen).map((x) => x.b), [HEAD.b + 10]);
});

test("in dollars, each price at what one TAO cost at that moment; before that is known there is none", () => {
  const rate = F.rateOf(F.ratesOf([[T0, 200, 260, 190, 230], [T0 + MINUTE, 230, 231, 200, 210]], MINUTE));
  assert.equal(rate(T0 - 1), null);
  assert.equal(rate(T0), 200);
  near(rate(T0 + 30_000), 215, 1e-4);
  near(rate(T0 + MINUTE + 59_999), 210);
  assert.equal(rate(T0 + HOUR), 210);
  assert.equal(F.rateOf([])(T0), null);
  const c = F.fineCandles([{ t: T0 - 12_000, p: 0.1, v: 5 }, { t: T0 + 48_000, p: 0.1, v: 5 }, { t: T0 + MINUTE + 48_000, p: 0.1, v: 6 }], [], MINUTE, rate);
  // the block before TAO's own first minute is not used
  assert.equal(c.length, 1);
  assert.equal(c[0][0], T0 + MINUTE);
});

test("the server's readings of the past day, some ten minutes apart, come back as they went in", () => {
  const points = Array.from({ length: 168 }, (_, i) => [T0 + i * 10 * MINUTE + 12_000 * (i % 3), 0.04 + i / 1e4, null]);
  const back = P.unpackNear(P.packNear(points, (t) => 200 + (t - T0) / DAY));
  assert.equal(back.length, 168);
  back.forEach((x, i) => { assert.equal(x.t, points[i][0]); near(x.p, points[i][1]); near(x.usd, 200 + (x.t - T0) / DAY); });
  // a reading TAO had no price at is left out
  assert.equal(P.unpackNear(P.packNear(points, (t) => (t < T0 + HOUR ? null : 200))).length, 162);
});

test("TAO's hourly candles never go into its minutes, and its minutes make its half hours", () => {
  const minutes = Array.from({ length: 120 }, (_, i) => [T0 + i * MINUTE, 200 + i, 202 + i, 199 + i, 201 + i]);
  const row = minutes.map((b) => [...b, null]);
  assert.equal(withBars(row, MINUTE, [[T0 + HOUR, 1, 999, 0, 5]]), row);
  assert.deepEqual(joinBars(minutes, 30 * MINUTE, 0).map((c) => c.slice(1, 5)), [[200, 231, 199, 230], [230, 261, 229, 260], [260, 291, 259, 290], [290, 321, 289, 320]]);
});

test("the dates under them: minutes under minutes, the day at midnight, months under weeks; they move with their candles", () => {
  const texts = (t0, n, step) => P.dateMarks(t0, n, step, 5).map((m) => m.text);
  // 3 PM in New York
  const three = Date.UTC(2026, 11, 30, 20);
  assert.deepEqual(texts(three - 5 * MINUTE, 46, MINUTE), ["3:00 PM", "3:10 PM", "3:20 PM", "3:30 PM"]);
  assert.deepEqual(texts(Date.UTC(2026, 11, 31, 4, 35), 46, MINUTE), ["11:40 PM", "11:50 PM", "Dec 31", "12:10 AM"]);
  assert.deepEqual(texts(three - DAY, 49, 30 * MINUTE), ["6 PM", "Dec 30", "6 AM", "12 PM"]);
  for (const { step, span } of FRAMES) {
    const n = span / step + 1;
    const marks = (t0) => P.dateMarks(t0, n, step, 5).map((m) => ({ t: Math.round((t0 + m.i * step) / 1000) * 1000, text: m.text }));
    const t0 = startOf(three, step) - span;
    const a = marks(t0);
    assert.ok(a.length >= 2 && a.length <= 6, `${n} of ${step / MINUTE} minutes: ${a.map((m) => m.text)}`);
    assert.ok(a.every((m) => startOf(m.t, step) === m.t), "each under a candle");
    const b = new Map(marks(t0 + step / 3).map((m) => [m.t, m.text]));
    for (const m of a) if (b.has(m.t)) assert.equal(b.get(m.t), m.text);
  }
});

test("the blocks are read by the member's browser from Bittensor's own nodes, only for the two short frames and while they are looked at", () => {
  const f = read("app/(swarm)/swarm/terminal/_components/fine.ts");
  // a node with no room, or an archive that wants a rest, failed: it did not say that the block has no price
  assert.match(f, /const NO_ROOM = new Set\(\[-32004, -32005\]\);/);
  assert.match(f, /if \(all\.some\(\(x\) => NO_ROOM\.has\(x\.error\?\.code \?\? 0\)\)\) throw/);
  assert.ok(!/https?:|wss?:|sendBeacon|localStorage/.test(f), "the nodes' names are burnsLive.ts's");
  assert.match(f, /document\.visibilityState !== "visible"/);
  assert.match(f, /import \{ ARCHIVE_HTTP, BURNS_HTTP,/);
  const t = read("app/(swarm)/swarm/terminal/_components/useTravel.ts");
  assert.match(t, /const short = step < HOUR \? step : 0;/);
  assert.match(t, /useFine\(n, since \? short : 0,/);
  assert.match(t, /useTaoBars\(sinceTao \|\| unit === "usd" \? short : 0\)/);
  // our server's part is TAO's own candles, kept by the CDN
  const route = read("app/(swarm)/swarm/api/hub/tao/[frame]/route.ts");
  assert.match(route, /s-maxage=\$\{keep\}/);
  assert.ok(!/isMember|cookies|headers\(\)/.test(route));
});

test("a minute opens at the block before it, however little is known", () => {
  const c = foldCandles([[T0 - 12_000, 1, 0], [T0 + 48_000, 1, 1]], MINUTE, T0, T0 + 48_000);
  assert.deepEqual(c, [[T0, 1, 1, 1, 1, 1]]);
});

test("a long date does not stick out at the chart's left side", () => {
  const jan = Date.UTC(2026, 0, 2);
  const marks = P.dateMarks(startOf(jan, 30 * DAY), 12, 30 * DAY, 4);
  assert.ok(marks.length > 1);
  for (const { i, text } of marks) assert.ok((i + 0.5) / 12 >= (text.length > 7 ? 0.06 : 0.04), text);
});
