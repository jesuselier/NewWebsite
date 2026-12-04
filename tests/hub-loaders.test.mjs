// The cache-side transforms behind lib/hub/sources.ts (what each unstable_cache entry stores), on the real Dec 2, 2026
// reads in tests/fixtures/hub (BUILD-SPEC section 9). Render-time transforms are tested in their own files.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { ARCHIVE_BATCH_MAX, builderFor, createRpc, latestBuilder, limitedPost, resetBuilders } from "../lib/hub/chain.ts";
import { BLOCKS_30D, BLOCKS_7D, MIN_SAMPLES_ANCHORED, buildHistory, historyBlocks } from "../lib/hub/btHistory.ts";
import { parseCandles } from "../lib/hub/candles.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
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

test("positions: a liquidation price of 0, below 0 or not a number refuses the read; null is kept as no price", () => {
  // parseWhales refuses a read with a liquidation price of "0", below 0 or not a number (BadData, the last good entry
  // is served; the position is never dropped from the totals unseen); null is a position with no liquidation price
  const pos = (liquidationPx) => ({ assetPositions: [{ position: { coin: "SOL", szi: "1", positionValue: "100", entryPx: "100", unrealizedPnl: "0", leverage: { type: "cross", value: 1 }, liquidationPx } }] });
  for (const bad of ["0", "-5", "abc"]) assert.throws(() => parseWhales([{ address: "0x" + "1".repeat(40), state: pos(bad) }], { queried: 1 }), { name: "BadData" }, bad);
  const ok = parseWhales([{ address: "0x" + "1".repeat(40), state: pos(null) }], { queried: 1 });
  assert.equal(ok.positionsTotal, 1);
  assert.equal(ok.positions[0].liquidationPx, null);
  assert.ok(!("ladders" in ok), "no liquidation ladders are computed or cached");
});

// ---------- hub-hl-tao-1d-v1

test("candles: Hyperliquid's answers as numbers, oldest first; the TAO series since listing", () => {
  const raw = gz("hl-tao-1d-2026-12-02.json.gz").candles;
  const c = parseCandles(raw);
  assert.equal(c.length, 1018);
  assert.equal(new Date(c[0][0]).toISOString().slice(0, 10), "2024-02-19");
  assert.deepEqual(c.at(-1), [1796169600000, 181.81, 185.15, 179.89, 184.25, 17289.646]);
  assert.ok(JSON.stringify({ candles: c }).length < 60_000);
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

// The archive's 30-day history is read by lib/hub/sources.ts (one cache entry per day block, tests/hub-bt-sum.test.mjs);
// these are the chain module's shared pieces it and the screener's loaders use.

test("chain: one metadata read per runtime spec, shared by concurrent reads; the two newest specs kept", async () => {
  resetBuilders();
  const rec = JSON.parse(gunzipSync(readFileSync(fx("bt-rpc.json.gz"))).toString("utf8"));
  const meta = rec.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
  let metaPosts = 0;
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    metaPosts += calls.filter((c) => c.method === "state_call").length;
    await new Promise((r) => setTimeout(r, 5));
    return { status: 200, text: JSON.stringify(calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: meta }))) };
  };
  const rpc = createRpc({ urls: ["https://a.example"], post, gapMs: 0, deadline: Date.now() + 60_000 });
  assert.equal(latestBuilder(), null);
  const [a, b] = await Promise.all([builderFor(rpc, 497, "0x01"), builderFor(rpc, 497, "0x01")]);
  assert.equal(a, b);
  assert.equal(metaPosts, 1, "concurrent first reads share one metadata request");
  assert.equal(await builderFor(rpc, 497, "0x01"), a);
  assert.equal(metaPosts, 1);
  await builderFor(rpc, 498, "0x02");
  await builderFor(rpc, 499, "0x03");
  assert.equal(metaPosts, 3);
  assert.notEqual(latestBuilder(), a, "the newest spec's builder");
  await builderFor(rpc, 497, "0x01");
  assert.equal(metaPosts, 4, "spec 497 was dropped when 499 arrived");
  // a shared read that fails: the waiting read asks its own node
  resetBuilders();
  const bad = createRpc({ urls: ["https://b.example"], post: async () => ({ status: 500, text: "" }), gapMs: 0, deadline: Date.now() + 60_000 });
  const [x, y] = await Promise.allSettled([builderFor(bad, 497, "0x01"), builderFor(rpc, 497, "0x01")]);
  assert.equal(x.status, "rejected");
  assert.equal(y.status, "fulfilled");
  resetBuilders();
});

test("chain: limitedPost keeps at most N requests in flight, started at least gapMs apart", async () => {
  let inFlight = 0;
  let most = 0;
  const starts = [];
  const post = limitedPost(3, 20, async () => {
    starts.push(Date.now());
    most = Math.max(most, ++inFlight);
    await new Promise((r) => setTimeout(r, 30));
    inFlight--;
    return { status: 200, text: "[]" };
  });
  await Promise.all(Array.from({ length: 8 }, () => post("https://a.example", "[]", 1000)));
  assert.equal(starts.length, 8);
  assert.ok(most <= 3, `${most} in flight`);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 18, `start ${i} ${starts[i] - starts[i - 1]} ms after the one before`);
  // a failed request frees its slot
  const flaky = limitedPost(1, 0, async (u) => {
    if (u.endsWith("bad")) throw new Error("down");
    return { status: 200, text: "[]" };
  });
  await assert.rejects(flaky("https://a.example/bad", "[]", 1000), /down/);
  assert.equal((await flaky("https://a.example/ok", "[]", 1000)).status, 200);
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
  // too few samples: the head and both anchors with MIN_SAMPLES_ANCHORED in all is enough (the missing days are
  // gaps); the same count without an anchor is not; no head sample at all fails
  const H = raw.head;
  const anchor = (b) => b === H || b === H - BLOCKS_30D || b === H - BLOCKS_7D;
  const days = raw.samples.filter((x) => !anchor(x.block));
  const keep = (n, anchors) => raw.samples.filter((x) => x.block === H || (anchors && anchor(x.block))).concat(days.slice(-(n - (anchors ? 3 : 1))));
  assert.equal(buildHistory({ ...raw, samples: keep(MIN_SAMPLES_ANCHORED, true) }).data.samples.length, MIN_SAMPLES_ANCHORED);
  assert.throws(() => buildHistory({ ...raw, samples: keep(MIN_SAMPLES_ANCHORED, false) }), /usable samples/);
  assert.throws(() => buildHistory({ ...raw, samples: raw.samples.filter((x) => x.block !== H) }), /head sample/);
});
