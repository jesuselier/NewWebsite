import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  BT_RPC, BT_RPC_FALLBACK, ChainError, ChainUnreachable, createRpc, metadataBytes, readSnapshot,
  resetBuilders,
} from "../lib/hub/chain.ts";
import {
  BLOCK_SECONDS, DEREG_WATCH, FIRST_HALVING, NAME_MAX, ORACLE_MAX_AGE_BLOCKS, RAO, THIN_POOL_TAO, buildBittensor, chainText,
  cleanName, deregOrder, fromFixed, fromRao, protectionDaysLeft, taoUsdFor, toBig,
} from "../lib/hub/bittensor.ts";
import * as bittensorModule from "../lib/hub/bittensor.ts";

// A real read of the chain (Dec 2, 2026, block 9,635,278, runtime spec 497): every JSON-RPC call the reader made and
// the node's answer, metadata included. Replayed below, so decoding is tested against the chain's own bytes.
const REC = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/bt-rpc.json.gz", import.meta.url))).toString("utf8"));
const answers = new Map(REC.entries.map(([method, params, result]) => [`${method} ${JSON.stringify(params)}`, result]));
const META_HEX = REC.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);

// The per-subnet maps as recorded, by storage key. Since hub-bittensor-v3 (Dec 14, 2026) the reader asks for nine maps in
// its state_queryStorageAt, this recording holds three: the call is answered by its keys, the recorded values for the
// three and null (absent: the item's default) for the six it never read. POST 2's eleven new calls are not recorded
// and come back as JSON-RPC errors, which the reader takes softly (null, the snapshot still stands).
const STORED = new Map(REC.entries.filter(([m]) => m === "state_queryStorageAt").flatMap(([, , r]) => r[0].changes.map(([k, v]) => [k.toLowerCase(), v])));

/** A fake POST that answers from the recording (and counts what was sent where). */
function replay(log = []) {
  return async (url, body) => {
    const calls = JSON.parse(body);
    log.push({ url, methods: calls.map((c) => c.method) });
    const out = calls.map((c) => {
      const key = `${c.method} ${JSON.stringify(c.params)}`;
      if (answers.has(key)) return { jsonrpc: "2.0", id: c.id, result: answers.get(key) };
      if (c.method === "state_queryStorageAt") {
        const [keys, at] = c.params;
        return { jsonrpc: "2.0", id: c.id, result: [{ block: at, changes: keys.map((k) => [k, STORED.get(k.toLowerCase()) ?? null]) }] };
      }
      return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded: ${key.slice(0, 80)}` } };
    });
    return { status: 200, text: JSON.stringify(out) };
  };
}

async function recordedSnapshot() {
  resetBuilders();
  const log = [];
  const rpc = createRpc({ urls: [BT_RPC], post: replay(log), gapMs: 0, deadline: Date.now() + 60_000 });
  const raw = await readSnapshot(rpc);
  return { raw, log, rpc };
}

// ---------- decode: the recorded chain answers through the real codecs

test("decode: one snapshot is 4 POSTs on a cold start (head, metadata, batch, per-subnet maps), 3 when warm", async () => {
  const { raw, log } = await recordedSnapshot();
  assert.equal(log.length, 4);
  assert.deepEqual(log[0].methods, ["chain_getFinalizedHead", "state_getRuntimeVersion"]);
  assert.deepEqual(log[1].methods, ["state_call"]);
  assert.equal(log[2].methods.length, 23, "12 calls, and 11 more since hub-bittensor-v3 (no registration queue read since the network panel went)");
  assert.deepEqual(log[3].methods, ["state_queryStorageAt"]);
  assert.equal(raw.block, 9_635_278);
  assert.equal(raw.specVersion, 497);
  const warm = [];
  await readSnapshot(createRpc({ urls: [BT_RPC], post: replay(warm), gapMs: 0, deadline: Date.now() + 60_000 }));
  assert.equal(warm.length, 3, "the metadata is kept per spec version");
});

test("decode: chain types come out as the layout we expect (spec 497)", async () => {
  const { raw } = await recordedSnapshot();
  assert.equal(typeof raw.timestamp, "bigint");
  assert.equal(raw.dynamicInfo.length, 133, "root plus 132 subnets");
  const sn51 = raw.dynamicInfo.find((d) => d && d.netuid === 51);
  for (const f of ["tao_in", "alpha_in", "alpha_out", "tao_in_emission", "moving_price", "network_registered_at"]) {
    assert.equal(typeof sn51[f], "bigint", f);
  }
  assert.ok(Array.isArray(sn51.subnet_name), "DynamicInfo names are lists of UTF-8 bytes");
  assert.ok(sn51.subnet_identity.subnet_name instanceof Uint8Array);
  assert.equal(raw.toPrune, 40);
  assert.equal(raw.blockEmission, 500_000_000n);
  assert.equal(raw.subnetLimit, 160);
  assert.equal(raw.immunityPeriod, 432_000n);
  assert.deepEqual(raw.cleanupQueue, []);
  assert.equal(raw.taoUsd.fed_at, 9_635_267n);
  // absent per-subnet keys take the storage item's own default from the metadata
  const sn57 = raw.perSubnet.get(57);
  assert.deepEqual({ excessTao: sn57.excessTao, firstEmissionBlock: sn57.firstEmissionBlock, emissionEnabled: sn57.emissionEnabled }, { excessTao: 0n, firstEmissionBlock: undefined, emissionEnabled: true });
  // the six maps this recording never read are absent: each reads its own default from the metadata, never null
  assert.deepEqual(sn57.emissionWeights.length, 5);
  assert.equal(sn57.alphaReservoir, 0n);
  assert.deepEqual(sn57.gamma, []);
  assert.equal(sn57.feeRate, 33);
  // POST 2's new items were never recorded: the node's error makes each null, named in `soft`, and nothing fails
  assert.deepEqual(raw.soft, ["totalStake", "taoWeight", "maxTake", "minTake", "betaIndex", "regCost", "lastLock", "minLock", "lockInterval", "rateLimit", "lastReg"]);
  assert.equal(raw.totalStake, null);
  assert.equal(raw.regCost, null);
  assert.equal(raw.perSubnet.get(110).emissionEnabled, false);
  assert.equal(raw.perSubnet.get(51).excessTao, 56_681_196n);
});

test("decode: the metadata envelope is checked, never guessed", () => {
  assert.equal(metadataBytes(META_HEX).length, (META_HEX.length - 2) / 2 - 5);
  assert.throws(() => metadataBytes("0x00"), ChainError, "None");
  assert.throws(() => metadataBytes(`0x01${"02".repeat(1)}`), ChainError);
  assert.throws(() => metadataBytes(META_HEX.slice(0, -2)), /length/);
  assert.throws(() => metadataBytes("not hex"), ChainError);
  assert.equal(metadataBytes("0x011001020304").length, 4, "single-byte compact length");
});

// ---------- units, prices, shares and the deregistration line on the recorded block (numbers checked against
// DATA.md's live read at block 9,634,990, 288 blocks earlier)

test("snapshot: network stats in TAO", async () => {
  const { raw } = await recordedSnapshot();
  const { data, asOf } = buildBittensor(raw);
  const n = data.network;
  assert.equal(asOf, 1_796_227_404_000, "the block's own timestamp");
  assert.equal(n.block, 9_635_278);
  assert.equal(n.blockEmissionTao, 0.5);
  assert.ok(!("nextHalvingAt" in n) && !("taoToNextHalving" in n), "no halving projection in v2");
  for (const gone of ["taoIssued", "emissionPerDayTao", "rootStakeTao", "subnetPoolsTao", "registrationQueue"]) assert.ok(!(gone in n), `${gone} is not cached (nothing shows it)`);
  assert.equal(n.subnetsUsed, 132);
  assert.equal(n.subnetLimit, 160);
  assert.equal(n.pruneRequiredNow, false);
  assert.equal(n.immunityBlocks, 432_000);
  assert.equal(n.chainToPrune, 40);
  assert.equal(n.deregCheck, "match");
  close(n.paidToSubnetsPerBlockTao, 0.5, 1e-6);
  close(n.oracleTaoUsd.usd, 182.617351458);
  assert.equal(JSON.parse(JSON.stringify(data)).subnets.length, 132, "JSON-safe (no bigints) for the Data Cache");
});

test("snapshot: subnet rows (SN51, SN64, SN4, SN40, SN57)", async () => {
  const { raw } = await recordedSnapshot();
  const { data } = buildBittensor(raw);
  const sn = (n) => data.subnets.find((s) => s.netuid === n);
  const s51 = sn(51);
  assert.equal(s51.name, "lium.io");
  assert.equal(s51.priceTao, 0.111034564, "rao per alpha / 1e9");
  close(s51.emaTao, 0.11234339117072523);
  close(s51.priceVsEma, 0.111034564 / 0.11234339117072523 - 1);
  close(s51.marketCapTao, 725_555.2107286617);
  close(s51.poolTao, 185_211.100209164);
  close(s51.emissionShare, 0.14304876631560753);
  assert.equal(s51.protectedDaysLeft, null);
  assert.equal(s51.started, true);
  assert.equal(s51.deregRank, 111);
  assert.equal(sn(64).name, "Chutes");
  close(sn(64).emissionShare, 0.07489265968325491);
  assert.equal(sn(4).name, "Targon");
  close(sn(4).marketCapTao, 354_977.83436572325);
  assert.equal(sn(40).deregRank, 1);
  assert.equal(sn(40).name, "Ralph");
  const s57 = sn(57);
  assert.equal(s57.name, "Roa");
  assert.equal(s57.priceVsEma, null, "EMA is 0 before the subnet starts");
  assert.equal(s57.started, false);
  assert.equal(s57.thinPool, true);
  close(s57.protectedDaysLeft, ((9_557_519 + 432_000 - 9_635_278) * BLOCK_SECONDS) / 86_400);
  assert.equal(s57.deregRank, null, "protected subnets are not on the line");
  assert.equal(sn(17).name, "404-GEN", "the on-chain em dash is shown as a hyphen");
  assert.equal(sn(110).emissionOn, false);
  assert.equal(sn(110).emissionShare, 0);
});

test("snapshot: the deregistration line is the chain's own, and the counts match DATA.md", async () => {
  const { raw } = await recordedSnapshot();
  const { data } = buildBittensor(raw);
  const line = data.subnets.filter((s) => s.deregRank !== null && s.deregRank <= 5).sort((a, b) => a.deregRank - b.deregRank);
  assert.deepEqual(line.map((s) => s.netuid), [40, 98, 123, 72, 55]);
  close(data.subnets.reduce((s, r) => s + r.emissionShare, 0), 1, 1e-12);
  assert.equal(data.subnets.filter((s) => s.protectedDaysLeft !== null).length, 21);
  assert.equal(data.subnets.filter((s) => !s.started).length, 4);
  assert.deepEqual(data.subnets.filter((s) => !s.emissionOn).map((s) => s.netuid).sort((a, b) => a - b), [82, 110]);
  assert.equal(data.subnets.filter((s) => s.emissionShare === 0).length, 29);
  assert.equal(data.subnets.filter((s) => s.thinPool).length, 21);
  assert.ok(data.subnets.every((s) => s.netuid !== 0), "root is not a subnet");
  const ranked = data.subnets.filter((s) => s.deregRank !== null).length;
  assert.equal(ranked, 132 - 21, "every unprotected subnet has a place");
});

// ---------- the RPC client: spacing, fallback, errors

test("rpc: POSTs are spaced at least gapMs apart", async () => {
  let t = 1_000;
  const waits = [];
  const rpc = createRpc({
    urls: [BT_RPC],
    post: replay(),
    gapMs: 1000,
    deadline: 1e12,
    now: () => t,
    sleep: async (ms) => {
      waits.push(ms);
      t += ms;
    },
  });
  await rpc.batch([["chain_getFinalizedHead", []]]);
  t += 300;
  await rpc.batch([["chain_getFinalizedHead", []]]);
  assert.deepEqual(waits, [700]);
  assert.equal(rpc.stats().posts, 2);
});

test("rpc: a busy entrypoint (429) is retried once on the lite node, which is then kept", async () => {
  const seen = [];
  const inner = replay();
  const post = async (url, body, timeout) => {
    seen.push(url);
    if (url === BT_RPC) return { status: 429, text: "" };
    return inner(url, body, timeout);
  };
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], post, gapMs: 0, deadline: Date.now() + 60_000 });
  await rpc.batch([["chain_getFinalizedHead", []]]);
  await rpc.batch([["chain_getFinalizedHead", []]]);
  assert.deepEqual(seen, [BT_RPC, BT_RPC_FALLBACK, BT_RPC_FALLBACK]);
  assert.equal(rpc.stats().url, BT_RPC_FALLBACK);
});

test("rpc: timeouts on both nodes fail; JSON-RPC errors are not retried; nothing is sent after the deadline", async () => {
  const timeout = async () => {
    throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
  };
  const both = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], post: timeout, gapMs: 0, deadline: Date.now() + 60_000 });
  await assert.rejects(both.batch([["chain_getFinalizedHead", []]]), ChainUnreachable);
  assert.equal(both.stats().posts, 2);

  let posts = 0;
  const err = async (url, body) => {
    posts++;
    return { status: 200, text: JSON.stringify(JSON.parse(body).map((c) => ({ id: c.id, error: { message: "State already discarded" } }))) };
  };
  await assert.rejects(createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], post: err, gapMs: 0, deadline: Date.now() + 60_000 }).batch([["x", []]]), ChainError);
  assert.equal(posts, 1);

  const late = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], post: replay(), gapMs: 0, deadline: Date.now() - 1 });
  await assert.rejects(late.batch([["chain_getFinalizedHead", []]]), /out of time/);
  assert.equal(late.stats().posts, 0);

  const html = createRpc({ urls: [BT_RPC], post: async () => ({ status: 200, text: "<html>" }), gapMs: 0, deadline: Date.now() + 60_000 });
  await assert.rejects(html.batch([["x", []]]), /not JSON/);
});

test("rpc: a node with no room (-32005, with HTTP 200) is as good as busy: the next node, then once more after a moment", async () => {
  const full = (body, some = () => true) => ({ status: 200, text: JSON.stringify(JSON.parse(body).map((c, i) => (some(i) ? { id: c.id, error: { code: -32005, message: "Upstream overloaded" } } : { id: c.id, result: i }))) });
  const ask = (answers, urls = [BT_RPC, BT_RPC_FALLBACK]) => {
    const seen = [];
    const waits = [];
    const post = async (url, body) => {
      seen.push(url);
      const a = answers[seen.length - 1];
      if (a === "429") return { status: 429, text: "" };
      return a ? full(body, a) : { status: 200, text: JSON.stringify(JSON.parse(body).map((c) => ({ id: c.id, result: "yes" }))) };
    };
    return { rpc: createRpc({ urls, post, gapMs: 0, deadline: Date.now() + 60_000, sleep: async (ms) => void waits.push(ms) }), seen, waits };
  };
  const all = () => true;
  const second = (i) => i === 1;
  // the first node is full: the other one answers, and is kept
  const a = ask([second]);
  assert.deepEqual(await a.rpc.batch([["x", []], ["y", []]]), ["yes", "yes"]);
  assert.deepEqual([a.seen, a.waits, a.rpc.stats().url], [[BT_RPC, BT_RPC_FALLBACK], [], BT_RPC_FALLBACK]);
  // both are: once more, a moment later
  const b = ask([all, all]);
  assert.deepEqual(await b.rpc.batch([["x", []]]), ["yes"]);
  assert.deepEqual([b.seen.length, b.waits], [3, [1500]]);
  // and no more than once: what did come is not thrown away
  const c = ask([all, all, second]);
  assert.deepEqual((await c.rpc.batchSettled([["x", []], ["y", []]])).map((r) => r.ok), [true, false]);
  assert.equal(c.seen.length, 3);
  const d = ask([second, "429"]);
  assert.deepEqual((await d.rpc.batchSettled([["x", []], ["y", []]])).map((r) => r.ok), [true, false]);
  // the archive stands alone, and has its own way of waiting
  const e = ask([all], ["https://archive"]);
  await assert.rejects(e.rpc.batch([["x", []]]), ChainError);
  assert.equal(e.seen.length, 1);
});

test("rpc: a runtime upgrade between the two reads fails this refresh instead of decoding with old codecs", async () => {
  resetBuilders();
  const inner = replay();
  const post = async (url, body, t) => {
    const res = await inner(url, body, t);
    const out = JSON.parse(res.text).map((x) => (x.result && x.result.specVersion === 497 && JSON.parse(body).find((c) => c.id === x.id).params.length ? { ...x, result: { ...x.result, specVersion: 498 } } : x));
    return { status: 200, text: JSON.stringify(out) };
  };
  await assert.rejects(readSnapshot(createRpc({ urls: [BT_RPC], post, gapMs: 0, deadline: Date.now() + 60_000 })), /runtime changed/);
});

// ---------- pure transforms on small hand-made snapshots

const T = (tao) => BigInt(Math.round(tao * RAO));
const fx = (x) => BigInt(Math.round(x * 2 ** 32)); // I96F32 bits
function dyn(netuid, o = {}) {
  return {
    netuid,
    subnet_name: [...Buffer.from(o.name ?? `Net ${netuid}`)],
    subnet_identity: o.identity === undefined ? undefined : { subnet_name: Buffer.from(o.identity) },
    tao_in: T(o.pool ?? 5000),
    alpha_in: T(o.alphaIn ?? 100_000),
    alpha_out: T(o.alphaOut ?? 50_000),
    tao_in_emission: T(o.emission ?? 0.01),
    moving_price: fx(o.ema ?? 0.01),
    network_registered_at: BigInt(o.registeredAt ?? 1_000),
  };
}
function snap(rows, o = {}) {
  const perSubnet = new Map(rows.map((r) => [r.netuid, { excessTao: 0n, firstEmissionBlock: 5n, emissionEnabled: true, ...(o.maps?.[r.netuid] ?? {}) }]));
  return {
    block: o.block ?? 1_000_000,
    specVersion: 497,
    timestamp: o.timestamp ?? 1_796_227_404_000n,
    dynamicInfo: [dyn(0, { pool: 5_000_000 }), undefined, ...rows],
    prices: rows.map((r) => ({ netuid: r.netuid, price: o.prices?.[r.netuid] ?? T(Number(r.moving_price) / 2 ** 32) })),
    toPrune: "toPrune" in o ? o.toPrune : undefined,
    blockEmission: 500_000_000n,
    totalIssuance: T(o.issued ?? 11_000_000),
    immunityPeriod: 432_000n,
    subnetLimit: o.limit ?? 160,
    cleanupQueue: o.cleanup ?? [],
    registrationQueue: [],
    taoUsd: o.taoUsd,
    perSubnet,
  };
}

test("units: rao, alpha prices and I96F32 moving prices", () => {
  assert.equal(fromRao(1_500_000_000n, "x"), 1.5);
  assert.equal(fromFixed(3n * 2n ** 31n, 32, "x"), 1.5);
  assert.equal(toBig(7, "x"), 7n);
  assert.throws(() => toBig("7", "x"), { name: "BadData" });
  assert.throws(() => toBig(1.5, "x"), { name: "BadData" });
  const { data } = buildBittensor(snap([dyn(1, { ema: 0.002, alphaIn: 1000, alphaOut: 3000 })], { prices: { 1: 2_500_000n } }));
  const r = data.subnets[0];
  assert.equal(r.priceTao, 0.0025);
  close(r.emaTao, 0.002, 1e-9);
  close(r.priceVsEma, 0.25, 1e-6);
  close(r.marketCapTao, 0.0025 * 4000);
});

test("emission share: TAO into the pool plus chain buybacks, over the total; none paid gives n/a", () => {
  const rows = [dyn(1, { emission: 0.3 }), dyn(2, { emission: 0.1 }), dyn(3, { emission: 0 })];
  const { data } = buildBittensor(snap(rows, { maps: { 2: { excessTao: T(0.1) } } }));
  const share = (n) => data.subnets.find((s) => s.netuid === n).emissionShare;
  close(share(1), 0.6);
  close(share(2), 0.4, 1e-12);
  assert.equal(share(3), 0);
  close(data.network.paidToSubnetsPerBlockTao, 0.5);
  const none = buildBittensor(snap([dyn(1, { emission: 0 })])).data;
  assert.equal(none.subnets[0].emissionShare, null);
});

test("protection: days left until registered + immunity, none at the boundary block", () => {
  assert.equal(protectionDaysLeft(1000, 1000, 432_000), 60);
  assert.equal(protectionDaysLeft(1000 + 432_000 - 1, 1000, 432_000), BLOCK_SECONDS / 86_400);
  assert.equal(protectionDaysLeft(1000 + 432_000, 1000, 432_000), null);
});

test("deregistration line: unprotected only, lowest EMA first, ties to the earliest registered, root never", () => {
  const block = 1_000_000;
  const rows = [
    dyn(1, { ema: 0.003, registeredAt: 10 }),
    dyn(2, { ema: 0.001, registeredAt: 500 }),
    dyn(3, { ema: 0.001, registeredAt: 200 }), // ties with SN2, registered earlier: first
    dyn(4, { ema: 0.0001, registeredAt: block - 10 }), // lowest, but protected
    dyn(5, { ema: 0.002, registeredAt: 30 }),
  ];
  const { data } = buildBittensor(snap(rows, { block, toPrune: 3 }));
  const rank = (n) => data.subnets.find((s) => s.netuid === n).deregRank;
  assert.deepEqual([rank(3), rank(2), rank(5), rank(1), rank(4)], [1, 2, 3, 4, null]);
  assert.equal(data.network.deregCheck, "match");
  assert.deepEqual(
    deregOrder([
      { netuid: 0, protectedDaysLeft: null, registeredAt: 0, emaBits: 0n },
      { netuid: 9, protectedDaysLeft: null, registeredAt: 5, emaBits: 1n },
    ]),
    [9],
  );
});

test("deregistration line: when the chain's own answer differs, no rank is shown at all", () => {
  const rows = [dyn(1, { ema: 0.003 }), dyn(2, { ema: 0.001 })];
  const { data } = buildBittensor(snap(rows, { toPrune: 1 }));
  assert.equal(data.network.deregCheck, "mismatch");
  assert.ok(data.subnets.every((s) => s.deregRank === null));
  const allProtected = buildBittensor(snap([dyn(1, { registeredAt: 999_999 })], { toPrune: undefined })).data;
  assert.equal(allProtected.network.deregCheck, "match", "no candidate on either side");
  assert.equal(allProtected.network.chainToPrune, null);
});

test("slots: pruning starts when used plus the cleanup queue reach the limit", () => {
  const rows = [dyn(1), dyn(2), dyn(3)];
  assert.equal(buildBittensor(snap(rows, { limit: 4 })).data.network.pruneRequiredNow, false);
  assert.equal(buildBittensor(snap(rows, { limit: 4, cleanup: [9] })).data.network.pruneRequiredNow, true);
  assert.equal(buildBittensor(snap(rows, { limit: 3 })).data.network.pruneRequiredNow, true);
});

test("flags: thin pool under 1,000 TAO, not started, emission off", () => {
  const rows = [dyn(1, { pool: THIN_POOL_TAO - 0.001 }), dyn(2, { pool: THIN_POOL_TAO }), dyn(3), dyn(4)];
  const { data } = buildBittensor(snap(rows, { maps: { 3: { firstEmissionBlock: undefined }, 4: { emissionEnabled: false } } }));
  const s = (n) => data.subnets.find((x) => x.netuid === n);
  assert.equal(s(1).thinPool, true);
  assert.equal(s(2).thinPool, false);
  assert.equal(s(3).started, false);
  assert.equal(s(1).started, true);
  assert.equal(s(4).emissionOn, false);
});

test("names: identity first, dashes mapped, control and bidi characters removed, 40 characters at most", () => {
  assert.equal(chainText([206, 164]), "\u03a4");
  assert.equal(chainText(Uint8Array.from([104, 105])), "hi");
  assert.equal(chainText({ asText: () => "x" }), "x");
  assert.equal(chainText(null), "");
  assert.equal(cleanName("404\u2014GEN"), "404-GEN");
  assert.equal(cleanName("a\u2013b"), "a-b");
  assert.equal(cleanName("\u202eevil\u202c  name\u0007\n"), "evil name");
  assert.equal(cleanName("zero\u200bwidth"), "zerowidth");
  const long = cleanName("x".repeat(80));
  assert.equal(Array.from(long).length, NAME_MAX);
  assert.ok(long.endsWith("\u2026"));
  const { data } = buildBittensor(snap([dyn(7, { name: "chain name", identity: "Identity Name" }), dyn(8, { name: "" })]));
  assert.equal(data.subnets[0].name, "Identity Name");
  assert.equal(data.subnets[1].name, "SN8");
});

test("TAO/USD: Hyperliquid's mark first, the chain's oracle only when recent and only as a fallback", () => {
  const fed = (age) => ({ accepted: T(180), feed: T(182.5), fed_at: BigInt(1_000_000 - age) });
  const ok = buildBittensor(snap([dyn(1)], { taoUsd: fed(14) })).data.network.oracleTaoUsd;
  assert.deepEqual(ok, { usd: 182.5, fedAtBlock: 1_000_000 - 14 });
  assert.equal(buildBittensor(snap([dyn(1)], { taoUsd: fed(ORACLE_MAX_AGE_BLOCKS + 1) })).data.network.oracleTaoUsd, null);
  assert.equal(buildBittensor(snap([dyn(1)])).data.network.oracleTaoUsd, null);
  assert.deepEqual(taoUsdFor(183.49, ok), { usd: 183.49, source: "hyperliquid" });
  assert.deepEqual(taoUsdFor(null, ok), { usd: 182.5, source: "oracle" });
  assert.equal(taoUsdFor(null, null), null);
});

test("v2: the deregistration watch lists ten; the first halving is a fixed fact; no net issuance or projection", () => {
  assert.equal(DEREG_WATCH, 10);
  assert.deepEqual(FIRST_HALVING, { block: 7_103_975, ts: 1765805484000 });
  assert.equal(new Date(FIRST_HALVING.ts).toISOString(), "2025-12-15T13:31:24.000Z");
  const anchors = JSON.parse(readFileSync(new URL("./fixtures/hub/bt-anchors-2026-12-02.json", import.meta.url), "utf8"));
  assert.equal(anchors.halving.block, FIRST_HALVING.block, "the archive search the constant came from");
  assert.equal(anchors.halving.ts, FIRST_HALVING.ts);
  for (const gone of ["buildNetIssuance", "halvingProjection", "nextHalving", "u64le"]) assert.ok(!(gone in bittensorModule), gone);
});

test("bad data: anything outside the known layout fails the panel instead of showing a guess", () => {
  const good = () => snap([dyn(1)]);
  const breaks = [
    (s) => (s.dynamicInfo = s.dynamicInfo.filter((d) => !d || d.netuid !== 0)),
    (s) => (s.dynamicInfo = [s.dynamicInfo[0]]),
    (s) => (s.dynamicInfo[2].moving_price = -1n),
    (s) => (s.dynamicInfo[2].tao_in = "5000"),
    (s) => s.dynamicInfo.push(dyn(1)),
    (s) => (s.totalIssuance = T(21_000_001)),
    (s) => (s.blockEmission = 0n),
    (s) => (s.timestamp = undefined),
    (s) => (s.prices = null),
    (s) => (s.block = 0),
  ];
  assert.doesNotThrow(() => buildBittensor(good()));
  breaks.forEach((f, i) => {
    const s = good();
    f(s);
    assert.throws(() => buildBittensor(s), { name: "BadData" }, `case ${i}`);
  });
});
