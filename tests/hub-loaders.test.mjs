// The cache-side transforms behind lib/hub/sources.ts (what each unstable_cache entry stores), on the real Dec 2, 2026
// reads in tests/fixtures/hub (BUILD-SPEC section 9). Render-time transforms are tested in their own files.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { ARCHIVE_BATCH_MAX, HEAD_MARGIN, PRICE_CHUNK, builderFromMetadata, clearDaySamples, createRpc, readAlphaHistory, resetBuilders } from "../lib/hub/chain.ts";
import { BLOCKS_30D, BLOCKS_7D, MIN_SAMPLES_ANCHORED, buildHistory, historyBlocks } from "../lib/hub/btHistory.ts";
import { closesOf, parseCandles } from "../lib/hub/candles.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import { LIQ_COINS, ladderFor } from "../lib/hub/liquidation.ts";
import { MIN_MONTH_VOLUME, holdingsFor } from "../lib/hub/topTraders.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const M = 1e6;

const LEADERBOARD = gz("hl-leaderboard-2026-12-02.json.gz");
const STATES = gz("hl-states-2026-12-02.json.gz");
const EXCLUDE = new Set([HLP_VAULT, ...JSON.parse(readFileSync(fx("hl-hlp-exclusions-2026-12-02.json"), "utf8"))]);

function dec2() {
  const { whales, topTraders } = pickWhaleCandidates(LEADERBOARD, EXCLUDE);
  const wa = whales.map((w) => w.address);
  const traders = topTraders.map((t) => t.address);
  const addresses = [...wa, ...traders.filter((a) => !wa.includes(a))];
  const answers = addresses.filter((a) => STATES[a]).map((a) => ({ address: a, state: STATES[a] }));
  return { whales, topTraders, data: parseWhales(answers, { queried: wa.length, whales: wa, traders }) };
}

// ---------- hub-whale-candidates-v2 and hub-whales-v2

test("candidates: 150 whales by account value and the top 15 traders by 30-day PnL, no HLP family, $1M volume rule", () => {
  const { whales, topTraders } = pickWhaleCandidates(LEADERBOARD, EXCLUDE);
  assert.equal(whales.length, 150);
  assert.equal(topTraders.length, 15);
  for (const t of topTraders) {
    assert.ok(!EXCLUDE.has(t.address));
    assert.ok(t.vlm >= MIN_MONTH_VOLUME);
    assert.deepEqual(Object.keys(t).sort(), ["accountValue", "address", "pnl", "roi", "vlm"], "no display names");
  }
  for (let i = 1; i < topTraders.length; i++) assert.ok(topTraders[i - 1].pnl >= topTraders[i].pnl);
  assert.match(topTraders[0].address, /^0x5b5d.*c060$/);
  close(topTraders[0].pnl / M, 101.1, 1e-3);
  assert.match(topTraders[1].address, /^0xb83d.*6e36$/);
  assert.equal((topTraders[2].pnl / M).toFixed(1), "38.0");
  assert.equal((topTraders[9].pnl / M).toFixed(1), "19.2");
});

test("whales: 72 of the 150 hold 947 positions; top traders outside the 150 never enter the aggregates", () => {
  const { whales, topTraders, data } = dec2();
  assert.equal(data.accountsQueried, 150);
  assert.equal(data.accountsAnswered, 150);
  assert.equal(data.accountsWithPositions, 72);
  assert.equal(data.positionsTotal, 947);
  const wa = new Set(whales.map((w) => w.address));
  const outside = topTraders.filter((t) => !wa.has(t.address)).map((t) => t.address);
  assert.equal(outside.length, 2);
  for (const p of data.positions) assert.ok(wa.has(p.address));
  assert.equal(data.byCoin.length, 175);
  assert.equal((data.byCoin.reduce((s, c) => s + c.longUsd, 0) / M).toFixed(0), "451");
  assert.equal((data.byCoin.reduce((s, c) => s + c.shortUsd, 0) / M).toFixed(0), "968");
  const btc = data.byCoin.find((c) => c.coin === "BTC");
  assert.deepEqual([(btc.longUsd / M).toFixed(1), (btc.shortUsd / M).toFixed(1), btc.longN, btc.shortN, btc.accounts], ["91.6", "335.6", 11, 27, 38]);
  assert.ok(JSON.stringify(data).length < 200_000, "the cached entry stays small");
});

test("holdings: the top traders' long and short notional, count and largest position; no answer, no entry", () => {
  const { topTraders, data } = dec2();
  assert.equal(Object.keys(data.holdings).length, 15);
  const third = data.holdings[topTraders[2].address];
  assert.equal(third.longUsd, 0);
  assert.equal((third.shortUsd / M).toFixed(0), "105");
  assert.deepEqual([third.largest.coin, third.largest.side, (third.largest.notionalUsd / M).toFixed(1)], ["HYPE", "short", "29.1"]);
  const first = data.holdings[topTraders[0].address];
  assert.ok(first.longUsd + first.shortUsd < 100_000, "#1 holds no positions");
  const h = holdingsFor([], ["0xa", "0xb"], new Set(["0xa"]));
  assert.deepEqual(h, { "0xa": { longUsd: 0, shortUsd: 0, n: 0, largest: null } });
});

test("ladders: BTC from every position of the 150 (BUILD-SPEC 7.1 expected values)", () => {
  const { data } = dec2();
  assert.deepEqual(Object.keys(data.ladders), LIQ_COINS);
  const L = data.ladders.BTC;
  assert.equal(Math.round(L.mark), 59_709);
  assert.equal(L.step, 2000);
  assert.equal(L.positions, 38);
  assert.deepEqual([L.long.n, (L.long.usd / M).toFixed(1), Math.round(L.long.avgEntry), (L.long.upnl / M).toFixed(2)], [11, "91.6", 64_680, "-7.63"]);
  assert.deepEqual([L.short.n, (L.short.usd / M).toFixed(0), (L.short.upnl / M).toFixed(1)], [27, "336", "51.3"]);
  assert.deepEqual([L.none.n, L.none.longN, L.none.shortN, (L.none.usd / M).toFixed(1)], [6, 6, 0, "12.5"]);
  const nearestShort = L.bands.filter((b) => b.shortN && b.lo >= L.mark)[0];
  assert.deepEqual([nearestShort.lo, nearestShort.shortN, (nearestShort.shortUsd / M).toFixed(1)], [70_000, 1, "51.9"]);
  const nearestLong = L.bands.filter((b) => b.longN && b.lo + L.step <= L.mark).at(-1);
  assert.deepEqual([nearestLong.lo, (nearestLong.longUsd / M).toFixed(1)], [42_000, "14.2"]);
  // the chart's window (28,000 to 90,000) leaves 21 positions above and 3 below (render time folds them)
  const above = L.bands.filter((b) => b.lo >= 90_000);
  const below = L.bands.filter((b) => b.lo < 28_000);
  assert.equal(above.reduce((s, b) => s + b.longN + b.shortN, 0) + L.farAbove.n, 21);
  assert.equal(((above.reduce((s, b) => s + b.longUsd + b.shortUsd, 0) + L.farAbove.usd) / M).toFixed(0), "153");
  assert.equal(below.reduce((s, b) => s + b.longN + b.shortN, 0) + L.farBelow.n, 3);
  assert.equal(((below.reduce((s, b) => s + b.longUsd + b.shortUsd, 0) + L.farBelow.usd) / M).toFixed(1), "45.0");
  // every position is somewhere: bands + far + none
  for (const coin of LIQ_COINS) {
    const l = data.ladders[coin];
    const inBands = l.bands.reduce((s, b) => s + b.longN + b.shortN, 0);
    assert.equal(inBands + l.farAbove.n + l.farBelow.n + l.none.n, l.positions, coin);
    for (let i = 1; i < l.bands.length; i++) assert.ok(l.bands[i - 1].lo < l.bands[i].lo);
  }
  assert.deepEqual(LIQ_COINS.map((c) => data.ladders[c].step), [2000, 50, 2, 2]);
});

test("ladders: no position, no ladder; a liquidation price of 0 or not a number is refused, null goes to none", () => {
  const p = (o) => ({ address: "0x" + "1".repeat(40), coin: "SOL", side: "long", size: 1, notionalUsd: 100, entryPx: 100, markPx: 100, unrealizedPnlUsd: 0, leverage: 1, leverageType: "cross", liquidationPx: 50, ...o });
  assert.equal(ladderFor([p()], "BTC"), null);
  assert.throws(() => ladderFor([p({ liquidationPx: 0 })], "SOL"), { name: "BadData" });
  assert.throws(() => ladderFor([p({ liquidationPx: NaN })], "SOL"), { name: "BadData" });
  assert.equal(ladderFor([p({ liquidationPx: null })], "SOL").none.n, 1);
  // a long liquidating above the mark stays a long, in its true band
  const mixed = ladderFor([p({ liquidationPx: 120 }), p({ side: "short", liquidationPx: 121 })], "SOL");
  assert.equal(mixed.step, 2.5);
  assert.deepEqual(mixed.bands, [{ lo: 120, longUsd: 100, longN: 1, shortUsd: 100, shortN: 1, largestUsd: 100, largestSide: "long" }]);
  // parseWhales refuses a read with a liquidation price of "0", below 0 or not a number (BUILD-SPEC 7.1: BadData, the
  // last good entry is served; the position is never dropped from the totals unseen); null is counted under "none"
  const pos = (liquidationPx) => ({ assetPositions: [{ position: { coin: "SOL", szi: "1", positionValue: "100", entryPx: "100", unrealizedPnl: "0", leverage: { type: "cross", value: 1 }, liquidationPx } }] });
  for (const bad of ["0", "-5", "abc"]) assert.throws(() => parseWhales([{ address: "0x" + "1".repeat(40), state: pos(bad) }], { queried: 1 }), { name: "BadData" }, bad);
  const ok = parseWhales([{ address: "0x" + "1".repeat(40), state: pos(null) }], { queried: 1 });
  assert.equal(ok.positionsTotal, 1);
  assert.equal(ok.ladders.SOL.none.n, 1);
});

// ---------- hub-hl-paths-v1 and hub-hl-tao-1d-v1

test("candles: Hyperliquid's answers as numbers, oldest first; the TAO series since listing", () => {
  const raw = gz("hl-tao-1d-2026-12-02.json.gz").candles;
  const c = parseCandles(raw);
  assert.equal(c.length, 1018);
  assert.equal(new Date(c[0][0]).toISOString().slice(0, 10), "2024-02-19");
  assert.deepEqual(c.at(-1), [1796169600000, 181.81, 185.15, 179.89, 184.25, 17289.646]);
  assert.ok(JSON.stringify({ candles: c }).length < 60_000);
  const four = gz("hl-candles-4h-2026-12-02.json.gz").candles.BTC.map(([t, o, h, l, cl, v]) => ({ t, o, h, l, c: cl, v }));
  const closes = closesOf(parseCandles(four));
  assert.equal(closes.length, 181);
  assert.deepEqual(closes.at(-1), [1796241600000, 59708]);
});

test("candles: anything that is not a real candle throws", () => {
  const ok = { t: 1, o: "10", h: "12", l: "9", c: "11", v: "5" };
  assert.doesNotThrow(() => parseCandles([ok]));
  assert.throws(() => parseCandles([]), { name: "BadData" });
  assert.throws(() => parseCandles(null), { name: "BadData" });
  assert.throws(() => parseCandles([ok, ok]), /increase/);
  assert.throws(() => parseCandles([{ ...ok, h: "10.5" }]), /high or low/);
  assert.throws(() => parseCandles([{ ...ok, l: "10.5" }]), /high or low/);
  assert.throws(() => parseCandles([{ ...ok, c: "x" }]), /not a number/);
  assert.throws(() => parseCandles([{ ...ok, o: "0", l: "0" }]), /at or below 0/);
});

// ---------- hub-bt-history-v1

test("history blocks: 30D anchor, every day boundary after it, the 7D anchor and the head", () => {
  const H = 9_636_512;
  const b = historyBlocks(H);
  assert.equal(b.length, 33);
  assert.ok(b.length <= ARCHIVE_BATCH_MAX);
  assert.equal(b[0], H - BLOCKS_30D);
  assert.equal(b.at(-1), H);
  assert.ok(b.includes(H - BLOCKS_7D));
  for (let i = 1; i < b.length; i++) assert.ok(b[i] > b[i - 1]);
  assert.equal(b.filter((x) => x % 7200 === 0).length, 30);
  assert.equal(historyBlocks(7200 * 1400).length, 31, "a head on a day boundary");
  assert.throws(() => historyBlocks(100));
});

/** A fake archive node: real metadata (spec 497) and ONE recorded price answer (block 9,636,512) for every block. */
function archive({ failBlocks = [], noHash = [], log = [] } = {}) {
  const rec = JSON.parse(gunzipSync(readFileSync(fx("bt-rpc.json.gz"))).toString("utf8"));
  const meta = rec.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
  const priceHex = readFileSync(fx("bt-alpha-prices-9636512.hex"), "utf8").trim();
  const b = builderFromMetadata(meta);
  const now = b.buildStorage("Timestamp", "Now");
  const H = 9_636_512;
  const hashOf = (n) => "0x" + n.toString(16).padStart(64, "0");
  const blockOf = (h) => parseInt(h, 16);
  const le = (n) => "0x" + Buffer.from(BigInt(n).toString(16).padStart(16, "0"), "hex").reverse().toString("hex");
  return async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => c.method));
    const out = calls.map((c) => {
      const r = (result) => ({ jsonrpc: "2.0", id: c.id, result });
      switch (c.method) {
        case "chain_getFinalizedHead":
          return r(hashOf(H + HEAD_MARGIN)); // the history samples 20 blocks behind the finalized tip

        case "state_getRuntimeVersion":
          return r({ specVersion: 497 });
        case "chain_getHeader":
          return r({ number: "0x" + blockOf(c.params[0]).toString(16) });
        case "chain_getBlockHash":
          return r(c.params[0].map((n) => (noHash.includes(n) ? null : hashOf(n))));
        case "state_getStorage":
          assert.equal(c.params[0], now.keys.enc());
          return r(le(1_796_242_212_000 - (H - blockOf(c.params[1])) * 12_000));
        case "state_call":
          if (c.params[0] === "Metadata_metadata_at_version") return r(meta);
          if (failBlocks.includes(blockOf(c.params[2]))) return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: "no such runtime api" } };
          return r(priceHex);
        default:
          return { jsonrpc: "2.0", id: c.id, error: { code: -32601, message: c.method } };
      }
    });
    return { status: 200, text: JSON.stringify(out) };
  };
}

test("archive read: 33 blocks, prices decoded with the current runtime's codecs, 6 price calls a POST", async () => {
  resetBuilders();
  clearDaySamples();
  const log = [];
  const rpc = createRpc({ urls: ["https://archive.example"], post: archive({ log }), gapMs: 0, deadline: Date.now() + 60_000 });
  const raw = await readAlphaHistory(rpc, historyBlocks);
  assert.equal(raw.head, 9_636_512);
  assert.equal(raw.samples.length, 33);
  const priceBatches = log.filter((m) => m[0] === "state_call" && m.length > 1);
  assert.equal(PRICE_CHUNK, 6);
  assert.deepEqual(priceBatches.map((m) => m.length), [6, 6, 6, 6, 6, 3]);
  assert.ok(raw.samples.every((s) => s.prices !== null && s.ts !== null));
  const { data, asOf } = buildHistory(raw);
  assert.equal(data.samples.length, 33);
  assert.equal(asOf, 1_796_242_212_000);
  const anchors = JSON.parse(readFileSync(fx("bt-anchors-2026-12-02.json"), "utf8"));
  const want = anchors.anchors.find((a) => a.block === 9_636_512).prices.filter(([n]) => n !== 0);
  assert.deepEqual(data.samples.at(-1).prices, want, "decoded exactly as the prototype's archive read");
  assert.deepEqual(data.samples.at(-1).prices.find(([n]) => n === 51), [51, 0.11113324]);
  assert.ok(JSON.stringify(data).length < 120_000);
  resetBuilders();
});

test("archive read: a block the node cannot answer is a gap; no head sample or too few samples throws", async () => {
  resetBuilders();
  clearDaySamples();
  const H = 9_636_512;
  const fail = [H - BLOCKS_7D, historyBlocks(H)[5]];
  const raw = await readAlphaHistory(createRpc({ urls: ["https://a.example"], post: archive({ failBlocks: fail }), gapMs: 0, deadline: Date.now() + 60_000 }), historyBlocks);
  const { data } = buildHistory(raw);
  assert.equal(data.samples.length, 31);
  for (const b of fail) assert.ok(!data.samples.some((s) => s.block === b));
  const noHead = await readAlphaHistory(createRpc({ urls: ["https://a.example"], post: archive({ failBlocks: [H] }), gapMs: 0, deadline: Date.now() + 60_000 }), historyBlocks);
  assert.throws(() => buildHistory(noHead), /head sample/);
  const few = { ...raw, samples: raw.samples.slice(-10) };
  assert.throws(() => buildHistory(few), /usable samples/);
  // a node that does not know a block (no hash) leaves a gap; without the head's hash the read fails (a fresh server
  // instance: no day sample remembered from the reads above)
  clearDaySamples();
  const gaps = await readAlphaHistory(createRpc({ urls: ["https://a.example"], post: archive({ noHash: [historyBlocks(H)[3]] }), gapMs: 0, deadline: Date.now() + 60_000 }), historyBlocks);
  assert.equal(buildHistory(gaps).data.samples.length, 32);
  // the head and both anchors with half the days is enough (the missing days are gaps); without an anchor it is not
  const all = gaps.samples.filter((s) => s.prices !== null);
  const keep = (n, anchors) => all.filter((s) => s.block === H || (anchors && (s.block === H - BLOCKS_30D || s.block === H - BLOCKS_7D))).concat(all.filter((s) => s.block % 7200 === 0).slice(-(n - (anchors ? 3 : 1))));
  assert.equal(buildHistory({ ...gaps, samples: keep(MIN_SAMPLES_ANCHORED, true) }).data.samples.length, MIN_SAMPLES_ANCHORED);
  assert.throws(() => buildHistory({ ...gaps, samples: keep(MIN_SAMPLES_ANCHORED, false) }), /usable samples/);
  await assert.rejects(readAlphaHistory(createRpc({ urls: ["https://a.example"], post: archive({ noHash: [H] }), gapMs: 0, deadline: Date.now() + 60_000 }), historyBlocks), /no hash/);
  resetBuilders();
  clearDaySamples();
});

test("archive read: day blocks decoded once are not read again, so a retry or a refresh reads only what is missing", async () => {
  resetBuilders();
  clearDaySamples();
  const H = 9_636_512;
  const blocks = historyBlocks(H);
  // a cold node: the price calls for the five oldest days fail the first time
  const cold = blocks.filter((b) => b % 7200 === 0).slice(0, 5);
  const first = await readAlphaHistory(createRpc({ urls: ["https://a.example"], post: archive({ failBlocks: cold }), gapMs: 0, deadline: Date.now() + 60_000 }), historyBlocks);
  assert.equal(first.samples.filter((s) => s.prices !== null).length, 33 - 5);
  const log = [];
  const second = await readAlphaHistory(createRpc({ urls: ["https://a.example"], post: archive({ log }), gapMs: 0, deadline: Date.now() + 60_000 }), historyBlocks);
  assert.equal(second.samples.length, 33);
  assert.ok(second.samples.every((s) => s.prices !== null && s.ts !== null), "the retry fills the gaps");
  const priced = log.filter((m) => m[0] === "state_call" && m.length > 1).flat().length;
  assert.equal(priced, 5 + 3, "only the five missing days, the head and the two anchors are read again");
  assert.deepEqual(buildHistory(second).data.samples.map((s) => s.block), blocks);
  resetBuilders();
  clearDaySamples();
});

test("archive read: the decoded Dec 2 fixture converts the same way (root left out, netuid order)", () => {
  const dec = gz("bt-history-decoded-2026-12-02.json.gz");
  const raw = {
    head: dec.samples.at(-1).block,
    specVersion: 497,
    samples: dec.samples.map((s) => ({ block: s.block, ts: s.ts, prices: s.prices.map(([netuid, p]) => ({ netuid, price: BigInt(Math.round(p * 1e9)) })) })),
  };
  const { data } = buildHistory(raw);
  assert.equal(data.samples.length, 31);
  assert.ok(data.samples.every((s) => s.prices.every(([n], i, a) => n > 0 && (i === 0 || a[i - 1][0] < n))));
});
