// The cache-side transforms behind lib/hub/sources.ts (what each unstable_cache entry stores), on the real Dec 2, 2026
// reads in tests/fixtures/hub (BUILD-SPEC section 9). Render-time transforms are tested in their own files.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { ARCHIVE_BATCH_MAX, builderFor, createRpc, latestBuilder, limitedPost, readMetadata, resetBuilders } from "../lib/hub/chain.ts";
import { BLOCKS_30D, BLOCKS_7D, MIN_SAMPLES_ANCHORED, buildHistory, historyBlocks } from "../lib/hub/btHistory.ts";
import { parseCandles } from "../lib/hub/candles.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));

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
  assert.match(src, /\["hub-bittensor-v3"\],\s*\{ revalidate: 1800, tags: \["hub-bittensor"\] \}/);
  assert.match(src, /\["hub-bt-root-v1"\],\s*\{ revalidate: 3600, tags: \["hub-bt-root"\] \}/);
  assert.ok(!/hub-bittensor-v2"/.test(src));
  assert.match(src, /hub-bittensor-v3 {12}chain snapshot/);
  assert.match(src, /hub-bt-root-v1 {14}root metagraph/);
});
