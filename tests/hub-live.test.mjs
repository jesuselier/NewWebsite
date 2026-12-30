// The hub's live numbers (Jesus, Dec 7, 2026: "it can update live as it updates in the market"): the live endpoint's
// reads and wire format, and the browser's derivations (lib/hub/live.ts). The rule under test: given the server's own
// price, every live derivation returns the server's own number (the same change, the same tile colour, the same sum),
// so a live tile and a server tile can never disagree; a live number replaces a server one only when it is newer.
// Fixtures: Hyperliquid's allMids of Dec 7, 2026 (about 16:14 UTC, 1,436 entries), the marks of Dec 4, the chain
// recording of Dec 2 (block 9,635,278), the Dec 2 snapshot and history, the Dec 3 archive read, the Dec 4 sums.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { readLiveHead } from "../lib/hub/bittensorReader.ts";
import { RECENT_SPANS, anchorTimes, decodePrices, okTs, priceChange, priceOf, recentChanges, spanFits } from "../lib/hub/bittensorRecent.ts";
import { LIVE_CHANGE_KEYS, ranks, screenerItems, sortItems } from "../lib/hub/bittensorScreener.ts";
import { changesByNetuid, screenerRow } from "../lib/hub/btHistory.ts";
import { BT_RPC, builderFor, createRpc, readSnapshot, resetBuilders } from "../lib/hub/chain.ts";
import { compactEmission, emissionInput, emissionTable, emissionTableParts, emissionUsdCell } from "../lib/hub/charts/emission.ts";
import { MARKET_STEPS, SUBNET_STEPS, heatStep, subnetTiles, subnetTable } from "../lib/hub/charts/heatmap.ts";
import { sumOfPrices, sumSeries } from "../lib/hub/charts/sumPrices.ts";
import { DAY_MS } from "../lib/hub/candles.ts";
import { parseAllMids, parseMarks } from "../lib/hub/hyperliquid.ts";
import {
  LIVE_AGAIN_MS,
  LIVE_BACKOFF_MS,
  LIVE_PATH,
  LIVE_POLL_MS,
  LIVE_TIMEOUT_MS,
  chainPart,
  withHeld,
  liveAsOf,
  liveEmission,
  liveMarketCoins,
  livePrice,
  liveRanks,
  liveScreenerItems,
  liveSumSeries,
  liveTaoBtc,
  liveTaoDays,
  liveTaoMark,
  liveTaoUsd,
  liveWire,
  mergeLive,
  nextPollIn,
  pairNow,
  pairRatio,
  parseLiveWire,
} from "../lib/hub/live.ts";
import { change24h, marketCoins, shownPx } from "../lib/hub/market.ts";
import { CHAIN_EVERY_MS, MIDS_EVERY_MS } from "../lib/hub/liveReads.ts";
import { historyDec2, snapshotDec2 } from "./hub-bt-fixtures.mjs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));

const ALL_MIDS = gz("hl-allmids-2026-12-07.json.gz");
const MIDS_AT = Date.UTC(2026, 11, 7, 16, 14);
const MARKS = parseMarks(gz("hl-meta-ctxs-2026-12-04.json.gz"));
const COINS = marketCoins(MARKS.coins);
const MARKS_AT = Date.UTC(2026, 11, 4, 5, 28);

/** The browser's view of a wire answer (what the poller publishes). */
const decoded = (hl, bt) => parseLiveWire(JSON.parse(JSON.stringify(liveWire(hl, bt))));
const midsOf = (coins, t) => decoded({ t, mids: Object.fromEntries(coins.map((c) => [c.coin, c.price])) }, null).hl;

// ---------- Hyperliquid's allMids

test("allMids: every perp's mid by its own name (235 of 1,436 entries on Dec 7); spot pairs left out", () => {
  const mids = parseAllMids(ALL_MIDS);
  assert.equal(Object.keys(ALL_MIDS).length, 1436);
  assert.equal(Object.keys(mids).length, 235);
  assert.equal(mids.BTC, 47901.5);
  assert.equal(mids.TAO, 155.31);
  assert.ok(mids.kPEPE > 0, "a 1,000-unit perp keeps its own name");
  for (const k of Object.keys(mids)) assert.match(k, /^[A-Za-z0-9]{1,20}$/);
  assert.ok(!("PURR/USDC" in mids) && !("@107" in mids) && !Object.keys(mids).some((k) => k.startsWith("#")), "no spot pair");
  // every perp the heatmap showed on Dec 4 that still trades has a mid
  const listed = COINS.filter((c) => c.coin in mids).length;
  assert.ok(listed >= 170, `${listed} of ${COINS.length}`);
  // a value that is not a positive decimal is left out, never guessed; no perp at all, or no object, throws
  assert.deepEqual(parseAllMids({ BTC: "47901.5", ETH: "-1", SOL: "1e3", DOGE: "x", "@1": "2" }), { BTC: 47901.5 });
  assert.throws(() => parseAllMids({ "@1": "2" }), /no perp mid/);
  assert.throws(() => parseAllMids([1, 2]), /not an object/);
});

// ---------- the wire format

test("wire: rao per alpha on the wire, the server's exact TAO price back in the browser; each part checked on its own", () => {
  const snap = snapshotDec2();
  const prices = snap.data.subnets.filter((r) => r.priceTao !== null).map((r) => [r.netuid, r.priceTao]).sort((a, b) => a[0] - b[0]);
  const wire = liveWire({ t: MIDS_AT, mids: parseAllMids(ALL_MIDS) }, { t: snap.ts, block: snap.data.network.block, prices });
  assert.equal(wire.v, 1);
  assert.ok(wire.bt.p.every(([, rao]) => Number.isSafeInteger(rao)), "whole rao");
  const d = parseLiveWire(JSON.parse(JSON.stringify(wire)));
  for (const [n, p] of prices) assert.equal(d.bt.prices.get(n), p, `SN${n}: the exact float`);
  assert.deepEqual(d.bt.list, prices);
  assert.equal(d.bt.block, snap.data.network.block);
  assert.equal(d.hl.mids.get("TAO"), 155.31);
  // the endpoint's size: about 6 KB of JSON with 235 mids and 128 prices
  const bytes = JSON.stringify(wire).length;
  assert.ok(bytes > 4_000 && bytes < 9_000, `${bytes} bytes`);
  // a bad part is dropped, the other kept
  const bad = (patch) => parseLiveWire({ ...JSON.parse(JSON.stringify(wire)), ...patch });
  assert.equal(bad({ bt: { ...wire.bt, p: [...wire.bt.p, [3, -5]] } }).bt, null, "one bad price drops the chain part");
  assert.equal(bad({ bt: { ...wire.bt, p: [...wire.bt.p, wire.bt.p[0]] } }).bt, null, "a repeated netuid drops it");
  assert.equal(bad({ bt: { ...wire.bt, p: [[1, 0.5]] } }).bt, null, "rao must be whole");
  assert.equal(bad({ bt: { ...wire.bt, block: 0 } }).bt, null);
  assert.ok(bad({ bt: null }).hl, "the mids stay");
  assert.equal(bad({ hl: { t: 12, mids: { BTC: 1 } } }).hl, null, "a time that is not one");
  assert.deepEqual([...bad({ hl: { t: MIDS_AT, mids: { BTC: 1, ETH: -1, SOL: "2", "x:Y": 3 } } }).hl.mids], [["BTC", 1]]);
  assert.equal(parseLiveWire({ v: 2, hl: wire.hl, bt: wire.bt }), null, "another version");
  assert.equal(parseLiveWire({ v: 1, hl: null, bt: null }), null);
  assert.equal(parseLiveWire("oops"), null);
  // TAO's hourly candles ride with the mids: whole or not at all, and a bad list costs the mids nothing
  const H = 3_600_000;
  const t = Math.floor(MIDS_AT / H) * H;
  const tao = [[t - H, 150, 156, 149, 155], [t, 155, 157, 152, 155.31]];
  const withTao = (rows) => bad({ hl: { ...wire.hl, tao: rows } }).hl;
  assert.deepEqual(withTao(tao).tao, tao);
  assert.deepEqual(liveWire({ t: MIDS_AT, mids: { TAO: 1 }, tao }, null).hl.tao, tao);
  for (const rows of [[], "x", [[t, 155, 150, 152, 155]], [tao[1], tao[0]], [[t, 1, 2, 1]], [[t, 1, 2, 0, 1]]]) {
    assert.equal(withTao(rows).tao, undefined);
    assert.equal(withTao(rows).mids.get("TAO"), 155.31);
  }
});

test("merge: the newer mids and the newer block win, part by part; nothing newer gives the same object back", () => {
  const a = decoded({ t: 1_000_000_000_000 * 1.7, mids: { BTC: 1 } }, { t: 1.7e12, block: 100, prices: [[1, 0.1]] });
  const older = decoded({ t: 1.7e12 - 5_000, mids: { BTC: 2 } }, { t: 1.7e12 - 12_000, block: 99, prices: [[1, 0.2]] });
  assert.equal(mergeLive(a, older), a, "an older CDN copy changes nothing");
  assert.equal(mergeLive(a, decoded({ t: 1.7e12, mids: { BTC: 3 } }, { t: 1.7e12, block: 100, prices: [[1, 0.3]] })), a, "the same reads again");
  const newMids = decoded({ t: 1.7e12 + 5_000, mids: { BTC: 4 } }, null);
  const m = mergeLive(a, newMids);
  assert.notEqual(m, a);
  assert.equal(m.hl, newMids.hl);
  assert.equal(m.bt, a.bt, "the chain part is kept as it was (same object: its panels do not redraw)");
  const newBlock = decoded(null, { t: 1.7e12 + 12_000, block: 101, prices: [[1, 0.5]] });
  const m2 = mergeLive(m, newBlock);
  assert.equal(m2.hl, m.hl);
  assert.equal(m2.bt.block, 101);
  assert.equal(mergeLive(null, newBlock).bt.block, 101);
  assert.deepEqual(liveAsOf(m2), { marks: 1.7e12 + 5_000, bittensor: 1.7e12 + 12_000, bthist: 1.7e12 + 12_000 });
  assert.deepEqual(liveAsOf({ hl: null, bt: null }), {});
});

test("the chain's own list of prices, as a browser reads it: the same numbers as the server's, or nothing at all", () => {
  // SwapRuntimeApi_current_alpha_price_all: a compact length, then netuid (u16) and rao per alpha (u64), little endian
  const le = (v, n) => Array.from({ length: n }, (_, i) => Number((BigInt(v) >> BigInt(8 * i)) & 255n).toString(16).padStart(2, "0")).join("");
  const wire = (list, len = list.length < 64 ? le(list.length << 2, 1) : le((list.length << 2) | 1, 2)) => `0x${len}${list.map(([n, p]) => le(n, 2) + le(p, 8)).join("")}`;
  const some = [[0, 1_000_000_000], [64, 95_123_456], [1, 11_804_210], [300, 7]];
  const at = 1_798_000_000_000;
  const bt = chainPart(wire(some), 9_800_000, at);
  assert.deepEqual([bt.t, bt.block], [at, 9_800_000]);
  assert.deepEqual(bt.list, [[1, 0.01180421], [64, 0.095123456], [300, 7e-9]], "root left out, in order");
  assert.equal(bt.prices.get(64), 0.095123456);
  assert.equal(chainPart(wire(Array.from({ length: 146 }, (_, i) => [i, 1_000 + i])), 1, at).list.length, 145, "a length of two bytes");
  // the shape the server's reader gives, so either can stand in the store
  const mine = mergeLive(null, { hl: null, bt });
  assert.equal(mergeLive(mine, { hl: null, bt: { ...bt } }), mine, "the same block again changes nothing");
  assert.equal(mergeLive(mine, { hl: null, bt: chainPart(wire(some), 9_799_990, at - 120_000) }), mine, "the endpoint's older block does not take its place");
  // anything else is not read at all
  for (const bad of [null, 5, "", "0x", "0x00", "0x0", wire(some).slice(0, -2), `${wire(some)}00`, wire([...some, some[1]]), wire([[1, 2n ** 60n]]), wire(some, "03")]) assert.equal(chainPart(bad, 9_800_000, at), null, String(bad).slice(0, 20));
  assert.equal(chainPart(wire([[0, 5]]), 9_800_000, at), null, "root alone");
  assert.equal(chainPart(wire(some), 0, at), null);
  assert.equal(chainPart(wire(some), 9_800_000, NaN), null);
});

test("cadence: 8 s after something newer, 1.2 and 2.4 s after the same again, 8 s to answer, then 10, 20, 40 and 60 s after failures in a row", () => {
  assert.equal(LIVE_PATH, "/swarm/api/hub/live");
  assert.equal(LIVE_POLL_MS, 8_000);
  assert.equal(LIVE_TIMEOUT_MS, 8_000);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 50].map((n) => nextPollIn(n)), [8_000, 10_000, 20_000, 40_000, 60_000, 60_000, 60_000]);
  // the CDN hands out its old copy once while the new one is made; a source that stands still is not asked faster for it
  assert.deepEqual([0, 1, 2, 3, 40].map((n) => nextPollIn(0, n)), [8_000, 1_200, 2_400, 8_000, 8_000]);
  assert.equal(nextPollIn(2, 1), 20_000, "failures first");
  assert.deepEqual([...LIVE_AGAIN_MS], [1_200, 2_400]);
  assert.deepEqual([...LIVE_BACKOFF_MS], [10_000, 20_000, 40_000, 60_000]);
});

// ---------- Hyperliquid: the crypto heatmap, TAO, BTC

test("crypto heatmap: the server's own prices give the server's tiles (same array); a live mid moves price, 24H and colour only", () => {
  // mids equal to the marks: nothing changes, not even the array
  assert.equal(liveMarketCoins(COINS, MARKS_AT, midsOf(COINS, MARKS_AT + 5_000)), COINS);
  // the real mids of Dec 7 over the Dec 4 marks: every change is change24h(mid, prev), every colour its heatStep
  const hl = decoded({ t: MIDS_AT, mids: parseAllMids(ALL_MIDS) }, null).hl;
  const live = liveMarketCoins(COINS, MARKS_AT, hl);
  assert.equal(live.length, COINS.length);
  let moved = 0;
  live.forEach((c, i) => {
    const s = COINS[i];
    assert.equal(c.coin, s.coin, "the order is the server's (volume)");
    assert.equal(c.vol, s.vol, "the area is the server's");
    assert.equal(c.oi, s.oi);
    assert.equal(c.prev, s.prev);
    const mid = hl.mids.get(c.coin);
    if (mid === undefined) {
      assert.equal(c, s, `${c.coin}: no mid, the server's tile`);
      return;
    }
    moved++;
    assert.equal(c.price, mid);
    assert.equal(c.ch24h, change24h(mid, s.prev));
    assert.equal(c.ch24h, mid / s.prev - 1);
  });
  assert.ok(moved >= 170);
  // BTC: a changed mid, its tile's colour from the same steps as the server's
  const btc = COINS.find((c) => c.coin === "BTC");
  const up = liveMarketCoins(COINS, MARKS_AT, midsOf([{ coin: "BTC", price: btc.prev * 1.05 }], MARKS_AT + 1)).find((c) => c.coin === "BTC");
  assert.equal(heatStep(up.ch24h, MARKET_STEPS), 5, "+5.0%: the middle teal");
  const down = liveMarketCoins(COINS, MARKS_AT, midsOf([{ coin: "BTC", price: btc.prev * 0.9 }], MARKS_AT + 1)).find((c) => c.coin === "BTC");
  assert.equal(heatStep(down.ch24h, MARKET_STEPS), 0, "-10.0%: the largest coral");
  // with the server's own price the step is the server's for every perp
  for (const c of liveMarketCoins(COINS, MARKS_AT, midsOf(COINS, MARKS_AT + 1))) assert.equal(heatStep(c.ch24h, MARKET_STEPS), heatStep(COINS.find((x) => x.coin === c.coin).ch24h, MARKET_STEPS));
  // mids read before the marks (an old CDN copy after a quiet spell) never move a tile back
  assert.equal(liveMarketCoins(COINS, MARKS_AT, decoded({ t: MARKS_AT - 1, mids: { BTC: 1 } }, null).hl), COINS);
  assert.equal(liveMarketCoins(COINS, MARKS_AT, null), COINS);
});

test("TAO: Now and its 24H chip at the live mid, against the same mark 24 hours ago; the open candle follows", () => {
  const tao = MARKS.coins.find((c) => c.coin === "TAO");
  const mark = { px: tao.markPx, change24h: change24h(tao.markPx, tao.prevDayPx), prev: tao.prevDayPx, asOf: MARKS_AT };
  const same = decoded({ t: MARKS_AT + 5_000, mids: { TAO: tao.markPx } }, null).hl;
  assert.equal(liveTaoMark(mark, same), mark, "the server's own price: the server's tile");
  const hl = decoded({ t: MARKS_AT + 5_000, mids: { TAO: 155.31 } }, null).hl;
  const live = liveTaoMark(mark, hl);
  assert.deepEqual(live, { px: 155.31, change24h: 155.31 / tao.prevDayPx - 1, prev: tao.prevDayPx, asOf: MARKS_AT + 5_000 });
  assert.equal(liveTaoMark(mark, decoded({ t: MARKS_AT - 1, mids: { TAO: 1 } }, null).hl), mark, "older: kept");
  assert.equal(liveTaoMark(null, hl).change24h, null, "no mark 24 hours ago: no chip, never a guess");
  // USD figures: the mid at 6 significant digits once newer than the server's price, else the server's
  assert.equal(liveTaoUsd(184.31, MARKS_AT, hl), 155.31);
  assert.equal(liveTaoUsd(184.31, MARKS_AT + 10_000, hl), 184.31);
  assert.equal(liveTaoUsd(184.31, 0, decoded({ t: MARKS_AT, mids: { TAO: 155.314159 } }, null).hl), 155.314, "the oracle's price (at 0) gives way");
  assert.equal(liveTaoUsd(null, 0, null), null);
  // today's open candle: close at the mid, high and low widened to it; yesterday's never moves
  const t0 = Date.UTC(2026, 11, 1);
  const days = [
    [0, 150, 160, 149, 158, 1000],
    [6, 158, 159, 154, 156, 200],
  ];
  const today = t0 + 6 * DAY_MS;
  const mid = (px, at = today + 3_600_000) => decoded({ t: at, mids: { TAO: px } }, null).hl;
  assert.deepEqual(liveTaoDays(days, t0, true, today + 60_000, mid(161)).at(-1), [6, 158, 161, 154, 161, 200]);
  assert.deepEqual(liveTaoDays(days, t0, true, today + 60_000, mid(153)).at(-1), [6, 158, 159, 153, 153, 200]);
  assert.equal(liveTaoDays(days, t0, false, today + 60_000, mid(161)), days, "a closed candle never moves");
  assert.equal(liveTaoDays(days, t0, true, today + 60_000, mid(161, today + DAY_MS + 1)), days, "a mid of the next day does not belong to it");
  assert.equal(liveTaoDays(days, t0, true, today + 7_200_000, mid(161)), days, "read before the candles");
  assert.equal(liveTaoDays(days, t0, true, today + 60_000, mid(156)), days, "the same close");
});

test("livePrice: a perp's live mid with its read time once newer (TAO DCA's price now); the server's price until then", () => {
  const server = { px: 47911.5, at: MIDS_AT - 60_000 };
  const hl = decoded({ t: MIDS_AT, mids: { BTC: 47901.5 } }, null).hl;
  assert.deepEqual(livePrice("BTC", server, hl), { px: 47901.5, at: MIDS_AT });
  assert.equal(livePrice("BTC", { px: 47911.5, at: MIDS_AT }, hl).px, 47911.5, "read at the same time: the server's");
  assert.equal(livePrice("BTC", server, null), server, "no live answer yet");
  assert.equal(livePrice("BTC", server, decoded({ t: MIDS_AT, mids: { ETH: 1 } }, null).hl), server, "no BTC mid in it");
  assert.deepEqual(livePrice("BTC", null, hl), { px: 47901.5, at: MIDS_AT }, "no server price: the mid");
  assert.equal(livePrice("BTC", null, null), null);
  // the same price read later still moves the time
  const later = decoded({ t: MIDS_AT + 5_000, mids: { BTC: 47911.5 } }, null).hl;
  assert.deepEqual(livePrice("BTC", server, later), { px: 47911.5, at: MIDS_AT + 5_000 });
});

test("TAO price's BTC view (Dec 16, 2026): the server's pair is TAO's and BTC's mids from the marks, with their marks a day before", () => {
  const tao = MARKS.coins.find((c) => c.coin === "TAO");
  const btc = MARKS.coins.find((c) => c.coin === "BTC");
  // the same pair the TAO vs BTC panel was served (its TaoBtcPanel.tsx until Dec 16, 2026), by hand
  const want = { tao: shownPx(tao), btc: shownPx(btc), at: MARKS_AT, taoPrev: tao.prevDayPx, btcPrev: btc.prevDayPx };
  assert.deepEqual(pairNow(MARKS.coins, MARKS_AT), want);
  // TAO is TAO and BTC is BTC (far apart, so a swap cannot pass), and the 24H chip has both marks a day before
  assert.ok(want.tao > 50 && want.tao < 1000 && want.btc > 10_000, JSON.stringify(want));
  assert.ok(pairRatio(pairNow(MARKS.coins, MARKS_AT)).ch24 !== null);
  // a mark a day before that cannot be read leaves the 24H chip out, not the pair
  const noPrev = MARKS.coins.map((c) => (c.coin === "BTC" ? { ...c, prevDayPx: 0 } : c));
  assert.deepEqual(pairNow(noPrev, MARKS_AT), { ...want, btcPrev: null });
  assert.equal(pairRatio(pairNow(noPrev, MARKS_AT)).ch24, null);
  // the mid when the read has one, the mark when not (an entry cached before Dec 7, 2026)
  const noMid = MARKS.coins.map((c) => (c.coin === "TAO" ? { ...c, midPx: undefined } : c));
  assert.equal(pairNow(noMid, MARKS_AT).tao, tao.markPx);
  // without either coin there is no pair
  assert.equal(pairNow(MARKS.coins.filter((c) => c.coin !== "BTC"), MARKS_AT), null);
  assert.equal(pairNow(MARKS.coins.filter((c) => c.coin !== "TAO"), MARKS_AT), null);
  assert.equal(pairNow([], MARKS_AT), null);
});

test("TAO/BTC (Dec 14, 2026): TAO mid over BTC mid once newer than the marks, its 24H change from the marks a day before", () => {
  const tao = MARKS.coins.find((c) => c.coin === "TAO");
  const btc = MARKS.coins.find((c) => c.coin === "BTC");
  const server = { tao: tao.markPx, btc: btc.markPx, at: MARKS_AT, taoPrev: tao.prevDayPx, btcPrev: btc.prevDayPx };
  // the served tile, by hand: the ratio, and (TAO / TAO a day before) / (BTC / BTC a day before) - 1
  assert.deepEqual(pairRatio(server), { r: tao.markPx / btc.markPx, ch24: tao.markPx / tao.prevDayPx / (btc.markPx / btc.prevDayPx) - 1 });
  // the server's own prices, read later: the server's pair, the same object
  assert.equal(liveTaoBtc(server, decoded({ t: MARKS_AT + 5_000, mids: { TAO: tao.markPx, BTC: btc.markPx } }, null).hl), server);
  // the Dec 7 mids: TAO 155.31, BTC 47,901.5, against the same prices a day before
  const hl = decoded({ t: MIDS_AT, mids: parseAllMids(ALL_MIDS) }, null).hl;
  const live = liveTaoBtc(server, hl);
  assert.deepEqual(live, { tao: 155.31, btc: 47901.5, at: MIDS_AT, taoPrev: tao.prevDayPx, btcPrev: btc.prevDayPx });
  const { r, ch24 } = pairRatio(live);
  assert.equal(r, 155.31 / 47901.5);
  assert.equal(r.toPrecision(4), "0.003242");
  assert.ok(Math.abs(ch24 - (155.31 / tao.prevDayPx / (47901.5 / btc.prevDayPx) - 1)) < 1e-15);
  // older than the marks, or missing either coin: the server's
  assert.equal(liveTaoBtc(server, decoded({ t: MARKS_AT - 1, mids: { TAO: 1, BTC: 2 } }, null).hl), server, "older: kept");
  // read at the marks' own time (B2 review): the server's, the same object, so nothing re-renders for it
  assert.equal(liveTaoBtc(server, decoded({ t: MARKS_AT, mids: { TAO: 1, BTC: 2 } }, null).hl), server, "same time: kept");
  assert.notEqual(liveTaoBtc(server, decoded({ t: MARKS_AT + 1, mids: { TAO: 1, BTC: 2 } }, null).hl), server, "a millisecond later: the mids");
  assert.equal(liveTaoBtc(server, decoded({ t: MIDS_AT, mids: { TAO: 155.31 } }, null).hl), server, "no BTC mid");
  assert.equal(liveTaoBtc(server, null), server, "no live answer yet");
  // no marks on the server: the mids, with no chip (no price a day before), never a guess
  const bare = liveTaoBtc(null, hl);
  assert.deepEqual(bare, { tao: 155.31, btc: 47901.5, at: MIDS_AT, taoPrev: null, btcPrev: null });
  assert.equal(pairRatio(bare).ch24, null);
  assert.equal(liveTaoBtc(null, null), null);
});

// ---------- the chain: screener, heatmap, sum, emission

const DEC3 = JSON.parse(readFileSync(fx("bt-recent-2026-12-03.json"), "utf8"));

test("screener 1H 4H 1D: the row's own price against the anchor's; the same price live gives the server's changes exactly", () => {
  const reg = new Map(DEC3.snapshot.subnets.map((s) => [s.netuid, s.registeredAt]));
  const rows = DEC3.snapshot.subnets.map((s) => ({ ...s, poolTao: 1, emissionOn: true, started: true }));
  const priceTs = DEC3.snapshot.ts;
  const items = screenerItems({ rows, registeredAt: reg, recent: DEC3.recent, ids: null, month: null, priceTs });
  const anchorTs = anchorTimes(DEC3.recent);
  assert.deepEqual(anchorTs, { h1: DEC3.recent.anchors[0].ts, h4: DEC3.recent.anchors[1].ts, d1: DEC3.recent.anchors[2].ts });
  // the server: each change from the row's own price (the snapshot's, the Price column), never the archive head's (a
  // different block); the anchors travel as whole rao, the same readings the server measured from
  let differs = 0;
  for (const it of items) {
    const ch = recentChanges(DEC3.recent, it.netuid, reg.get(it.netuid), { price: it.priceTao, ts: priceTs });
    const head = recentChanges(DEC3.recent, it.netuid, reg.get(it.netuid));
    for (const [i, k] of ["h1", "h4", "d1"].entries()) {
      assert.ok(Object.is(it[k], ch[k]), `SN${it.netuid} ${k}`);
      if (typeof ch[k] !== "number") assert.equal(it.a?.[i] ?? null, null, `SN${it.netuid} ${k}`);
      else {
        assert.equal(it.a[i] / 1e9, priceOf(DEC3.recent.anchors[i].prices, it.netuid));
        assert.equal(ch[k], priceChange(it.priceTao, it.a[i] / 1e9));
        if (typeof head[k] === "number" && head[k] !== ch[k]) differs++;
      }
    }
  }
  assert.ok(differs > 0, "the snapshot's prices are not the archive head's: the basis matters");
  // live prices = the rows' own (the snapshot's): every row is the server's own object, the array too
  const own = DEC3.snapshot.subnets.filter((r) => r.priceTao !== null).map((r) => [r.netuid, r.priceTao]);
  const btOwn = decoded(null, { t: priceTs + 12_000, block: DEC3.snapshot.block + 1, prices: own }).bt;
  assert.equal(liveScreenerItems(items, DEC3.snapshot.block, btOwn, anchorTs), items);
  // live prices = the archive head's: the browser's formula gives exactly what the server's own reader gives for that
  // price (recentChanges at the head), cell and tile colour
  const bt = decoded(null, { t: priceTs + 12_000, block: DEC3.snapshot.block + 1, prices: DEC3.recent.prices }).bt;
  const live = liveScreenerItems(items, DEC3.snapshot.block, bt, anchorTs);
  let checked = 0;
  for (const it of live) {
    const s = items.find((x) => x.netuid === it.netuid);
    const head = recentChanges(DEC3.recent, it.netuid, reg.get(it.netuid));
    for (const k of ["h1", "h4", "d1"]) {
      if (typeof s[k] !== "number") {
        assert.equal(it[k], s[k], `SN${it.netuid} ${k}: n/a and new stay`);
        continue;
      }
      assert.ok(Object.is(it[k], head[k]), `SN${it.netuid} ${k}: ${it[k]} vs ${head[k]}`);
      checked++;
    }
    assert.equal(heatStep(typeof it.d1 === "number" ? it.d1 : null, SUBNET_STEPS["1d"]), heatStep(typeof head.d1 === "number" ? head.d1 : null, SUBNET_STEPS["1d"]));
    assert.equal(it.rank, s.rank, "Cap # is the server's");
  }
  assert.ok(checked >= 15, `${checked} changes compared`);
  // an older block never moves a row back; the same block neither
  assert.equal(liveScreenerItems(items, DEC3.snapshot.block, decoded(null, { t: 1.79e12, block: DEC3.snapshot.block, prices: DEC3.recent.prices }).bt, anchorTs), items);
});

test("screener spans: a change whose anchor is too old for its label reads n/a, server and live alike", () => {
  // the window: an anchor between half and one and a half spans before the price (the archive read's own check)
  const T = DEC3.recent.headTs;
  assert.equal(spanFits(3_600_000, T, T + 3_600_000), true);
  assert.equal(spanFits(3_600_000, T, T + 1_800_000), false);
  assert.equal(spanFits(3_600_000, T, T + 1_800_001), true);
  assert.equal(spanFits(3_600_000, T, T + 5_400_000), false);
  assert.equal(spanFits(3_600_000, T, T + 5_399_999), true);
  assert.equal(spanFits(3_600_000, null, 5e12), true, "an unknown time is not checked");
  assert.equal(spanFits(3_600_000, 1.79e12, Number.NaN), true);
  const reg = new Map(DEC3.snapshot.subnets.map((s) => [s.netuid, s.registeredAt]));
  const rows = DEC3.snapshot.subnets.map((s) => ({ ...s, poolTao: 1, emissionOn: true, started: true }));
  const anchorTs = anchorTimes(DEC3.recent);
  const h1At = anchorTs.h1;
  // the server: a snapshot 2 hours after the 1H anchor (the archive read has failed since) gives 1H n/a; 4H and 1D fit
  const late = screenerItems({ rows, registeredAt: reg, recent: DEC3.recent, ids: null, month: null, priceTs: h1At + 2 * 3_600_000 });
  assert.ok(late.every((it) => it.h1 === null || it.h1 === "new"), "1H n/a on every row");
  assert.ok(late.some((it) => typeof it.d1 === "number"), "1D still measured");
  assert.ok(late.every((it) => it.a === undefined || it.a[0] === null), "no 1H anchor travels");
  // live: the page keeps its anchors while the chain moves on; at 2 hours past the 1H anchor, 1H reads n/a on every
  // row that takes a live price, even one whose price did not change
  const items = screenerItems({ rows, registeredAt: reg, recent: DEC3.recent, ids: null, month: null, priceTs: DEC3.snapshot.ts });
  const withH1 = items.filter((it) => typeof it.h1 === "number");
  assert.ok(withH1.length >= 5);
  const own = DEC3.snapshot.subnets.filter((r) => r.priceTao !== null).map((r) => [r.netuid, r.priceTao]);
  const later = decoded(null, { t: h1At + 2 * 3_600_000, block: DEC3.snapshot.block + 600, prices: own }).bt;
  const live = liveScreenerItems(items, DEC3.snapshot.block, later, anchorTs);
  for (const it of live) {
    const s = items.find((x) => x.netuid === it.netuid);
    assert.ok(typeof it.h1 !== "number", `SN${it.netuid} 1H`);
    if (s.h1 === "new") assert.equal(it.h1, "new");
    assert.ok(Object.is(it.h4, s.h4) && Object.is(it.d1, s.d1), `SN${it.netuid} 4H and 1D stay`);
  }
  // without the anchors' times (an old page's props), nothing lapses
  assert.equal(liveScreenerItems(items, DEC3.snapshot.block, later), items);
  // a zero price or a subnet the live read does not list: the row as the server sent it
  const zero = decoded(null, { t: DEC3.snapshot.ts + 12_000, block: DEC3.snapshot.block + 1, prices: [[51, 0]] }).bt;
  assert.equal(liveScreenerItems(items, DEC3.snapshot.block, zero, anchorTs), items);
  assert.deepEqual(RECENT_SPANS.map((x) => x.key), ["h1", "h4", "d1"]);
});

test("screener 1W 1M, Price and MCap: the history's own anchors; the server's price leaves the row untouched", () => {
  const snap = snapshotDec2();
  const hist = historyDec2();
  const byNetuid = changesByNetuid(hist, snap);
  const rows = snap.data.subnets.map((r) => screenerRow(r, byNetuid.get(r.netuid)));
  const items = screenerItems({ rows, registeredAt: null, recent: null, ids: null, month: null });
  const withM1 = items.filter((it) => typeof it.m1 === "number");
  assert.ok(withM1.length >= 100, `${withM1.length} rows with 1M`);
  // the snapshot's own prices: every row is the server's own object, the array too
  const prices = snap.data.subnets.filter((r) => r.priceTao !== null).map((r) => [r.netuid, r.priceTao]);
  const same = decoded(null, { t: snap.ts + 12_000, block: snap.data.network.block + 1, prices }).bt;
  assert.equal(liveScreenerItems(items, snap.data.network.block, same), items);
  // the formula path with the server's price (its own price cleared so the row is derived again): 1W and 1M exact
  const cleared = items.map((it) => ({ ...it, priceTao: -1 }));
  const again = liveScreenerItems(cleared, snap.data.network.block, same);
  for (const it of again) {
    const s = items.find((x) => x.netuid === it.netuid);
    if (!same.prices.has(it.netuid)) continue;
    assert.ok(Object.is(it.w1, s.w1), `SN${it.netuid} 1W`);
    assert.ok(Object.is(it.m1, s.m1), `SN${it.netuid} 1M`);
    assert.equal(it.priceTao, s.priceTao);
  }
  // a live price 2% up: the price, every change from its own anchor, MCap at the same supply, Vol/Cap at that cap
  const up = prices.map(([n, p]) => [n, Math.round(p * 1.02 * 1e9) / 1e9]);
  const bt = decoded(null, { t: snap.ts + 12_000, block: snap.data.network.block + 1, prices: up }).bt;
  const live = liveScreenerItems(items, snap.data.network.block, bt);
  const s51 = items.find((x) => x.netuid === 51);
  const l51 = live.find((x) => x.netuid === 51);
  const p51 = bt.prices.get(51);
  assert.equal(l51.priceTao, p51);
  assert.equal(l51.w1, priceChange(p51, s51.a[3] / 1e9));
  assert.equal(l51.m1, priceChange(p51, s51.a[4] / 1e9));
  assert.ok(Math.abs(l51.marketCapTao / s51.marketCapTao - p51 / s51.priceTao) < 1e-12, "the same alpha supply");
  assert.equal(l51.rank, s51.rank);
  // in the screener Cap # goes with the live market caps
  const ranked = liveRanks(live);
  assert.deepEqual(ranked.map((x) => x.rank), live.map((x) => ranks(live).get(x.netuid) ?? null));
  assert.equal(liveRanks(ranked), ranked);
  const [big, next] = sortItems(ranked, "marketCapTao", "desc");
  const swapped = liveRanks(ranked.map((x) => (x === next ? { ...x, marketCapTao: big.marketCapTao * 2 } : x)));
  assert.equal(swapped.find((x) => x.netuid === next.netuid).rank, 1);
  assert.deepEqual(sortItems(swapped, "rank", "asc").map((x) => x.netuid), sortItems(swapped, "marketCapTao", "desc").map((x) => x.netuid));
  assert.equal(l51.emissionShare, s51.emissionShare);
  assert.deepEqual(LIVE_CHANGE_KEYS, ["h1", "h4", "d1", "w1", "m1"]);
  // "new" and n/a stay as they are: no anchor, nothing to measure from
  for (const it of live) {
    const s = items.find((x) => x.netuid === it.netuid);
    for (const k of LIVE_CHANGE_KEYS) if (typeof s[k] !== "number") assert.equal(it[k], s[k]);
  }
  // the rows stand in the order of the numbers they show (Jesus, Dec 29, 2026: "the 1h losses and gains are all over
  // the place"), and only the one whose details are open stays where it is
  const order = sortItems(live, "h1", "asc");
  const at = order.findIndex((x) => x.netuid === 51);
  const held = withHeld(order, 51, at === 0 ? 2 : 0);
  assert.equal(held[at === 0 ? 2 : 0].netuid, 51);
  assert.deepEqual(held.filter((x) => x.netuid !== 51), order.filter((x) => x.netuid !== 51), "the others keep theirs");
  assert.equal(withHeld(order, 51, at), order);
  assert.equal(withHeld(order, 9_999, 0), order);
});

test("subnet heatmap: tiles keep the server's areas and order, colours and tooltips follow the live rows", () => {
  const snap = snapshotDec2();
  const byNetuid = changesByNetuid(historyDec2(), snap);
  const items = screenerItems({ rows: snap.data.subnets.map((r) => screenerRow(r, byNetuid.get(r.netuid))), registeredAt: null, recent: null, ids: null, month: null });
  // odd netuids 30% up, even ones 30% down: enough to move most tiles a colour step
  const prices = snap.data.subnets.filter((r) => r.priceTao !== null).map((r) => [r.netuid, r.priceTao * (r.netuid % 2 ? 1.3 : 0.7)]);
  const bt = decoded(null, { t: snap.ts + 12_000, block: snap.data.network.block + 1, prices }).bt;
  const live = liveScreenerItems(items, snap.data.network.block, bt);
  const area = new Map(items.map((it) => [it.netuid, it.marketCapTao]));
  const server = subnetTiles(items, "1w");
  const moved = subnetTiles(live, "1w", [], area);
  assert.deepEqual(moved.map((t) => t.key), server.map((t) => t.key), "the same order");
  assert.deepEqual(moved.map((t) => t.size), server.map((t) => t.size), "the same areas");
  assert.ok(moved.some((t, i) => t.change !== server[i].change), "the colours moved");
  for (const t of moved) {
    const it = live.find((x) => `sn${x.netuid}` === t.key);
    assert.equal(t.change, typeof it.w1 === "number" ? it.w1 : null);
  }
  assert.deepEqual(subnetTable(live, "1w", [], area).map((r) => r[0]), subnetTable(items, "1w").map((r) => r[0]));
  // without an area map, each item's own cap (the server's render)
  assert.deepEqual(subnetTiles(items, "1w", [], area), server);
});

test("Sum of subnet prices: the live block's prices summed as the server sums them, 1D and 30D from the same readings", () => {
  const DEC4 = gz("bt-sum-2026-12-04.json.gz");
  const s = DEC4.snapshot;
  const snap = { data: { network: { block: s.block }, subnets: s.prices.map(([netuid, priceTao]) => ({ netuid, priceTao })) }, ts: s.ts };
  const served = sumSeries(DEC4.history, snap);
  assert.ok(served.now.live);
  // the snapshot's own prices at a newer block: the same sum and changes, the point replaced (not added)
  const bt = decoded(null, { t: s.ts + 12_000, block: s.block + 1, prices: s.prices });
  const live = liveSumSeries(served, bt.bt);
  assert.equal(live.points.length, served.points.length);
  assert.equal(live.now.sum, served.now.sum);
  assert.equal(live.now.n, served.now.n);
  assert.ok(Object.is(live.ch1, served.ch1) && Object.is(live.ch30, served.ch30));
  assert.equal(live.now.block, s.block + 1);
  assert.equal(live.points.at(-1), live.now);
  // a 1% higher block: every number moves together
  const up = s.prices.map(([n, p]) => [n, Math.round(p * 1.01 * 1e9) / 1e9]);
  const moved = liveSumSeries(served, decoded(null, { t: s.ts + 24_000, block: s.block + 2, prices: up }).bt);
  assert.equal(moved.now.sum, sumOfPrices(up).sum);
  assert.equal(moved.ch30, moved.now.sum / served.from30.sum - 1);
  assert.equal(moved.ch1, moved.now.sum / served.from1.sum - 1);
  // an older or the same block changes nothing; a series without a live point gets one after the head
  assert.equal(liveSumSeries(served, decoded(null, { t: s.ts, block: s.block, prices: up }).bt), served);
  const headOnly = sumSeries(DEC4.history, null);
  const appended = liveSumSeries(headOnly, bt.bt);
  assert.equal(appended.points.length, headOnly.points.length + 1);
  assert.equal(appended.points.at(-2), headOnly.points.at(-1));
});

test("Emission share: the USD column multiplies the same TAO a day by the same rounded price, live or served", () => {
  const { data } = snapshotDec2();
  const input = compactEmission(emissionInput(data, 184.31));
  const { rows, tao } = emissionTableParts(data);
  const table = emissionTable(data, input.taoUsd);
  rows.forEach((r, i) => assert.deepEqual([...r, emissionUsdCell(tao[i], input.taoUsd)], table[i]));
  assert.deepEqual(table[0], ["SN51", "lium.io", "14.24%", "512.5", "94,455"]);
  // the live price, read after the server's, at the server's rounding; the server's own price gives the same input
  const hl = decoded({ t: 2e12, mids: { TAO: 184.31 } }, null).hl;
  assert.equal(liveEmission(input, liveTaoUsd(input.taoUsd, 1.9e12, hl)), input);
  const at155 = liveEmission(input, liveTaoUsd(input.taoUsd, 1.9e12, decoded({ t: 2e12, mids: { TAO: 155.31 } }, null).hl));
  assert.equal(at155.taoUsd, 155.31);
  assert.deepEqual(at155.rows, input.rows, "shares and TAO stay the snapshot's");
});

// ---------- the chain read and the endpoint

const REC = gz("bt-rpc.json.gz");
const answers = new Map(REC.entries.map(([method, params, result]) => [`${method} ${JSON.stringify(params)}`, result]));
// hub-bittensor-v3's snapshot asks nine per-subnet maps where this recording holds three: answered by key, the six it
// never read as absent (tests/hub-bittensor.test.mjs replay)
const STORED = new Map(REC.entries.filter(([m]) => m === "state_queryStorageAt").flatMap(([, , r]) => r[0].changes.map(([k, v]) => [k.toLowerCase(), v])));
function replay(log) {
  return async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => c.method));
    const out = calls.map((c) => {
      const key = `${c.method} ${JSON.stringify(c.params)}`;
      if (answers.has(key)) return { jsonrpc: "2.0", id: c.id, result: answers.get(key) };
      if (c.method === "state_queryStorageAt") return { jsonrpc: "2.0", id: c.id, result: [{ block: c.params[1], changes: c.params[0].map((k) => [k, STORED.get(k.toLowerCase()) ?? null]) }] };
      return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded: ${key.slice(0, 60)}` } };
    });
    return { status: 200, text: JSON.stringify(out) };
  };
}

test("chain read: the finalized head's block, time and every price in 2 POSTs (3 on an instance's first), as the snapshot decodes them", async () => {
  resetBuilders();
  const log = [];
  const rpc = createRpc({ urls: [BT_RPC], post: replay(log), gapMs: 0, deadline: Date.now() + 60_000 });
  const raw = await readLiveHead(rpc, (spec, hash) => builderFor(rpc, spec, hash));
  assert.deepEqual(log, [["chain_getFinalizedHead", "state_getRuntimeVersion"], ["state_call"], ["chain_getHeader", "state_getStorage", "state_call"]]);
  assert.equal(raw.block, 9_635_278);
  assert.ok(okTs(Number(raw.ts)));
  const prices = decodePrices(raw.prices);
  assert.ok(prices && prices.length >= 120);
  // the snapshot read of the same block decodes the very same prices
  const snapLog = [];
  const snap = await readSnapshot(createRpc({ urls: [BT_RPC], post: replay(snapLog), gapMs: 0, deadline: Date.now() + 60_000 }));
  assert.deepEqual(prices, decodePrices(snap.prices));
  const warm = [];
  const rpc2 = createRpc({ urls: [BT_RPC], post: replay(warm), gapMs: 0, deadline: Date.now() + 60_000 });
  await readLiveHead(rpc2, (spec, hash) => builderFor(rpc2, spec, hash));
  assert.equal(warm.length, 2, "the codecs are kept per runtime version");
});

test("endpoint: our own origin only, cached 5 s at the CDN, its reads in the instance's memory, sent away from the main site", () => {
  const route = read("app/(swarm)/swarm/api/hub/live/route.ts");
  assert.match(route, /export const runtime = "nodejs";/);
  assert.match(route, /export const dynamic = "force-dynamic";/);
  assert.match(route, /const LIVE_CACHE = "public, s-maxage=5, stale-while-revalidate=30";/);
  assert.match(route, /"X-Content-Type-Options": "nosniff"/);
  assert.match(route, /import \{ getLive \} from "@\/lib\/hub\/sources-live";/);
  const src = read("lib/hub/sources-live.ts");
  assert.ok(src.startsWith('import "server-only";'));
  // no Data Cache entry (5 s and 12 s entries were about 730,000 cache writes a month): the gate keeps the last read
  assert.ok(!/cached\(|unstable_cache/.test(src));
  assert.deepEqual([MIDS_EVERY_MS, CHAIN_EVERY_MS], [5_000, 12_000]);
  assert.match(src, /const \[hl, bt\] = await reads\.get\(\);/);
  assert.match(src, /liveReads<PriceList>\(\{\s*readMids,\s*readChain,/, "the sources are asked through the gate only");
  assert.match(src, /hlInfo\(\{ type: "allMids" \}/);
  assert.match(src, /urls: \[BT_RPC, BT_RPC_FALLBACK\]/);
  // the browser asks our own path only, never a source's host, and never while the tab is hidden
  const poll = read("app/(swarm)/swarm/hub/_components/livePoll.ts");
  assert.match(poll, /\(performance\.now\(\) < 15_000 \? askFirst : fetch\)\(LIVE_PATH, \{ cache: "reload"/);
  assert.ok(!/https?:\/\//.test(poll), "no host");
  assert.match(poll, /document\.visibilityState === "visible"/);
  assert.match(read("app/(swarm)/swarm/hub/_components/HubClient.tsx"), /useEffect\(\(\) => startLivePoll\(\), \[\]\);/);
  // the main site never serves it: next.config.ts sends /swarm/api/* there back to joinswarm.ai
  const config = read("next.config.ts");
  assert.match(config, /source: "\/swarm\/api\/:path\(\(\?!hub\/\(\?:news\|whales\)\/tick\$\)\.\*\)", has: SITE_HOST/);
  assert.ok(existsSync(new URL("app/(swarm)/swarm/api/hub/live/route.ts", root)));
  assert.ok(LIVE_PATH.startsWith("/swarm/api/"));
});

test("panels: the live ones read the store; Emission share, Deregistration watch and Largest subnets keep their own age", () => {
  const bt = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  for (const id of ["emission", "dereg", "subnets30d"]) {
    const at = bt.indexOf(`id="${id}"`);
    assert.ok(at > 0, id);
    assert.match(bt.slice(at, at + 400), /liveAge=\{false\}/, `${id} opts out of the live age`);
  }
  const shell = read("app/(swarm)/swarm/hub/_components/PanelShell.tsx");
  assert.match(shell, /const live = props\.liveAge === false \? null : liveAt;/);
  const uses = {
    "charts/Heatmap.tsx": /liveMarketCoins\(served, asOf, hl\)[\s\S]*liveScreenerItems\(taken, block, bt, recentAnchors\)/,
    "charts/TaoPrice.tsx": /liveTaoMark\(props\.mark, hl\)/,
    "charts/TaoBtc.tsx": /liveTaoBtc\(props\.now, hl\)/,
    "charts/SumLive.tsx": /liveSumSeries\(s, bt\)/,
    "charts/EmissionLive.tsx": /liveTaoUsd\(input\.taoUsd, at, hl\)/,
    "charts/TaoDca.tsx": /livePrice\("TAO", served, hl\)/,
    "charts/TrendingView.tsx": /const bt = useLiveChain\(\);[\s\S]*liveScreenerItems\(items, block, bt, anchorTs\)[\s\S]*stepTrend\(/,
    "ScreenerTable.tsx": /liveRanks\(liveScreenerItems\(served, block, now, anchorTs\)\)[\s\S]*sortItems\(items, sort\.key, sort\.dir, gone\)/,
    "SubnetDetail.tsx": /const mids = useLiveMids\(\);[\s\S]*liveTaoUsd\(daily \? daily\.usd : null, daily \? daily\.at : 0, mids\)[\s\S]*liveTaoUsd\(taoUsd \? taoUsd\.px : null, taoUsd \? taoUsd\.at : 0, mids\)/,
  };
  for (const [f, re] of Object.entries(uses)) assert.match(read(`app/(swarm)/swarm/hub/_components/${f}`), re, f);
  // the anchors' times reach both live screeners (a span past its window reads n/a)
  assert.match(read("app/(swarm)/swarm/hub/_components/SubnetHeatmap.tsx"), /recentAnchors=\{data\.anchors\}/);
  assert.match(read("app/(swarm)/swarm/hub/_components/screenerData.ts"), /priceTs: snapshot \? snapshot\.ts : null/);
});

test("first paint and live poll on one price: the mid on the server too; the TAO chip's unit never wraps alone", () => {
  // the page's TAO price and the heatmap's prices are the mid (shownPx), the price the live poll carries on: the
  // first live answer moves no number that the market did not move
  assert.match(read("app/(swarm)/swarm/hub/HubPage.tsx"), /pageTaoMark\(taoCoin && marks\.ok \? \{ px: shownPx\(taoCoin\), asOf: marks\.asOf \}/);
  assert.match(read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx"), /const px = coin \? shownPx\(coin\) : null;/);
  assert.match(read("lib/hub/market.ts"), /const px = shownPx\(m\);/);
  // "+1.23% 24H": the number keeps the width of "+00.00%" (an invisible copy in the same grid cell) and the unit is
  // its own nowrap span, so a live change never widens the chip, wraps it or moves it under the value (measured: the
  // TAO tile's height at 19 widths from 300 to 1440 px for six live values); at the narrowest widths the unit always
  // sits on its own line
  assert.match(read("app/(swarm)/swarm/hub/_components/charts/TaoPrice.tsx"), /delta: ch24 !== null \? \{ text: signedPct\(ch24, 2\), unit: "24H", room: "\+00\.00%", dir: direction\(ch24, 2\) \}/);
  const statTiles = read("app/(swarm)/swarm/hub/_components/charts/StatTiles.tsx");
  assert.match(statTiles, /<span className="tile-dn">\s*<span>\{it\.delta\.text\}<\/span>\s*<span className="tile-dg" aria-hidden="true">\s*\{it\.delta\.room\}\s*<\/span>/);
  assert.match(statTiles, /\{it\.delta\.unit \? <span className="tile-du"> \{it\.delta\.unit\}<\/span> : null\}/);
  const tiles = read("app/(swarm)/swarm/hub/stat-tiles.css");
  assert.match(tiles, /\.tile-du \{ white-space: nowrap; \}/);
  assert.match(tiles, /\.tile-dn \{ display: inline-grid; justify-items: end; \}\n\.tile-dn > \* \{ grid-area: 1 \/ 1; \}\n\.tile-dg \{ visibility: hidden; user-select: none; \}/);
  assert.match(tiles, /\.tile-d:has\(\.tile-du\) \{ flex-direction: column; align-items: flex-start; \}/);
  // the heatmaps' headers: on desktop the age note sits over the chart's top edge, beside the source line, so its
  // arrival moves nothing below it (Trending's source is in the header itself, PanelShell's src, the note beside it)
  // (TAO vs BTC's own corner rule went with its panel, Dec 16, 2026: it is TAO price's BTC view, whose header holds the
  // USD or BTC switch, the note at the header's right end; tests/hub-bt-order.test.mjs)
  assert.match(read("app/(swarm)/swarm/hub/charts-heatmap.css"), /\.panel\.hm\[data-age="old"\] > \.p-head > \.p-meta \{ position: absolute;/);
  assert.ok(!/\.panel\.tb-p\b/.test(read("app/(swarm)/swarm/hub/charts-bittensor.css")), "no panel has the tb-p class now");
});
