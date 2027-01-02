// One subnet's own trades (Jesus, Dec 29, 2026: "a recent trades tab for the subnet that's loaded"): the past day's, read
// once for every member and kept by subnet, joined to what the browser hears.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { addressOf } from "../lib/hub/myWallet.ts";
import { bytesOfHex, rawOfAddress, tradesOf } from "../lib/hub/tape.ts";
import { BOOK_MIN_TAO, BOOK_MOST, DAY_BLOCKS, cover, joinTrades, mergeBook, nextHole, slimOf, tradeOf } from "../lib/hub/tradeBook.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const T0 = 1_798_519_656_000;
const trade = (block, at, o = {}) => ({ id: `${block}-${at}-0`, block, ts: T0 + (block - 1000) * 12_000, w: "ab".repeat(32), n: 64, buy: true, tao: 1.5, ...o });

test("a trade is kept short and read back the same, from real blocks", () => {
  const { codes, fx } = JSON.parse(gunzipSync(readFileSync(new URL("tests/fixtures/hub/whale-tape-2026-12-29.json.gz", root))));
  const all = fx.flatMap((x) => tradesOf(bytesOfHex(x.raw), codes, x.block, T0));
  assert.ok(all.length >= 5);
  for (const t of all) {
    const back = tradeOf(JSON.parse(JSON.stringify(slimOf(t))), t.n);
    assert.deepEqual({ ...back, tao: 0 }, { ...t, tao: 0 });
    assert.ok(Math.abs(back.tao - t.tao) <= t.tao * 1e-4);
    assert.equal(rawOfAddress(addressOf(t.w)), t.w, "the wallet a tap opens is the one that traded");
  }
});

test("a subnet keeps its newest trades, the newest first, each once", () => {
  const many = Array.from({ length: 130 }, (_, i) => slimOf(trade(1000 + i, 1)));
  const got = mergeBook(many.slice(0, 80), [...many.slice(60), many[70]]);
  assert.equal(got.length, BOOK_MOST);
  assert.deepEqual([got[0][0], got.at(-1)[0]], [1129, 1030]);
  // hours read later go between: the oldest leave first
  assert.deepEqual(mergeBook([slimOf(trade(9, 1)), slimOf(trade(2, 1))], [slimOf(trade(5, 2)), slimOf(trade(5, 1))]).map((t) => `${t[0]}-${t[1]}`), ["9-1", "5-2", "5-1", "2-1"]);
});

test("the blocks still to read: the newest first, then the hole behind them, back to a day ago and no further", () => {
  assert.deepEqual(cover([[10, 20]], [[21, 30]]), [[10, 30]]);
  assert.deepEqual(cover([[10, 20]], [[40, 50], [15, 25]]), [[40, 50], [10, 25]]);
  assert.deepEqual(nextHole([], 10_000, DAY_BLOCKS, 100), [9_901, 10_000]);
  assert.deepEqual(nextHole([[9_000, 9_960]], 10_000, DAY_BLOCKS, 100), [9_961, 10_000]);
  assert.deepEqual(nextHole([[9_901, 10_000], [9_000, 9_850]], 10_000, DAY_BLOCKS, 100), [9_851, 9_900]);
  assert.deepEqual(nextHole([[9_000, 10_000]], 10_000, DAY_BLOCKS, 100), [8_900, 8_999]);
  assert.deepEqual(nextHole([[2_850, 10_000]], 10_000, DAY_BLOCKS, 100), [2_801, 2_849]);
  assert.equal(nextHole([[2_801, 10_000]], 10_000, DAY_BLOCKS, 100), null);
  // from nothing to a whole day, part by part, with a head that moves on
  let read = [];
  let head = 20_000;
  for (let i = 0; i < 90; i++) {
    const hole = nextHole(read, head, DAY_BLOCKS, 100);
    if (!hole) break;
    assert.ok(hole[1] - hole[0] < 100 && hole[0] <= hole[1]);
    read = cover(read, [hole]);
    if (i % 10 === 9) head += 4;
  }
  assert.deepEqual([read.length, read[0][1] - read[0][0] >= DAY_BLOCKS - 1], [1, true]);
});

test("the server's trades and the browser's are one list, and a hole between them is never passed over", () => {
  const book = { block: 1100, at: T0 + 100 * 12_000, from: 900, more: false, trades: [slimOf(trade(1090, 3)), slimOf(trade(950, 1))] };
  const tape = { ready: true, since: T0 + 85 * 12_000, trades: [trade(1120, 1), trade(1110, 1, { n: 51 }), trade(1105, 1, { tao: BOOK_MIN_TAO / 2 }), trade(1090, 3)] };
  const got = joinTrades(book, tape, 64);
  assert.deepEqual(got.trades.map((t) => t.block), [1120, 1090, 950]);
  assert.deepEqual([got.since, got.apart], [T0 - 100 * 12_000, false]);
  // the tab was away: what was heard since does not touch what the server said, so only the tape counts until it is asked again
  const away = joinTrades(book, { ...tape, since: T0 + 110 * 12_000 }, 64);
  assert.deepEqual([away.trades.map((t) => t.block), away.since, away.apart], [[1120, 1090], T0 + 110 * 12_000, true]);
  // while it is asked nothing goes that stands there, and it still says that there is a hole (Jan 2, 2027: what our server knows is shown at once, up to 12 minutes old)
  const asking = joinTrades(book, { ...tape, since: T0 + 110 * 12_000 }, 64, true);
  assert.deepEqual([asking.trades.map((t) => t.block), asking.since, asking.apart], [[1120, 1090, 950], T0 - 100 * 12_000, true]);
  // just opened: the tape heard its first block and still waits for the minutes before it, so the server's trades stay
  const early = joinTrades(book, { ready: false, since: T0 + 130 * 12_000, trades: [] }, 64);
  assert.deepEqual([early.trades.map((t) => t.block), early.apart], [[1090, 950], false]);
  // a full list goes back to its last trade, not to the first block read
  const full = joinTrades({ ...book, trades: Array.from({ length: BOOK_MOST }, (_, i) => slimOf(trade(1090 - i, 0))) }, { ready: false, since: null, trades: [] }, 64);
  assert.equal(full.since, trade(1090 - BOOK_MOST + 1, 0).ts);
  assert.deepEqual(joinTrades(null, { ready: false, since: null, trades: [] }, 64), { trades: [], since: null, apart: false });
});

test("a subnet's trades never wait for the blocks since: what is known comes at once, the rest on top of it", () => {
  const ask = read("app/(swarm)/swarm/whales/_components/netTrades.ts");
  assert.match(ask, /await ask\(n, had \? newTradesUrl\(n\) : tradesUrl\(n\)\);/);
  assert.match(ask, /const soon = !had && !!next\?\.late;/);
  assert.match(ask, /if \(soon\) void go\(\);/);
  assert.match(ask, /joinTrades\(book, tape, n, !answered \|\| !got\.over\)/);
  const src = read("lib/hub/sources-trades.ts");
  // somebody who comes before anything was ever read still waits for it
  assert.match(src, /if \(behind\(state\) > BEHIND && !\(known && state\)\) \{/);
  assert.match(src, /late: behind\(state\) > BEHIND/);
});

test("the past day is for members, comes from our server alone, and is read by one server at a time", () => {
  const route = read("app/(swarm)/swarm/api/hub/trades/[n]/route.ts");
  assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/);
  assert.match(route, /if \(book\.more && !known\) after\(\(\) => growBook\(began \+ 50_000\)\);/);
  const source = read("lib/hub/sources-trades.ts");
  assert.ok(source.startsWith('import "server-only";'));
  // the lock outlives the work: after the clock's work became longer than a minute, a second server could begin beside it
  assert.match(source, /\["SET", LOCK, 1, "NX", "EX", Math\.max\(60, Math\.ceil\(\(until - Date\.now\(\)\) \/ 1_000\) \+ 10\)\]/);
  // the archive takes 50 calls a request
  assert.match(source, /\[ns\.slice\(0, 50\), ns\.slice\(50\)\]/);
  assert.match(source, /const PART = 100;/);
  assert.doesNotMatch(read("app/(swarm)/swarm/whales/_components/netTrades.ts"), /https?:|wss?:/);
});

test("what the node refuses is asked for again, and only that, as long as there is time", async () => {
  const { askTill } = await import("../lib/hub/tradeBook.ts");
  const asked = [];
  // gives three blocks a time, and the first time one of its two answers never comes
  const node = (ns) => {
    asked.push([...ns]);
    const give = ns.slice(0, 3).map((n) => [n, `b${n}`]);
    return asked.length === 1 ? [Promise.reject(new Error("TimeoutError")), Promise.resolve(give)] : [Promise.resolve(give), []];
  };
  const rests = [];
  const got = await askTill(node, [9, 8, 7, 6, 5, 4, 3], [5, 10, 20], async (ms) => (rests.push(ms), true));
  assert.deepEqual([...got.keys()], [9, 8, 7, 6, 5, 4, 3]);
  assert.deepEqual(asked.map((a) => a.length), [7, 4, 1]);
  assert.deepEqual(rests, [5, 10]);
  // no time for a rest: what there is
  asked.length = 0;
  assert.equal((await askTill(node, [9, 8, 7, 6], [5], async () => false)).size, 3);
  // nothing at all: why
  await assert.rejects(askTill(() => [Promise.reject(new Error("HTTP 429"))], [1, 2], [0], async () => true), /HTTP 429/);
  await assert.rejects(askTill(() => [[]], [1, 2], [0], async () => true), /no block was read/);
});
