import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  BT_RPC, BT_RPC_FALLBACK, ChainError, ChainUnreachable, TOTAL_ISSUANCE_KEY, builderFromMetadata, createRpc, metadataBytes,
  readNetIssuance, readSnapshot, resetBuilders,
} from "../lib/hub/chain.ts";
import {
  BLOCK_SECONDS, NAME_MAX, ORACLE_MAX_AGE_BLOCKS, RAO, THIN_POOL_TAO, buildBittensor, buildNetIssuance, chainText, cleanName,
  deregOrder, fromFixed, fromRao, halvingProjection, nextHalving, protectionDaysLeft, taoUsdFor, toBig, u64le,
} from "../lib/hub/bittensor.ts";

// A real read of the chain (Dec 2, 2026, block 9,635,278, runtime spec 497): every JSON-RPC call the reader made and
// the node's answer, metadata included. Replayed below, so decoding is tested against the chain's own bytes.
const REC = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/bt-rpc.json.gz", import.meta.url))).toString("utf8"));
const answers = new Map(REC.entries.map(([method, params, result]) => [`${method} ${JSON.stringify(params)}`, result]));
const META_HEX = REC.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);

/** A fake POST that answers from the recording (and counts what was sent where). */
function replay(log = []) {
  return async (url, body) => {
    const calls = JSON.parse(body);
    log.push({ url, methods: calls.map((c) => c.method) });
    const out = calls.map((c) => {
      const key = `${c.method} ${JSON.stringify(c.params)}`;
      return answers.has(key)
        ? { jsonrpc: "2.0", id: c.id, result: answers.get(key) }
        : { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded: ${key.slice(0, 80)}` } };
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
  assert.equal(log[2].methods.length, 13);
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
  assert.deepEqual(raw.perSubnet.get(57), { excessTao: 0n, firstEmissionBlock: undefined, emissionEnabled: true });
  assert.equal(raw.perSubnet.get(110).emissionEnabled, false);
  assert.equal(raw.perSubnet.get(51).excessTao, 56_681_196n);
});

test("decode: the TotalIssuance key used on the archive node is the metadata's own", () => {
  const b = builderFromMetadata(META_HEX);
  assert.equal(b.buildStorage("SubtensorModule", "TotalIssuance").keys.enc(), TOTAL_ISSUANCE_KEY);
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
  close(n.taoIssued, 11_786_860.785286965);
  assert.equal(n.blockEmissionTao, 0.5);
  assert.equal(n.emissionPerDayTao, 3600);
  assert.equal(n.nextHalvingAt, 15_750_000);
  close(n.taoToNextHalving, 15_750_000 - 11_786_860.785286965);
  close(n.rootStakeTao, 5_601_839.320456887);
  close(n.subnetPoolsTao, data.subnets.reduce((s, r) => s + r.poolTao, 0));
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

test("net issuance: two TotalIssuance reads 7,200 blocks apart (archive node)", async () => {
  const head = "0x" + "ab".repeat(32);
  const earlier = "0x" + "cd".repeat(32);
  const le = (n) => "0x" + Buffer.from(BigInt.asUintN(64, n).toString(16).padStart(16, "0"), "hex").reverse().toString("hex");
  const table = {
    [`chain_getFinalizedHead []`]: head,
    [`chain_getHeader ["${head}"]`]: { number: "0x" + (9_635_278).toString(16) },
    [`state_getStorage ["${TOTAL_ISSUANCE_KEY}","${head}"]`]: le(11_786_860_785_286_965n),
    [`chain_getBlockHash [${9_635_278 - 7200}]`]: earlier,
    [`state_getStorage ["${TOTAL_ISSUANCE_KEY}","${earlier}"]`]: le(11_783_280_385_286_965n),
  };
  const post = async (url, body) => ({
    status: 200,
    text: JSON.stringify(JSON.parse(body).map((c) => ({ id: c.id, result: table[`${c.method} ${JSON.stringify(c.params)}`] ?? null }))),
  });
  const raw = await readNetIssuance(createRpc({ urls: ["https://archive.example"], post, gapMs: 0, deadline: Date.now() + 60_000 }));
  assert.equal(raw.earlierBlock, 9_635_278 - 7200);
  const net = buildNetIssuance(raw);
  close(net.netPerDayTao, 3580.4);
  assert.throws(() => buildNetIssuance({ ...raw, earlierIssuedRao: raw.issuedRao }), /out of range/);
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
  assert.equal(u64le("0x00e1f50500000000", "x"), 100_000_000n);
  assert.throws(() => u64le("0x00", "x"), { name: "BadData" });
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

test("halving: thresholds at 10.5M, 15.75M, 18.375M; the date is a projection at a daily rate", () => {
  assert.deepEqual(nextHalving(9_000_000), { threshold: 10_500_000, toGo: 1_500_000 });
  assert.equal(nextHalving(11_786_860).threshold, 15_750_000);
  assert.equal(nextHalving(15_750_000).threshold, 18_375_000);
  const from = Date.UTC(2026, 11, 2, 16, 3, 24);
  const at = halvingProjection(3_963_139, 3600, from);
  assert.equal(new Date(at).toISOString().slice(0, 7), "2029-12");
  assert.equal(halvingProjection(1, 0, from), null);
  assert.equal(halvingProjection(1, null, from), null);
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
