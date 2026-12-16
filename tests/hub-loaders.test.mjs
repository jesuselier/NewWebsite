// The cache-side transforms behind lib/hub/sources.ts (what each unstable_cache entry stores), on the real Dec 2, 2026
// reads in tests/fixtures/hub (BUILD-SPEC section 9). Render-time transforms are tested in their own files.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { ARCHIVE_BATCH_MAX, builderFor, createRpc, latestBuilder, limitedPost, readMetadata, resetBuilders } from "../lib/hub/chain.ts";
import { BLOCKS_30D, BLOCKS_7D, MIN_SAMPLES_ANCHORED, buildHistory, historyBlocks } from "../lib/hub/btHistory.ts";
import { parseCandles } from "../lib/hub/candles.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const M = 1e6;

const LEADERBOARD = gz("hl-leaderboard-2026-12-02.json.gz");
const STATES = gz("hl-states-2026-12-02.json.gz");
const EXCLUDE = new Set([HLP_VAULT, ...JSON.parse(readFileSync(fx("hl-hlp-exclusions-2026-12-02.json"), "utf8"))]);

function dec2() {
  const { whales } = pickWhaleCandidates(LEADERBOARD, EXCLUDE);
  const wa = whales.map((w) => w.address);
  const answers = wa.filter((a) => STATES[a]).map((a) => ({ address: a, state: STATES[a] }));
  return { whales, wa, answers, data: parseWhales(answers, { queried: wa.length, whales: wa }) };
}

// ---------- hub-whale-candidates-v3 and hub-whales-v6

test("candidates: the 150 whales by account value, no HLP family, addresses and account values only", () => {
  const { whales } = pickWhaleCandidates(LEADERBOARD, EXCLUDE);
  assert.equal(whales.length, 150);
  for (const w of whales) {
    assert.ok(!EXCLUDE.has(w.address));
    assert.deepEqual(Object.keys(w).sort(), ["accountValue", "address"], "no display names, no ranking");
  }
  for (let i = 1; i < whales.length; i++) assert.ok(whales[i - 1].accountValue >= whales[i].accountValue);
  assert.deepEqual(Object.keys(pickWhaleCandidates(LEADERBOARD, EXCLUDE)), ["whales"], "no top traders' ranking");
  assert.ok(JSON.stringify({ whales, asOf: 0 }).length < 20_000, "the hourly entry stays small");
});

test("whales: 72 of the 150 hold 947 positions; an answer from outside the 150 never enters the sums", () => {
  const { wa, answers, data } = dec2();
  assert.equal(data.accountsQueried, 150);
  assert.equal(data.accountsAnswered, 150);
  assert.equal(data.accountsWithPositions, 72);
  assert.equal(data.positionsTotal, 947);
  assert.equal(data.byCoin.length, 175);
  assert.equal((data.byCoin.reduce((s, c) => s + c.longUsd, 0) / M).toFixed(0), "451");
  assert.equal((data.byCoin.reduce((s, c) => s + c.shortUsd, 0) / M).toFixed(0), "968");
  const btc = data.byCoin.find((c) => c.coin === "BTC");
  assert.deepEqual([(btc.longUsd / M).toFixed(1), (btc.shortUsd / M).toFixed(1), btc.longN, btc.shortN, btc.accounts], ["91.6", "335.6", 11, 27, 38]);
  // the fixture also holds 33 accounts outside the 150 (top traders the hub used to read): none counts
  const outside = Object.keys(STATES).filter((a) => !wa.includes(a));
  assert.equal(outside.length, 33);
  const withOutside = parseWhales([...answers, ...outside.map((a) => ({ address: a, state: STATES[a] }))], { queried: wa.length, whales: wa });
  assert.deepEqual(withOutside, data);
  // the cached entry is sums, averages and counts only: no positions, no holdings, no ranking
  assert.deepEqual(Object.keys(data).sort(), ["accountsAnswered", "accountsQueried", "accountsWithPositions", "byCoin", "largest", "positionsTotal"]);
  for (const c of data.byCoin) {
    assert.deepEqual(Object.keys(c).sort(), ["accounts", "coin", "longEntry", "longN", "longPnl", "longUsd", "shortEntry", "shortN", "shortPnl", "shortUsd"], "per coin and side only");
  }
  // v6 (Dec 14, 2026, the TAO perp panel's guard): per coin and side the largest single account's notional, a number
  // only (no address), in byCoin's order
  assert.deepEqual(data.largest.map((c) => c.coin), data.byCoin.map((c) => c.coin));
  for (const c of data.largest) assert.deepEqual(Object.keys(c).sort(), ["coin", "long", "short"]);
  // v5 (Dec 14, 2026) adds each side's average entry and uPnL: 33,162 bytes on this read (v4 was about 16 KB); v6 the
  // largest accounts' notionals in whole dollars, 40,397 bytes
  assert.ok(JSON.stringify(data).length < 48_000, "the minute entry stays small");
  assert.ok(data.largest.every((c) => Number.isInteger(c.long) && Number.isInteger(c.short)), "whole dollars");
});

test("whales: each side's size weighted average entry and summed uPnL, on the Dec 2 read, computed here independently", () => {
  const { wa, data } = dec2();
  const set = new Set(wa);
  const side = new Map();
  for (const [address, state] of Object.entries(STATES)) {
    if (!set.has(address)) continue;
    for (const { position: p } of state.assetPositions) {
      const szi = Number(p.szi);
      if (!szi || !(Number(p.positionValue) > 0)) continue;
      const k = `${p.coin}|${szi > 0 ? "L" : "S"}`;
      const s = side.get(k) ?? { size: 0, cost: 0, pnl: 0 };
      s.size += Math.abs(szi);
      s.cost += Math.abs(szi) * Number(p.entryPx);
      s.pnl += Number(p.unrealizedPnl);
      side.set(k, s);
    }
  }
  const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
  let sides = 0;
  for (const c of data.byCoin) {
    for (const [L, entry, pnl, n] of [["L", c.longEntry, c.longPnl, c.longN], ["S", c.shortEntry, c.shortPnl, c.shortN]]) {
      const s = side.get(`${c.coin}|${L}`);
      if (!n) {
        assert.ok(!s && entry === null && pnl === 0, `${c.coin} ${L}: no position, no entry, $0 uPnL`);
        continue;
      }
      near(entry, s.cost / s.size, `${c.coin} ${L} entry`);
      near(pnl, s.pnl, `${c.coin} ${L} uPnL`);
      sides++;
    }
  }
  assert.equal(sides, [...side.keys()].length, "every side with a position");
  const btc = data.byCoin.find((c) => c.coin === "BTC");
  assert.deepEqual([btc.longEntry.toFixed(2), btc.shortEntry.toFixed(2), (btc.longPnl / M).toFixed(2), (btc.shortPnl / M).toFixed(2)], ["64680.33", "68827.45", "-7.63", "51.26"]);
});

test("whales: the Dec 14 read (150 accounts, addresses replaced), BTC's sides and the totals over every coin", () => {
  const fx14 = gz("hl-whale-states-2026-12-14.json.gz");
  const d = parseWhales(fx14.answers, { queried: fx14.queried, whales: fx14.answers.map((a) => a.address) });
  assert.equal(new Date(fx14.readAt).toISOString(), "2026-12-14T01:29:08.724Z");
  assert.deepEqual([d.accountsQueried, d.accountsAnswered, d.accountsWithPositions, d.positionsTotal, d.byCoin.length], [150, 150, 84, 1080, 176]);
  const btc = d.byCoin.find((c) => c.coin === "BTC");
  assert.deepEqual(
    [btc.longUsd, btc.shortUsd, btc.longEntry, btc.shortEntry, btc.longPnl, btc.shortPnl].map((x) => Math.round(x)),
    [182_187_870, 331_030_096, 48_364, 58_528, -2_865_264, 75_880_309],
  );
  const sum = (f) => d.byCoin.reduce((s, c) => s + f(c), 0);
  assert.deepEqual([sum((c) => c.longUsd), sum((c) => c.shortUsd), sum((c) => c.longPnl), sum((c) => c.shortPnl)].map((x) => (x / M).toFixed(1)), ["504.9", "911.7", "-27.9", "220.3"]);
  assert.ok(d.byCoin.every((c) => c.longPnl !== null && c.shortPnl !== null && (c.longN ? c.longEntry > 0 : c.longEntry === null) && (c.shortN ? c.shortEntry > 0 : c.shortEntry === null)));
  // the fixture holds only what parseWhales reads: no liquidation price, leverage or funding
  for (const { state } of fx14.answers) for (const { position } of state.assetPositions) assert.deepEqual(Object.keys(position).sort(), ["coin", "entryPx", "positionValue", "szi", "unrealizedPnl"]);
});

test("whales: a position needs its coin, a signed size and a positive notional; liquidation price and leverage are not read", () => {
  const A = "0x" + "1".repeat(40);
  const pos = (p) => ({ assetPositions: [{ position: { coin: "SOL", szi: "-2", positionValue: "300", ...p } }] });
  // no liquidation price, leverage, entry or uPnL: still a short of $300 (the notional needs none of them); without a
  // readable entry or uPnL the side has none (n/a), never a guess
  for (const extra of [{}, { liquidationPx: "0" }, { liquidationPx: "abc" }, { leverage: null, entryPx: "x" }, { entryPx: "", unrealizedPnl: " " }, { entryPx: "0", unrealizedPnl: null }]) {
    const d = parseWhales([{ address: A, state: pos(extra) }], { queried: 1 });
    assert.deepEqual(
      d.byCoin,
      [{ coin: "SOL", longUsd: 0, shortUsd: 300, longN: 0, shortN: 1, accounts: 1, longEntry: null, shortEntry: null, longPnl: 0, shortPnl: null }],
      JSON.stringify(extra),
    );
    assert.equal(d.positionsTotal, 1);
  }
  // the liquidation price and leverage never change a figure
  const base = parseWhales([{ address: A, state: pos({ entryPx: "150", unrealizedPnl: "-12.5" }) }], { queried: 1 });
  assert.deepEqual(base.byCoin[0], { coin: "SOL", longUsd: 0, shortUsd: 300, longN: 0, shortN: 1, accounts: 1, longEntry: null, shortEntry: 150, longPnl: 0, shortPnl: -12.5 });
  for (const extra of [{ liquidationPx: "1" }, { leverage: { type: "cross", value: 40 } }, { cumFunding: { sinceOpen: "9" } }]) {
    assert.deepEqual(parseWhales([{ address: A, state: pos({ entryPx: "150", unrealizedPnl: "-12.5", ...extra }) }], { queried: 1 }), base, JSON.stringify(extra));
  }
  // no size, a zero or unreadable notional, or a coin name the hub would not show: skipped
  for (const bad of [{ szi: "0" }, { szi: "x" }, { positionValue: "0" }, { positionValue: "-5" }, { positionValue: null }, { coin: "<b>" }]) {
    const d = parseWhales([{ address: A, state: pos(bad) }], { queried: 1 });
    assert.equal(d.positionsTotal, 0, JSON.stringify(bad));
    assert.deepEqual(d.byCoin, []);
  }
});

test("whales: the average entry is weighted by size (sum of |size| x entry over sum of |size|), the uPnL is summed per side", () => {
  const acct = (i) => "0x" + String(i).repeat(40);
  const p = (coin, szi, entryPx, unrealizedPnl, positionValue = "1000") => ({ position: { coin, szi, positionValue, entryPx, unrealizedPnl } });
  const d = parseWhales(
    [
      { address: acct(1), state: { assetPositions: [p("BTC", "-3", "60000", "30000"), p("ETH", "10", "2000", "-50")] } },
      { address: acct(2), state: { assetPositions: [p("BTC", "-1", "50000", "-500"), p("BTC", "2", "40000", "-1000.25")] } },
      { address: acct(3), state: { assetPositions: [p("ETH", "30", "1800", "4000"), p("ETH", "-0.5", "x", "7")] } },
    ],
    { queried: 3 },
  );
  const btc = d.byCoin.find((c) => c.coin === "BTC");
  const eth = d.byCoin.find((c) => c.coin === "ETH");
  // BTC shorts: (3 x 60,000 + 1 x 50,000) / 4 = 57,500 (a plain average of the two entries would say 55,000)
  assert.deepEqual([btc.shortEntry, btc.shortPnl, btc.longEntry, btc.longPnl, btc.shortN, btc.longN], [57_500, 29_500, 40_000, -1000.25, 2, 1]);
  // ETH longs: (10 x 2,000 + 30 x 1,800) / 40 = 1,850; its one short has no readable entry, so the short side has none
  assert.deepEqual([eth.longEntry, eth.longPnl, eth.shortEntry, eth.shortPnl], [1850, 3950, null, 7]);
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
  // the metadata names its own runtime: System.Version's spec_version (497 in the fixture), and copies of it that name
  // 498 and 499 (the constant's spec_version bytes, u32 little endian, after spec_name, impl_name and authoring_version)
  const VERSION_AT = "386e6f64652d73756274656e736f72386e6f64652d73756274656e736f7201000000";
  assert.equal(meta.split(VERSION_AT + "f1010000").length, 2, "one System.Version constant on spec 497");
  const withSpec = (n) => meta.replace(VERSION_AT + "f1010000", VERSION_AT + Buffer.from(Uint32Array.of(n).buffer).toString("hex"));
  assert.deepEqual([497, 498, 499].map((n) => readMetadata(withSpec(n)).specVersion), [497, 498, 499]);
  // each block hash sits on one runtime
  const atHash = { "0x01": withSpec(497), "0x02": withSpec(498), "0x03": withSpec(499) };
  let metaPosts = 0;
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    metaPosts += calls.filter((c) => c.method === "state_call").length;
    await new Promise((r) => setTimeout(r, 5));
    return { status: 200, text: JSON.stringify(calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: atHash[c.params[2]] }))) };
  };
  const rpc = createRpc({ urls: ["https://a.example"], post, gapMs: 0, deadline: Date.now() + 60_000 });
  assert.equal(latestBuilder(), null);
  const [a, b] = await Promise.all([builderFor(rpc, 497, "0x01"), builderFor(rpc, 497, "0x01")]);
  assert.equal(a, b);
  assert.equal(metaPosts, 1, "concurrent first reads share one metadata request");
  assert.equal(await builderFor(rpc, 497, "0x01"), a);
  assert.equal(metaPosts, 1);
  const b498 = await builderFor(rpc, 498, "0x02");
  await builderFor(rpc, 499, "0x03");
  assert.equal(metaPosts, 3);
  assert.notEqual(latestBuilder(), a, "the newest spec's builder");
  assert.notEqual(latestBuilder(), b498);
  await builderFor(rpc, 497, "0x01");
  assert.equal(metaPosts, 4, "spec 497 was dropped when 499 arrived");
  // a runtime upgrade seen from the best block (498) while the finalized head (the hash read at) is still on 497: the
  // caller gets the codecs of its hash, and they are kept as 497's, never as 498's
  resetBuilders();
  metaPosts = 0;
  const early = await builderFor(rpc, 498, "0x01");
  assert.equal(metaPosts, 1);
  assert.equal(await builderFor(rpc, 497, "0x01"), early, "kept under the spec its metadata names");
  assert.equal(metaPosts, 1);
  const late = await builderFor(rpc, 498, "0x02");
  assert.equal(metaPosts, 2, "498's own metadata, read once the finalized head is on it");
  assert.notEqual(late, early);
  assert.equal(await builderFor(rpc, 498, "0x02"), late);
  assert.equal(metaPosts, 2);
  assert.equal(latestBuilder(), late);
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

// ---------- chain track, B1 (Dec 14, 2026): the snapshot's key bumped for the staking and registration items, and the
// hourly root read's own key
test("keys: hub-bittensor-v3 (10 minutes since Dec 15, 2026, the page's revalidate) and hub-bt-root-v1 (hourly); v2 is gone", () => {
  const src = readFileSync(new URL("../lib/hub/sources.ts", import.meta.url), "utf8");
  assert.match(src, /\["hub-bittensor-v3"\],\s*\{ revalidate: 600, tags: \["hub-bittensor"\] \}/);
  assert.match(src, /\["hub-bt-root-v1"\],\s*\{ revalidate: 3600, tags: \["hub-bt-root"\] \}/);
  assert.ok(!/hub-bittensor-v2"/.test(src));
  assert.match(src, /hub-bittensor-v3 {12}chain snapshot/);
  assert.match(src, /hub-bt-root-v1 {14}root metagraph/);
});
