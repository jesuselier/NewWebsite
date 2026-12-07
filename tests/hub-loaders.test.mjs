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

// ---------- hub-whale-candidates-v3 and hub-whales-v3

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
  // the cached entry is sums and counts only: no positions, no holdings, no ranking
  assert.deepEqual(Object.keys(data).sort(), ["accountsAnswered", "accountsQueried", "accountsWithPositions", "byCoin", "positionsTotal"]);
  assert.ok(JSON.stringify(data).length < 20_000, "the minute entry stays small");
});

test("whales: a position needs its coin, a signed size and a positive notional; liquidation price and leverage are not read", () => {
  const A = "0x" + "1".repeat(40);
  const pos = (p) => ({ assetPositions: [{ position: { coin: "SOL", szi: "-2", positionValue: "300", ...p } }] });
  // no liquidation price, leverage or entry: still a short of $300 (Long vs short needs none of them)
  for (const extra of [{}, { liquidationPx: "0" }, { liquidationPx: "abc" }, { leverage: null, entryPx: "x" }]) {
    const d = parseWhales([{ address: A, state: pos(extra) }], { queried: 1 });
    assert.deepEqual(d.byCoin, [{ coin: "SOL", longUsd: 0, shortUsd: 300, longN: 0, shortN: 1, accounts: 1 }], JSON.stringify(extra));
    assert.equal(d.positionsTotal, 1);
  }
  // no size, a zero or unreadable notional, or a coin name the hub would not show: skipped
  for (const bad of [{ szi: "0" }, { szi: "x" }, { positionValue: "0" }, { positionValue: "-5" }, { positionValue: null }, { coin: "<b>" }]) {
    const d = parseWhales([{ address: A, state: pos(bad) }], { queried: 1 });
    assert.equal(d.positionsTotal, 0, JSON.stringify(bad));
    assert.deepEqual(d.byCoin, []);
  }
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
