// Trending subnets (Jesus, Dec 21, 2026: "take off Fear & Greed tab and instead replace that section w/ a trending tab
// that puts % moves on subnets on Bittensor / So if a subnet moves more than 5% in a certain time frame it plops it up &
// it has the most recent subnet move on the top"): the rule (lib/hub/trending.ts), the blocks read and how the cache
// keeps them, the view (charts/TrendingView.tsx) and its loader (sources-trend.ts). The real data is every subnet's
// price at 163 blocks about 10 minutes apart from Dec 20, 15:44 UTC, and the chain snapshot at block 9,773,447 (Dec 21,
// 2026, 20:43 UTC), read from the public node (tests/fixtures/hub/bt-trend-2026-12-21.json.gz; 9 blocks it no longer
// had are gaps).
import test from "node:test";
import assert from "node:assert/strict";
import { PARTS } from "../lib/hub/hubParts.ts";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { NO_HUB, builtHub } from "./built-hub.mjs";
import {
  TREND_GAP_MS,
  TREND_HOUR,
  TREND_HOURS,
  TREND_KEEP_MS,
  TREND_MIN,
  TREND_REARM,
  TREND_ROWS,
  TREND_ROWS_PHONE,
  TREND_SPANS,
  TREND_STEP,
  fillGaps,
  hourBlocks,
  mergeTrend,
  moveAge,
  movedAt,
  packHour,
  sortMoves,
  stepTrend,
  trendFits,
  trendMoves,
  trendOrder,
  trendPlan,
  unpackHour,
} from "../lib/hub/trending.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const MIN = 60_000;
const HOUR = 60 * MIN;

const FX = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/bt-trend-2026-12-21.json.gz", import.meta.url))).toString("utf8"));
const px = (list) => list.map(([n, rao]) => [n, rao / 1e9]);
const READINGS = [
  ...FX.readings.map(([block, ts, prices]) => ({ block, ts, prices: px(prices) })),
  { block: FX.head, ts: FX.headTs, prices: px(FX.headPrices) },
];
const REGISTERED = new Map(FX.subnets.map(([n, , at]) => [n, at]));
const SPAN = Object.fromEntries(TREND_SPANS.map((s) => [s.key, s.ms]));

/** Readings of one subnet every 10 minutes from t = 0: `prices[i]`, null for a missing reading. */
const series = (prices, netuid = 7) =>
  prices.flatMap((p, i) => (p === null ? [] : [{ block: 1000 + 50 * i, ts: i * 10 * MIN, prices: [[netuid, p]] }]));
const reg = (netuid = 7, at = 1) => new Map([[netuid, at]]);
const flat = (n, p = 1) => Array.from({ length: n }, () => p);

// ---------- the rule

test("the frames: over 5% within 1H (first) or 4H, kept a day, 10 rows before Show all, 8 on a phone", () => {
  assert.equal(TREND_MIN, 0.05);
  assert.equal(TREND_REARM, 0.03);
  assert.deepEqual(TREND_SPANS.map((s) => [s.key, s.ms, s.label]), [["h1", HOUR, "1H"], ["h4", 4 * HOUR, "4H"]]);
  assert.equal(TREND_KEEP_MS, 24 * HOUR);
  assert.deepEqual([TREND_ROWS, TREND_ROWS_PHONE], [10, 8]);
});

test("a move starts at the first reading past 5%, either way; exactly 5% is not a move", () => {
  const at = (p) => trendMoves(series([...flat(7), p]), reg()).h1;
  assert.deepEqual(at(1.0499), []);
  assert.deepEqual(at(0.9501), []);
  assert.deepEqual(stepTrend([], [[7, 0.05], [8, -0.05]], 0), []);
  const up = at(1.0501);
  assert.equal(up.length, 1);
  assert.deepEqual({ netuid: up[0].netuid, at: up[0].at, on: up[0].on }, { netuid: 7, at: 70 * MIN, on: true });
  assert.ok(Math.abs(up[0].ch - 0.0501) < 1e-12);
  assert.ok(at(0.9499)[0].ch < -0.05);
});

test("a move keeps its start and its largest change until it is back under 3%; hovering around 5% is one move", () => {
  // 1 for an hour, then 6%, 4%, 7%, 3.5%, 5.5% above the hour before: one move from the first
  const hover = trendMoves(series([...flat(7), 1.06, 1.04, 1.07, 1.035, 1.055]), reg()).h1;
  assert.equal(hover.length, 1);
  assert.equal(hover[0].at, 70 * MIN);
  assert.ok(Math.abs(hover[0].ch - 0.07) < 1e-12);
  assert.equal(hover[0].on, true);
  // back under 3%: over, but still listed; a new 5% is a new move, with its own time and size
  const over = trendMoves(series([...flat(7), 1.06, 1.02]), reg()).h1[0];
  assert.deepEqual({ at: over.at, on: over.on }, { at: 70 * MIN, on: false });
  assert.ok(Math.abs(over.ch - 0.06) < 1e-12);
  const again = trendMoves(series([...flat(7), 1.06, 1.02, 1.055]), reg()).h1;
  assert.equal(again.length, 1, "one row a subnet: its newest move");
  assert.equal(again[0].at, 90 * MIN);
  assert.ok(Math.abs(again[0].ch - 0.055) < 1e-12);
});

test("a turn past 5% the other way is a new move; a turn short of it ends the old one", () => {
  const up = [{ netuid: 7, at: 0, ch: 0.08, on: true }];
  assert.deepEqual(stepTrend(up, [[7, -0.06]], 10), [{ netuid: 7, at: 10, ch: -0.06, on: true }]);
  assert.deepEqual(stepTrend(up, [[7, -0.04]], 10), [{ netuid: 7, at: 0, ch: 0.08, on: false }]);
  assert.equal(stepTrend(up, [[7, 0.05]], 10), up, "nothing changed: the same array");
  assert.equal(stepTrend(up, [], 10), up, "a subnet without a change keeps its move");
  assert.equal(stepTrend(up, [[7, Number.NaN]], 10), up);
});

test("the newest move is on top; at the same time the larger one first; a day later it is gone", () => {
  let m = stepTrend([], [[1, 0.06], [2, -0.2], [3, 0.01]], HOUR);
  assert.deepEqual(m.map((x) => x.netuid), [2, 1], "the same time: the larger move first");
  m = stepTrend(m, [[3, 0.051]], 2 * HOUR);
  assert.deepEqual(m.map((x) => x.netuid), [3, 2, 1], "the newest on top, however small");
  // an old move that grows keeps its place: the order is when it started
  m = stepTrend(m, [[2, -0.5]], 3 * HOUR);
  assert.deepEqual(m.map((x) => x.netuid), [3, 2, 1]);
  assert.deepEqual(sortMoves(m), m);
  assert.deepEqual(stepTrend(m, [], HOUR + TREND_KEEP_MS).map((x) => x.netuid), [3]);
  assert.deepEqual(stepTrend(m, [], 2 * HOUR + TREND_KEEP_MS), []);
});

test("a move's time is when the price moved, not when an hour ago became a lower price (Fuse, Dec 30, 2026)", () => {
  // sold down 10% at reading 7, bought back at 10, then nobody trades: its change over an hour passes 5% at 13, with no trade
  const s = series([...flat(7), 0.9, 0.9, 0.9, 1, 1, 1, 1, 1]);
  const [m] = trendMoves(s, reg()).h1;
  assert.deepEqual({ ...m, ch: Number(m.ch.toFixed(4)) }, { netuid: 7, at: 100 * MIN, ch: 0.1111, on: true, by: 130 * MIN });
  assert.equal(moveAge(m.at, 132 * MIN, m.from), "32 min ago");
  // it had moved the other way before: the fall is the older move, whatever was found first
  assert.equal(trendMoves(s.slice(0, 8), reg()).h1[0].at, 70 * MIN);
  // readings of that stretch: back to the first one in a row past 5% the same way; a gap is stepped over
  assert.equal(movedAt(100, 0.1, [[1, 111], [2, 101], [3, 107], [4, null], [5, 109]]), 3);
  assert.equal(movedAt(100, 0.1, [[1, 111], [2, 104]]), null, "it has just passed");
  assert.equal(movedAt(100, -0.1, [[1, 111], [2, 91]]), 2);
  assert.equal(movedAt(100, 0.1, []), null);
  // a move that ended and is found again without the price having moved since is the same one, with its largest change
  const old = [{ netuid: 7, at: 50, ch: 0.12, on: false }];
  assert.deepEqual(stepTrend(old, [[7, 0.06]], 90, 80, () => 50), [{ netuid: 7, at: 50, ch: 0.12, on: true }]);
  assert.deepEqual(stepTrend(old, [[7, 0.06]], 90, 80, () => 60), [{ netuid: 7, at: 60, ch: 0.06, on: true, by: 90 }]);
  assert.deepEqual(stepTrend(old, [[7, 0.06]], 90, 80, () => null), [{ netuid: 7, at: 90, ch: 0.06, on: true }]);
  // one the browser found after the server's newest reading stays when the page's next copy comes, however old its time is
  assert.equal(mergeTrend([], 85, [{ netuid: 7, at: 60, ch: 0.06, on: true, by: 90 }]).length, 1);
  assert.equal(mergeTrend([], 95, [{ netuid: 7, at: 60, ch: 0.06, on: true, by: 90 }]).length, 0);
});

test("a price from before a subnet's registration is never used; a subnet not on the list never shows", () => {
  const s = series([...flat(7), 2]);
  assert.equal(trendMoves(s, reg(7, 1000)).h1.length, 1);
  assert.deepEqual(trendMoves(s, reg(7, 1200)).h1, [], "the hour before belonged to another subnet");
  assert.deepEqual(trendMoves(s, reg(8)).h1, []);
  assert.deepEqual(trendMoves([], reg()), { h1: [], h4: [] });
  // a price of zero (a subnet that has not started) is not a change of anything
  assert.deepEqual(trendMoves(series([...flat(7, 0), 2]), reg()).h1, []);
});

test("gaps: the closest reading to an hour before stands in, within a quarter of the hour; past that, no change", () => {
  // the reading 60 minutes before is missing: the ones at 50 or 70 minutes stand in
  assert.equal(trendMoves(series([1, null, 1, 1, 1, 1, 1, 1.1]), reg()).h1.length, 1);
  // nothing between 10 and 100 minutes back
  assert.deepEqual(trendMoves(series([1, null, null, null, null, null, null, null, null, null, 1.1]), reg()).h1, []);
  // the same quarter for the server's readings and the browser's live prices
  assert.deepEqual([44, 45, 60, 75, 76].map((m) => trendFits(HOUR, 0, m * MIN)), [false, true, true, true, false]);
  assert.equal(trendFits(HOUR, undefined, HOUR), false);
  assert.match(read(`${HUB}_components/charts/TrendingView.tsx`), /trendFits\(SPAN_MS\[k\], k === "h1" \? hourAt\(anchorTs, bt\.t\)\.ts : anchorTs\[k\], bt\.t\) \? live : \[\]/);
  // the readings' order does not matter, and a block read twice counts once
  const s = series([...flat(7), 1.06, 1.04, 1.07]);
  assert.deepEqual(trendMoves([...s, s[3], s[7]].reverse(), reg()), trendMoves(s, reg()));
});

test("the real day: every move checks out against the prices, none is missed, the newest first", () => {
  const moves = trendMoves(READINGS, REGISTERED);
  assert.equal(moves.h1.length, 18);
  assert.equal(moves.h4.length, 29);
  // the top of each list, with the numbers as the table writes them
  const row = (m) => `SN${m.netuid} ${(m.ch * 100).toFixed(2)} ${new Date(m.at).toISOString().slice(5, 16)}`;
  assert.deepEqual(moves.h1.slice(0, 4).map(row), ["SN140 10.68 12-21T20:34", "SN132 5.26 12-21T20:24", "SN78 -8.53 12-21T20:04", "SN133 -7.32 12-21T19:54"]);
  assert.deepEqual(moves.h4.slice(0, 2).map(row), ["SN132 7.39 12-21T20:24", "SN139 -7.48 12-21T20:04"]);
  const byTs = new Map(READINGS.map((r) => [r.ts, new Map(r.prices)]));
  for (const { key, ms } of TREND_SPANS) {
    const list = moves[key];
    assert.equal(new Set(list.map((m) => m.netuid)).size, list.length, "one row a subnet");
    for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].at >= list[i].at, "newest first");
    // the change of `netuid` at reading `r`, worked out here the slow way
    const change = (netuid, r) => {
      const want = r.ts - ms;
      const ref = READINGS.filter((x) => x.ts < r.ts).sort((a, b) => Math.abs(a.ts - want) - Math.abs(b.ts - want) || b.ts - a.ts)[0];
      if (!ref || Math.abs(ref.ts - want) > ms / 4 || ref.block < REGISTERED.get(netuid)) return null;
      const now = byTs.get(r.ts).get(netuid);
      const then = byTs.get(ref.ts).get(netuid);
      return now > 0 && then > 0 ? now / then - 1 : null;
    };
    const has = new Map(list.map((m) => [m.netuid, m]));
    for (const netuid of REGISTERED.keys()) {
      const all = READINGS.map((r) => [r.ts, change(netuid, r)]).filter(([t, c]) => c !== null && t > FX.headTs - TREND_KEEP_MS);
      const past = all.filter(([, c]) => Math.abs(c) > TREND_MIN);
      const m = has.get(netuid);
      if (!m) {
        // not listed: it never passed 5%, or only at the end of a move that started more than a day ago
        const tail = past.length ? all.filter(([t]) => t <= past.at(-1)[0]) : [];
        assert.ok(tail.every(([, c]) => Math.abs(c) >= TREND_REARM && c > 0 === past[0][1] > 0), `SN${netuid} ${key}: moved, and not listed`);
        continue;
      }
      assert.ok(past.length > 0, `SN${netuid} ${key}: listed, and never moved`);
      // it was found at a reading past 5%, and at the move's time the price was already that far from the one it is measured from
      const found = m.by ?? m.at;
      const start = all.find(([t]) => t === found);
      assert.ok(start && Math.abs(start[1]) > TREND_MIN && start[1] > 0 === m.ch > 0, `SN${netuid} ${key}: its start`);
      const then = byTs.get(found).get(netuid) / (1 + start[1]);
      for (const r of READINGS.filter((x) => x.ts >= m.at && x.ts <= found && byTs.get(x.ts).get(netuid))) {
        const c = byTs.get(r.ts).get(netuid) / then - 1;
        assert.ok(Math.abs(c) > TREND_MIN && c > 0 === m.ch > 0, `SN${netuid} ${key}: there since its time`);
      }
      assert.ok(all.some(([t, c]) => t >= found && Math.abs(c - m.ch) < 1e-9), `SN${netuid} ${key}: its size`);
      assert.ok(past.every(([t, c]) => t < found || Math.abs(c) <= Math.abs(m.ch) + 1e-9), `SN${netuid} ${key}: the largest`);
    }
  }
});

test("server and browser: the snapshot's prices through either path give the same list", () => {
  const before = trendMoves(READINGS.slice(0, -1), REGISTERED);
  const full = trendMoves(READINGS, REGISTERED);
  const head = READINGS.at(-1);
  for (const { key, ms } of TREND_SPANS) {
    const ref = READINGS.slice(0, -1).reduce((a, r) => (Math.abs(r.ts - (head.ts - ms)) <= Math.abs(a.ts - (head.ts - ms)) ? r : a));
    const then = new Map(ref.prices);
    const changes = head.prices.filter(([n]) => REGISTERED.has(n) && ref.block >= REGISTERED.get(n) && then.get(n) > 0).map(([n, p]) => [n, p / then.get(n) - 1]);
    const between = READINGS.filter((r) => r.ts > ref.ts && r.ts < head.ts).map((r) => [r.ts, new Map(r.prices)]);
    assert.deepEqual(stepTrend(before[key], changes, head.ts, undefined, (n, ch) => movedAt(then.get(n), ch, between.map(([t, p]) => [t, p.get(n)]))), full[key], key);
  }
});

test("the page's next copy: a move seen live keeps its earlier time and larger size, a newer one stays, the rest is the server's", () => {
  const T = 1_000 * MIN;
  const served = [
    { netuid: 1, at: T, ch: 0.06, on: true },
    { netuid: 2, at: T - HOUR, ch: -0.09, on: false },
  ];
  const seen = [
    { netuid: 9, at: T + MIN, ch: 0.07, on: true }, // after the server's newest reading: stays, on top
    { netuid: 1, at: T - 8 * MIN, ch: 0.065, on: true }, // the same move, seen start 8 minutes earlier
    { netuid: 2, at: T - 2 * HOUR, ch: -0.2, on: false }, // over: the server's
    { netuid: 5, at: T - 3 * HOUR, ch: 0.3, on: true }, // not in the server's readings: goes
  ];
  assert.deepEqual(mergeTrend(served, T, seen), [seen[0], { netuid: 1, at: T - 8 * MIN, ch: 0.065, on: true }, served[1]]);
  assert.deepEqual(mergeTrend(served, T, []), served);
});

test("when it moved: just now, minutes, hours", () => {
  const now = 10 * HOUR;
  assert.equal(moveAge(now, now), "Just now");
  assert.equal(moveAge(now + 5_000, now), "Just now", "a clock a little behind");
  assert.equal(moveAge(now - 59_000, now), "Just now");
  assert.equal(moveAge(now - MIN, now), "1 min ago");
  assert.equal(moveAge(now - 59 * MIN, now), "59 min ago");
  assert.equal(moveAge(now - 119 * MIN, now), "1 h ago");
  assert.equal(moveAge(now - 9 * HOUR, now), "9 h ago");
});

test("a page opened after a move started never says it just happened: '<12 min ago', from the reading before", () => {
  // the server's newest reading is 12 minutes old when the page opens, and the first live price is past 5%
  const T = 1_000 * MIN;
  const [m] = stepTrend([], [[7, 0.06]], T + 12 * MIN, T);
  assert.deepEqual(m, { netuid: 7, at: T + 12 * MIN, ch: 0.06, on: true, from: T });
  assert.equal(moveAge(m.at, T + 12 * MIN, m.from), "<12 min ago");
  // a reload a minute later says one minute more, never less
  const [again] = stepTrend([], [[7, 0.06]], T + 13 * MIN, T);
  assert.equal(moveAge(again.at, T + 13 * MIN, again.from), "<13 min ago");
  assert.equal(moveAge(m.at, T + 59.5 * MIN, m.from), "<1 h ago");
  assert.equal(moveAge(m.at, T + 61 * MIN, m.from), "<2 h ago");
  // while the page is open the prices are seconds apart: the time is known
  assert.deepEqual(stepTrend([], [[7, 0.06]], T + 12_000, T), [{ netuid: 7, at: T + 12_000, ch: 0.06, on: true }]);
  assert.deepEqual(stepTrend([], [[7, 0.06]], T + TREND_GAP_MS, T)[0].from, undefined);
  // it grows and ends as any move, and the server's reading of it takes over with the next copy
  const grown = stepTrend([m], [[7, 0.08]], T + 13 * MIN, T + 12 * MIN);
  assert.deepEqual(grown, [{ ...m, ch: 0.08 }]);
  const server = [{ netuid: 7, at: T + 6 * MIN, ch: 0.07, on: true }];
  const both = [{ ...server[0], ch: 0.08 }];
  assert.deepEqual(mergeTrend(server, T + 20 * MIN, grown), both, "the server's own time for it, the larger size");
  assert.deepEqual(mergeTrend(server, T + 11 * MIN, grown), both, "whichever read last");
});

// ---------- the blocks read, and the cache

test("the plan: 28 whole hours of 6 readings and the hour still filling, from the same blocks whatever the head", () => {
  const plan = trendPlan(FX.head);
  assert.equal(TREND_HOUR / TREND_STEP, 6);
  assert.equal(plan.hours.length, TREND_HOURS);
  assert.ok(plan.hours.every((h) => h % TREND_HOUR === 0));
  assert.deepEqual([plan.hours[0], plan.hours.at(-1), plan.open], [9_773_100, 9_765_000, [9_773_400]]);
  assert.deepEqual(hourBlocks(9_773_100), [9_773_100, 9_773_150, 9_773_200, 9_773_250, 9_773_300, 9_773_350]);
  // the list's day and the 4 hours before it are inside
  assert.ok(TREND_HOURS * TREND_HOUR * 12_000 >= TREND_KEEP_MS + SPAN.h4);
  for (let head = 9_773_000; head < 9_773_700; head++) {
    const p = trendPlan(head);
    assert.ok(p.open.length <= 5 && p.open.every((b) => b <= head - 10), String(head));
    assert.equal(p.hours.length, TREND_HOURS);
    const all = [...p.hours.flatMap(hourBlocks), ...p.open].sort((a, b) => a - b);
    for (let i = 1; i < all.length; i++) assert.equal(all[i] - all[i - 1], TREND_STEP, "no hole between the hours and the open one");
    assert.ok(head - all.at(-1) < TREND_STEP + 10);
  }
  for (const bad of [0, 100, Number.NaN, 1.5]) assert.equal(trendPlan(bad), null);
});

test("the order to read in: the last hour, then one an hour over the whole day, then the rest, each block once", () => {
  const plan = trendPlan(FX.head);
  const order = trendOrder(plan);
  assert.equal(order.length, TREND_HOURS * 6 + plan.open.length);
  assert.equal(new Set(order).size, order.length);
  assert.deepEqual(order.slice(0, 6), [9_773_400, 9_773_350, 9_773_300, 9_773_250, 9_773_200, 9_773_150]);
  const coarse = order.slice(6, 6 + TREND_HOURS);
  assert.ok(coarse.every((b) => b % TREND_HOUR === 0) && coarse.at(-1) === plan.hours.at(-1));
  // a pass of 80 on a cold start already has the whole day an hour apart, enough for both frames
  const cold = new Set(order.slice(0, 80));
  const some = trendMoves(READINGS.filter((r) => cold.has(r.block) || r.block === FX.head), REGISTERED);
  assert.ok(some.h1.length >= 10 && some.h4.length >= 20, `${some.h1.length}, ${some.h4.length}`);
});

test("an hour as the cache keeps it: the readings come back the same, a missing one stays missing, about 7.5 KB", () => {
  const by = new Map(READINGS.map((r) => [r.block, r]));
  let whole = 0;
  for (const hour of trendPlan(FX.head).hours) {
    const got = hourBlocks(hour).map((b) => by.get(b) ?? null);
    const packed = packHour(got);
    const text = JSON.stringify(packed);
    assert.ok(text.length < 8_000, `${text.length} bytes`);
    const back = unpackHour(hour, JSON.parse(text));
    assert.deepEqual(back, got.filter(Boolean).map((r) => ({ ...r, prices: [...r.prices].sort((a, b) => a[0] - b[0]) })));
    if (back.length === 6) whole++;
  }
  assert.ok(whole >= 15, `${whole} whole hours`);
  assert.deepEqual(packHour([null, { block: 1, ts: 5, prices: [[2, 0.5]] }]), { ts: [null, 5], n: [2], p: [null, [500_000_000]] });
});

test("where the 10-minute readings are missing the candles' hours stand in, so a day the nodes forgot still has its moves", () => {
  const own = series([...flat(7), 1.08, 1.08]);
  const head = own.at(-1);
  const hours = own.map(({ ts, prices }) => ({ ts, prices }));
  assert.deepEqual(fillGaps(own, hours, head.block, head.ts), own, "nothing to add where there is a reading");
  assert.deepEqual(fillGaps(own, [{ ts: head.ts + 1, prices: [] }], head.block, head.ts), own, "never one after the snapshot");
  // only the snapshot is left: an hour ago, two hours ago
  const back = [2 * HOUR, HOUR].map((ago) => ({ ts: head.ts - ago, prices: [[7, 1]] }));
  const filled = fillGaps([head], back, head.block, head.ts);
  assert.deepEqual(filled.map((r) => r.block), [head.block, head.block - 600, head.block - 300]);
  assert.equal(trendMoves([head], reg()).h1.length, 0);
  assert.ok(Math.abs(trendMoves(filled, reg()).h1[0].ch - 0.08) < 1e-9);
  // the hours counted back are never before the subnet's own registration
  assert.deepEqual(trendMoves(filled, reg(7, head.block - 100)).h1, []);
});

test("a block one server has read is there for the next: the public nodes forget it after 256 blocks", () => {
  const src = read("lib/hub/sources-trend.ts");
  assert.match(src, /\["hub-bt-prices-block-v1"\],\s*\{ revalidate: 172_800, tags: \["hub-bt-prices-hour"\] \}/);
  assert.match(src, /if \(newest - block < RECENT\) await blockIn\(block\);/);
  // looked up before anything is asked of a node; an old block a node forgot is asked for once
  assert.ok(src.indexOf("LOOKUPS, blockIn)") > 0 && src.indexOf("LOOKUPS, blockIn)") < src.indexOf("await readBlocks(todo, newest)"));
  assert.match(src, /for \(const b of missed\) if \(!want\.has\(b\) \|\| newest - b < PUBLIC_REACH\) missed\.delete\(b\);/);
});

test("the loader: public nodes only (never the archive), one entry an hour kept for good, never in the way of the page", () => {
  const src = read("lib/hub/sources-trend.ts");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  assert.ok(src.startsWith('import "server-only";'));
  assert.match(code, /createRpc\(\{ urls: \[BT_RPC, BT_RPC_FALLBACK\],/);
  assert.ok(!/archive/i.test(code), "the archive's budget is the screener's, Stake flow's and the burns page's");
  assert.match(code, /\["hub-bt-prices-hour-v1"\],\s*\{ revalidate: false, tags: \["hub-bt-prices-hour"\] \}/);
  // the cached function reads nothing itself: an hour goes in whole, from this instance's own readings, or not at all
  assert.match(code, /if \(!blocks\.every\(\(b\) => memo\.has\(b\) \|\| missed\.has\(b\)\) \|\| got\.filter\(Boolean\)\.length < HOUR_MIN\) throw new NotYet\(hour\);/);
  // the page waits a limited time, the rest goes on after it
  assert.match(code, /const WAIT_MS = 15_000;/);
  assert.match(code, /after\(\(\) => job\);/);
  // the read starts with the chain snapshot, beside the page's other reads
  assert.match(read(`${HUB}HubPage.tsx`), /getTrendReadings\(b\.ok \? b\.data\.network\.block : null\)/);
});

// ---------- the view

test("the view: the frame switch, one table, the live prices through the server's own rule, a name opens its screener row", () => {
  const src = read(`${HUB}_components/charts/TrendingView.tsx`);
  assert.match(src, /^"use client";/);
  assert.match(src, /useState<TrendKey>\(moves\.h1\.length \|\| !moves\.h4\.length \? "h1" : "h4"\)/);
  assert.match(src, /<Seg label="Time frame" options=\{SPAN_OPTIONS\} value=\{key\} onChange=\{setKey\} \/>/);
  assert.match(src, /Moves over 5%, newest first/);
  // a live price counts once, only when it is newer than every reading of the page's own; only a move seen live is lit
  assert.match(src, /if \(bt && bt !== cur\.bt && bt\.block > block && bt\.t > readAt\)/);
  assert.match(src, /rowClass\(i, m\.at > readAt && m\.from === undefined\)/);
  assert.match(read(`${HUB}_components/TrendingPanel.tsx`), /const times = readings\.map\(\(r\) => r\.ts\);[\s\S]*readAt: Math\.max\(\.\.\.times\),/);
  assert.match(src, /stepTrend\(/);
  assert.match(src, /<a className="trd-sub" href="#screener" onClick=\{\(e\) => go\(e, m\.netuid\)\}>/);
  assert.match(src, /<th scope="row">/);
  assert.match(src, /<time dateTime=\{new Date\(m\.at\)\.toISOString\(\)\} title=\{m\.from === undefined \? utcTime\(m\.at\) : /);
  // every row is in the HTML: only a class says which wait behind Show all
  assert.ok(!/\.slice\(/.test(src), "no row is left out of the HTML");
  assert.ok(!/dangerouslySetInnerHTML|localStorage/.test(src));
});

test("CSS: rows wait behind Show all only with JavaScript; the lit row is still with reduced motion; never gold", () => {
  const css = read(`${HUB}charts-sentiment.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /html\[data-js\] \.trd:not\(\[data-all\]\) \.trd-more \{ display: none; \}/);
  assert.match(css, /html\[data-js\] \.trd:not\(\[data-all\]\) \.trd-more9 \{ display: none; \}/);
  for (const [, sel] of css.matchAll(/([^{}]*\.trd-more9?)\s*\{ display: none; \}/g)) assert.match(sel, /html\[data-js\]/, "never without JavaScript");
  // the time frame's buttons are a label of the frame shown without JavaScript, as in the Bittensor section
  assert.match(css, /html:not\(\[data-js\]\) \.snt \.seg button\[aria-checked="false"\] \{ display: none; \}/);
  assert.match(css, /html:not\(\[data-js\]\) \.snt \.seg button \{ pointer-events: none; cursor: default; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.trd-new > \* \{ animation: none; \} \}/);
  assert.match(css, /\.trd-sub \{[^}]*height: 44px;/, "a 44 px target");
  assert.ok(!/gold|#F5C542/i.test(css));
});

test("the panel: Trending subnets alone, no tabs (Jesus, Dec 21, 2026: 'take off perps tab and eth/btc'; the macro calendar went under the crypto heatmap)", () => {
  const src = read(`${HUB}_components/TrendingPanel.tsx`);
  assert.ok(!/^["']use client["']/.test(src), "a server component");
  const at = (x) => {
    assert.ok(src.includes(x), x);
    return src.indexOf(x);
  };
  assert.ok(at('title="Trending subnets"') < at("<TrendingView {...trend} />"));
  assert.ok(!/<MacroTable\b|term: "Macro"/.test(src + read(`${HUB}_components/charts/TrendingView.tsx`)));
  assert.match(src, /src="Bittensor chain"\s+source="bittensor"/);
  assert.match(src, /<figure className="c-body" aria-labelledby="trending-t">/);
  // without the chain's snapshot the panel says so, as every Bittensor panel does
  assert.match(src, /if \(!bittensor\.ok\) return null;/);
  assert.match(src, /asOf=\{trend && bittensor\.ok \? bittensor\.asOf : null\}/);
  assert.match(src, /unavailableText="Unavailable\. The Bittensor chain did not answer, so no numbers are shown\."/);
  // nothing of the two tabs is left: no switch, no view, no read of their own
  const root = new URL("../", import.meta.url);
  for (const f of ["lib/hub/charts/perps.ts", "lib/hub/charts/ethBtc.ts", "lib/hub/charts/sntViews.ts", ...["PerpsView", "EthBtcView", "SntTabs"].map((c) => `${HUB}_components/charts/${c}.tsx`)]) {
    assert.ok(!existsSync(new URL(f, root)), f);
  }
  const noComments = (x) => x.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  for (const dir of ["lib/hub/", HUB]) {
    for (const f of readdirSync(new URL(dir, root), { recursive: true })) {
      if (/\.(ts|tsx|css)$/.test(f)) assert.ok(!/ETH\/BTC|ethBtc|snt-(?:tab|v|vs|r|t)\b|perpRates|getEthDaily|hub-hl-eth/.test(noComments(read(dir + f))), dir + f);
    }
  }
});

test("the shortcut (Jesus, Dec 21, 2026: 'trending subnets should be a shortcut on the left side'): in the sidebar with the members' pages, and second in the row of panels, right after the screener", () => {
  assert.deepEqual(PARTS[0].panels[1], { id: "trending", label: "Trending subnets", short: "Trending" });
  const side = read(`${HUB}_components/Sidebar.tsx`);
  assert.match(side, /<a href=\{links\.trending\}>Trending<\/a>/);
});

test("the built hub (when present): the rows of panels, one Trending panel, no Perps or ETH/BTC tab", (t) => {
  const dir = builtHub();
  if (!dir) {
    t.skip(NO_HUB);
    return;
  }
  const file = new URL("hub.html", dir);
  const html = readFileSync(file, "utf8");
  // every link of a row lands on something that is on the page, once
  const groups = [...html.matchAll(/<nav class="pb" data-part="([^"]+)" aria-label="([^"]+)">/g)].map((m) => m[2]);
  assert.deepEqual(groups, ["Subnets panels", "TAO panels", "Market panels"]);
  const panels = [...html.matchAll(/<a href="#([^"]+)" data-spy="([^"]+)">([^<]+)<\/a>/g)];
  assert.deepEqual(panels.map((m) => m[3]), PARTS.flatMap((p) => p.panels.map((x) => x.short ?? x.label)));
  for (const [, href, spy, label] of panels) {
    assert.equal(href, spy);
    // US macro is inside the heatmap's panel, made in the browser once it is asked for (panelOpen.ts, Dec 30, 2026)
    assert.equal(html.split(` id="${href}"`).length, href === "us-macro" ? 1 : 2, `#${href} (${label}) is on the page once`);
  }
  assert.equal(html.split(' id="trending"').length, 2);
  assert.ok(!/ETH\/BTC|snt-r-|name="snt-view"/.test(html));
});
