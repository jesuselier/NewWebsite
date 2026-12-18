// Block by block's detail (joinswarm.ai/burns, Dec 18, 2026, Jesus: "for the block by block would there be a way people
// can click on the block number and it takes them to the burn transaction?"; he chose "Show it on our page"):
// lib/hub/burnsBlock.ts (a block's pool tax by subnet from its parent's pools, the top 5 and the rest, the reads' cache,
// the Polkadot.js link) and the ledger's button, detail and link as the sources write them.
//
// Fixture: bt-block-burn-2026-12-18.json.gz, read from Bittensor finney (runtime 509) with plain JSON-RPC on the lite
// node on Dec 18, 2026 (head reads, no archive), blocks 9,751,229 and 9,751,230: for each, the parent block's
// liveKeys(netuids, "exact") at its hash (the browser's read), SubtensorModule.PendingPoolLiquidityTax raw at the block
// and at its parent (runtime 509 keeps each pool's per-block tax there and emits one PoolLiquidityTaxed summary per
// subnet when its epoch runs), the block's PoolLiquidityTaxed events (decoded with the runtime's metadata: netuid 1's
// epoch flushed at 9,751,229) and its TaoBurnedThisBlock. Captured by this stage's scratch capture3.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Twox128 } from "@polkadot-api/substrate-bindings";
import { BURNS_HTTP, BURNS_WSS, MAP, POOL_TAX_FLOOR, liveKeys, nextBlockTax, netuidOf, readLive, subnetKey, uintLE } from "../lib/hub/burnsLive.ts";
import {
  BlockReads,
  KEEP_BLOCKS,
  KEYS_PAGE,
  MICRO_RAO,
  POLKADOT_APPS,
  apportion,
  blockBurnOf,
  blockReadKeys,
  netuidsOfKeys,
  polkadotBlockUrl,
  readBlockBurn,
  shownOf,
  topOf,
} from "../lib/hub/burnsBlock.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const fx = JSON.parse(gunzipSync(readFileSync(new URL("fixtures/hub/bt-block-burn-2026-12-18.json.gz", import.meta.url))));
const COMP = "app/(swarm)/swarm/burns/_components/";
const NEW_FILES = [`${COMP}BlockDetail.tsx`, `${COMP}Ledger.tsx`, "lib/hub/burnsBlock.ts"];
const BIG0 = BigInt(0);
const abs = (x) => (x < BIG0 ? -x : x);
const hex = (u8) => `0x${Buffer.from(u8).toString("hex")}`;

/** NetworksAdded's keys of some netuids, as state_getKeysPaged gives them (the prefix and the u16, in key order). */
const addedKeys = (netuids) => [...netuids].sort((a, b) => (subnetKey("", a) < subnetKey("", b) ? -1 : 1)).map((n) => subnetKey(MAP.networksAdded, n));

/** A node for readBlockBurn from a fixture block: the parent's hash, its NetworksAdded keys and its exact answer. */
function nodeOf(blk, calls = [], keys = addedKeys(blk.netuids)) {
  return async (method, params) => {
    calls.push([method, params]);
    if (method === "chain_getBlockHash") return params[0] === blk.block - 1 ? blk.parentHash : null;
    if (method === "state_getKeysPaged") return params[3] === blk.parentHash && params[0] === MAP.networksAdded ? keys : [];
    if (method === "state_queryStorageAt") return params[1] === blk.parentHash ? blk.parentAnswer : [];
    throw new Error(method);
  };
}

/** PendingPoolLiquidityTax's value: (start_block u64, tao u64, alpha u64), little endian. */
const pendingOf = (v) => ({ start: Number(uintLE(`0x${v.slice(2, 18)}`)), tao: uintLE(`0x${v.slice(18, 34)}`), alpha: uintLE(`0x${v.slice(34, 50)}`) });

/** The chain's own tax of the block by netuid: the accumulator at the block less at its parent (a new slot: all of it). */
function chainTax(blk) {
  const at = new Map(blk.pendingAt.map(([n, v]) => [n, pendingOf(v)]));
  const before = new Map(blk.pendingParent.map(([n, v]) => [n, pendingOf(v)]));
  const out = new Map();
  for (const [n, p] of at) out.set(n, p.start === blk.block ? p.tao : p.tao - (before.get(n)?.tao ?? BIG0));
  return { out, at, before };
}

test("the fixture is what it says: runtime 509, two consecutive blocks, the browser's exact read at each parent, the chain's accumulator", () => {
  assert.equal(fx.v, 1);
  assert.equal(fx.blocks.length, 2);
  assert.equal(fx.blocks[1].block, fx.blocks[0].block + 1);
  for (const blk of fx.blocks) {
    assert.equal(blk.spec, 509);
    assert.ok(blk.netuids.includes(0) && blk.netuids.length > 100, `${blk.netuids.length} netuids`);
    // the parent read is exactly the browser's keys at the parent's hash
    const got = blk.parentAnswer[0].changes.map(([k]) => k.toLowerCase()).sort();
    assert.deepEqual(got, blockReadKeys(blk.netuids).map((k) => k.toLowerCase()).sort());
    assert.equal(blk.parentAnswer[0].block, blk.parentHash);
    assert.equal(readLive(blk.parentAnswer, blk.netuids).number, blk.block - 1);
    // PendingPoolLiquidityTax's prefix by the hashers: twox128("SubtensorModule") ++ twox128("PendingPoolLiquidityTax")
    assert.equal(blk.pendingPrefix, hex(Twox128(new TextEncoder().encode("SubtensorModule"))) + hex(Twox128(new TextEncoder().encode("PendingPoolLiquidityTax"))).slice(2));
  }
  assert.equal(fx.blocks[1].parentHash, fx.blocks[0].hash, "the second block's parent is the first");
});

test("a block's pool tax from its parent's pools matches the chain's own per-block tax to within 1 rao on every subnet", () => {
  for (const blk of fx.blocks) {
    const burn = blockBurnOf(readLive(blk.parentAnswer, blk.netuids), blk.block);
    assert.ok(burn, `${blk.block}`);
    assert.equal(burn.block, blk.block);
    assert.equal(burn.bps, 1800);
    const { out: chain } = chainTax(blk);
    assert.ok(chain.size >= 139, `${chain.size} taxed pools`);
    const mine = new Map(burn.by);
    assert.deepEqual([...mine.keys()].sort((a, b) => a - b), [...chain.keys()].filter((n) => chain.get(n) > BIG0).sort((a, b) => a - b), "the same taxed subnets");
    let worst = BIG0;
    let off = 0;
    for (const [n, rao] of chain) {
      const d = abs((mine.get(n) ?? BIG0) - rao);
      if (d > worst) worst = d;
      if (d > BIG0) off++;
      assert.ok(d <= BigInt(1), `block ${blk.block} netuid ${n}: ${mine.get(n)} against the chain's ${rao}`);
    }
    // the total: the sum of the subnets, within a rao a pool of the chain's and in practice within a couple
    const total = [...chain.values()].reduce((a, b) => a + b, BIG0);
    assert.equal(burn.tax, [...mine.values()].reduce((a, b) => a + b, BIG0));
    assert.ok(abs(burn.tax - total) <= BigInt(2), `${blk.block}: ${burn.tax} against ${total}`);
    assert.ok(off <= 2, `${blk.block}: ${off} subnets a rao off (${worst})`);
    // the block's other burns: what it burned less the tax, small and never below 0
    const thisBlock = BigInt(blk.thisBlock);
    assert.ok(thisBlock > burn.tax && thisBlock - burn.tax < BigInt(200_000_000), `${blk.block}: ${thisBlock} burned, ${burn.tax} tax`);
  }
});

test("the chain's PoolLiquidityTaxed summary: the epoch's accumulator at the parent, and this block's tax opens the next one", () => {
  const blk = fx.blocks[0];
  assert.ok(blk.taxed.length >= 1, "a flush in the first block");
  const { at, before } = chainTax(blk);
  const burn = blockBurnOf(readLive(blk.parentAnswer, blk.netuids), blk.block);
  const mine = new Map(burn.by);
  for (const [n, start, end, tao, alpha] of blk.taxed) {
    assert.equal(end, blk.block, `netuid ${n}: the event ends at its block`);
    const p = before.get(n);
    assert.ok(p, `netuid ${n} had a slot at the parent`);
    assert.equal(start, p.start);
    assert.equal(BigInt(tao), p.tao, `netuid ${n}: the event is the accumulated TAO`);
    assert.equal(BigInt(alpha), p.alpha);
    assert.ok(end - start >= 50 && end - start <= 400, `an epoch, ${end - start} blocks`);
    // the flush comes before the block's tax, so the block's tax is the new slot's first entry
    assert.equal(at.get(n).start, blk.block);
    assert.ok(abs(at.get(n).tao - mine.get(n)) <= BigInt(1), `netuid ${n}: the new slot ${at.get(n).tao} against ${mine.get(n)}`);
  }
  assert.deepEqual(fx.blocks[1].taxed, [], "no flush in the second");
});

test("root and the pools at or under the floor are never taxed; the order is largest first, then by netuid", () => {
  const blk = fx.blocks[1];
  const r = readLive(blk.parentAnswer, blk.netuids);
  const burn = blockBurnOf(r, blk.block);
  assert.ok(!burn.by.some(([n]) => n === 0), "no root");
  for (let i = 1; i < burn.by.length; i++) {
    const [a, b] = [burn.by[i - 1], burn.by[i]];
    assert.ok(a[1] > b[1] || (a[1] === b[1] && a[0] < b[0]), `order at ${i}`);
    assert.ok(b[1] > BIG0);
  }
  // a pool at the floor burns nothing and leaves the list; one just over is taxed (TAO side by the chain's rule)
  const pools = r.pools.map((p) => ({ ...p }));
  pools[0] = { ...pools[0], tao: POOL_TAX_FLOOR, taoIn: BIG0, excess: BIG0 };
  const at = blockBurnOf({ ...r, pools }, blk.block);
  assert.ok(!at.by.some(([n]) => n === pools[0].netuid), "at the floor: not taxed");
  assert.equal(at.by.length, burn.by.length - 1);
  // the same rule as the page's own model (nextBlockTax at 2: after the block's emission and chain buys)
  assert.equal(burn.tax, nextBlockTax({ bps: r.bps, pools: r.pools }, 2).total);
  // root is never counted, even when a read hands it a pool (as the largest of them all)
  const big = pools.reduce((m, p) => (p.tao > m.tao ? p : m), pools[0]);
  const withRoot = blockBurnOf({ ...r, pools: [{ ...big, netuid: 0, tao: big.tao * BigInt(10), alpha: big.alpha * BigInt(10) }, ...r.pools] }, blk.block);
  assert.ok(!withRoot.by.some(([n]) => n === 0), "no root");
  assert.deepEqual(withRoot, burn);
});

test("blockBurnOf: only the parent's exact read, never a pools-only read or another block's", () => {
  const blk = fx.blocks[0];
  const r = readLive(blk.parentAnswer, blk.netuids);
  assert.equal(blockBurnOf(r, blk.block + 1), null, "not the parent");
  assert.equal(blockBurnOf(r, blk.block - 1), null);
  assert.equal(blockBurnOf(null, blk.block), null);
  assert.equal(blockBurnOf({ ...r, pools: [] }, blk.block), null);
  assert.equal(blockBurnOf({ ...r, pools: r.pools.map((p) => ({ ...p, alpha: null })) }, blk.block), null, "SubnetTAO alone is not exact");
  // a pools-only read (the page's newest pools) is off by up to 5 rao a pool, which is why the detail reads the exact keys
  const pr = readLive(blk.parentAnswer, blk.netuids);
  const poolsOnly = nextBlockTax({ bps: pr.bps, pools: pr.pools.map((p) => ({ ...p, alpha: null })) }, false);
  const { out: chain } = chainTax(blk);
  const worst = poolsOnly.by.reduce((w, [n, v]) => (abs(v - (chain.get(n) ?? BIG0)) > w ? abs(v - (chain.get(n) ?? BIG0)) : w), BIG0);
  assert.ok(worst > BigInt(1), `pools-only worst ${worst}`);
});

test("topOf: the first five and the rest, which add up to the block's tax", () => {
  const blk = fx.blocks[1];
  const burn = blockBurnOf(readLive(blk.parentAnswer, blk.netuids), blk.block);
  const t = topOf(burn.by, 5);
  assert.equal(t.top.length, 5);
  assert.deepEqual(t.top, burn.by.slice(0, 5));
  assert.equal(t.more, burn.by.length - 5);
  assert.equal(t.top.reduce((a, [, r]) => a + r, BIG0) + t.moreRao, burn.tax);
  // the real block: SN64 first, then SN51, SN4, SN8 and SN120 (as read on Dec 18, 2026)
  assert.deepEqual(t.top.map(([n]) => n), [64, 51, 4, 8, 120]);
  assert.equal(t.more, 135);
  // edges: more than there are, none, a fraction
  assert.deepEqual(topOf(burn.by, 500), { top: burn.by, more: 0, moreRao: BIG0 });
  const none = topOf(burn.by, 0);
  assert.equal(none.top.length, 0);
  assert.equal(none.moreRao, burn.tax);
  assert.equal(topOf(burn.by, 2.7).top.length, 2);
  assert.deepEqual(topOf([], 5), { top: [], more: 0, moreRao: BIG0 });
  // ties: by netuid
  const tie = topOf([[9, BigInt(5)], [3, BigInt(5)]].sort((a, b) => (a[1] === b[1] ? a[0] - b[0] : 0)), 1);
  assert.deepEqual(tie.top, [[3, BigInt(5)]]);
});

test("the shown numbers add up at the shown precision: five subnets and the rest to the pool tax, the rest's table to its line", () => {
  const half = MICRO_RAO / BigInt(2);
  for (const blk of fx.blocks) {
    const burn = blockBurnOf(readLive(blk.parentAnswer, blk.netuids), blk.block);
    const t = topOf(burn.by, 5);
    const sh = shownOf(burn, 5);
    // the pool tax: the block's total rounded half up at the 6th place
    assert.equal(sh.tax, (burn.tax + half) / MICRO_RAO);
    // the six shown parts add up to it exactly, and the rest's table to the rest's line
    assert.equal(sh.top.reduce((a, [, u]) => a + u, BIG0) + sh.moreUnits, sh.tax);
    assert.equal(sh.rest.reduce((a, [, u]) => a + u, BIG0), sh.moreUnits);
    assert.deepEqual(sh.top.map(([n]) => n), t.top.map(([n]) => n));
    assert.equal(sh.more, t.more);
    assert.deepEqual(sh.rest.map(([n]) => n), burn.by.slice(5).map(([n]) => n));
    // each part within one unit (0.000001 τ) of its exact value: its floor or one more
    const within = (u, rao) => assert.ok(u * MICRO_RAO <= rao + MICRO_RAO - BigInt(1) && u * MICRO_RAO + MICRO_RAO > rao, `${u} for ${rao}`);
    sh.top.forEach(([, u], i) => within(u, t.top[i][1]));
    within(sh.moreUnits, t.moreRao);
    sh.rest.forEach(([, u], i) => within(u, burn.by[5 + i][1]));
    // as text at 6 places, the way the detail writes them: equal
    const six = (u) => Number(u) / 1e6;
    const sum = [...sh.top.map(([, u]) => six(u)), six(sh.moreUnits)].reduce((a, b) => a + b, 0);
    assert.equal(sum.toFixed(6), six(sh.tax).toFixed(6));
    // and the row's 4 places agree with the pool tax
    assert.equal((Number(burn.tax) / 1e9).toFixed(4), six(sh.tax).toFixed(4));
  }
});

test("apportion: the parts add up to the rounded total, each its floor or one more, the largest remainders first", () => {
  const u = MICRO_RAO;
  const R = (...xs) => xs.map((x) => BigInt(x));
  // rounded alone, 13,580,500 + 13,163,500 rao would show 0.013581 + 0.013164 = 0.026745 against a total of 0.026744
  assert.deepEqual(apportion(R(13_580_500, 13_163_500), u), { total: BigInt(26_744), parts: R(13_581, 13_163) });
  // the larger remainder takes the unit; a tie goes to the earlier part
  assert.deepEqual(apportion(R(1_400, 1_700, 1_400), u), { total: BigInt(5), parts: R(2, 2, 1) });
  assert.deepEqual(apportion(R(1_500, 1_500), u), { total: BigInt(3), parts: R(2, 1) });
  // exact parts stay as they are; nothing, nothing
  assert.deepEqual(apportion(R(2_000, 3_000), u), { total: BigInt(5), parts: R(2, 3) });
  assert.deepEqual(apportion([], u), { total: BIG0, parts: [] });
  // a given total: the floor or the ceiling of the sum
  assert.deepEqual(apportion(R(1_400, 1_700, 1_400), u, BigInt(4)), { total: BigInt(4), parts: R(1, 2, 1) });
  assert.deepEqual(apportion(R(1_400, 1_700, 1_400), u, BigInt(5)), { total: BigInt(5), parts: R(2, 2, 1) });
  // a total out of reach: each part on its own
  assert.deepEqual(apportion(R(1_400, 1_700), u, BigInt(9)), { total: BigInt(3), parts: R(1, 2) });
  // many small parts (the rest's table): within a unit each, and to the total
  const parts = Array.from({ length: 135 }, (_, i) => BigInt(1_000 + ((i * 7919) % 997)));
  const sum = parts.reduce((a, b) => a + b, BIG0);
  for (const total of [sum / u, sum / u + BigInt(1)]) {
    const a = apportion(parts, u, total);
    assert.equal(a.parts.reduce((x, y) => x + y, BIG0), total);
    a.parts.forEach((p, i) => assert.ok(p === parts[i] / u || p === parts[i] / u + BigInt(1)));
  }
});

test("polkadotBlockUrl: Polkadot.js Apps on the page's own public node, at the block, a link", () => {
  assert.equal(POLKADOT_APPS, "https://polkadot.js.org/apps/");
  assert.equal(polkadotBlockUrl(9751229), "https://polkadot.js.org/apps/?rpc=wss%3A%2F%2Fentrypoint-finney.opentensor.ai%3A443#/explorer/query/9751229");
  assert.equal(polkadotBlockUrl(9751229.9), polkadotBlockUrl(9751229));
  const u = new URL(polkadotBlockUrl(1));
  assert.equal(u.host, "polkadot.js.org");
  assert.equal(u.searchParams.get("rpc"), BURNS_WSS);
  assert.equal(u.hash, "#/explorer/query/1");
});

test("readBlockBurn: the parent's hash, its subnets, then one exact read at it, from the page's own node; single calls, never a batch", async () => {
  for (const blk of fx.blocks) {
    const calls = [];
    const burn = await readBlockBurn(nodeOf(blk, calls), blk.block);
    assert.deepEqual(burn, blockBurnOf(readLive(blk.parentAnswer, blk.netuids), blk.block));
    assert.deepEqual(calls.map(([m]) => m), ["chain_getBlockHash", "state_getKeysPaged", "state_queryStorageAt"]);
    assert.deepEqual(calls[0][1], [blk.block - 1]);
    assert.deepEqual(calls[1][1], [MAP.networksAdded, KEYS_PAGE, null, blk.parentHash]);
    const subnets = blk.netuids.filter((n) => n !== 0).sort((a, b) => a - b);
    assert.deepEqual(calls[2][1], [liveKeys(subnets, "exact"), blk.parentHash]);
    assert.equal(calls[2][1][0].length, 6 + 5 * subnets.length, "6 values and 5 a non-root subnet");
  }
  // failures throw: no hash, no subnets, a pruned state (the node's error), a read of another block, no block
  const blk = fx.blocks[0];
  await assert.rejects(readBlockBurn(async () => null, blk.block));
  await assert.rejects(readBlockBurn(nodeOf(blk, [], []), blk.block), /no subnets/);
  await assert.rejects(readBlockBurn(nodeOf(blk, [], [MAP.networksAdded + "0000"]), blk.block), /no subnets/, "root alone");
  await assert.rejects(readBlockBurn(nodeOf(blk, [], ["0x1234"]), blk.block), /no subnets/, "a key of another map");
  await assert.rejects(readBlockBurn(async (m) => (m === "chain_getBlockHash" ? blk.parentHash : m === "state_getKeysPaged" ? addedKeys(blk.netuids) : Promise.reject(new Error("State already discarded"))), blk.block));
  await assert.rejects(readBlockBurn(nodeOf(blk), blk.block + 1));
  await assert.rejects(readBlockBurn(nodeOf(blk), 0));
  // the browser's HTTP node is the page's own (lib/hub/burnsLive.ts), and the detail asks nowhere else
  assert.equal(BURNS_HTTP, "https://lite.chain.opentensor.ai:443");
  const detail = read(`${COMP}BlockDetail.tsx`);
  assert.match(detail, /await fetch\(BURNS_HTTP, \{/);
  assert.match(detail, /credentials: "omit",\s*referrerPolicy: "no-referrer",/);
  assert.equal((detail.match(/fetch\(/g) || []).length, 1);
  for (const [, host] of detail.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)) assert.fail(`BlockDetail names ${host}`);
});

test("a subnet registered after the page's render is counted: the subnets come from the block's parent, not the page", async () => {
  const blk = fx.blocks[1];
  const newest = Math.max(...blk.netuids);
  const full = blockBurnOf(readLive(blk.parentAnswer, blk.netuids), blk.block);
  assert.ok(full.by.some(([n]) => n === newest), `SN${newest} is taxed in the fixture`);
  // the read takes no list from the page (the server's, up to a day old): it asks the parent's own and counts the newest
  const calls = [];
  const burn = await readBlockBurn(nodeOf(blk, calls), blk.block);
  assert.ok(burn.by.some(([n]) => n === newest));
  assert.ok(calls[2][1][0].includes(subnetKey(MAP.subnetTao, newest)));
  assert.deepEqual(burn, full);
  // a netuid in the list with no pool in the answer (dissolved, or not yet seeded) is left out, not an error
  const more = await readBlockBurn(nodeOf(blk, [], addedKeys([...blk.netuids, newest + 1])), blk.block);
  assert.deepEqual(more, full);
  // a full page asks the next one from its last key, one call at a time
  const pageCalls = [];
  const many = Array.from({ length: KEYS_PAGE }, (_, i) => subnetKey(MAP.networksAdded, i));
  const paged = async (m, p) => {
    pageCalls.push([m, p]);
    if (m === "chain_getBlockHash") return blk.parentHash;
    if (m === "state_getKeysPaged") return p[2] === null ? many : addedKeys([KEYS_PAGE + 1]);
    return blk.parentAnswer;
  };
  await readBlockBurn(paged, blk.block);
  assert.deepEqual(pageCalls.map(([m]) => m), ["chain_getBlockHash", "state_getKeysPaged", "state_getKeysPaged", "state_queryStorageAt"]);
  assert.equal(pageCalls[2][1][2], many[KEYS_PAGE - 1]);
  assert.ok(pageCalls[3][1][0].includes(subnetKey(MAP.subnetTao, KEYS_PAGE + 1)));
  // netuidsOfKeys: NetworksAdded's keys only
  assert.deepEqual(netuidsOfKeys(addedKeys([0, 1, 140])), [0, 1, 140]);
  assert.equal(netuidsOfKeys(null), null);
  assert.equal(netuidsOfKeys([subnetKey(MAP.subnetTao, 3)]), null);
  assert.deepEqual(netuidsOfKeys([]), []);
  // the detail passes no list of its own: each read is the block's
  const detail = read(`${COMP}BlockDetail.tsx`);
  assert.match(detail, /new BlockReads\(\(block\) => readBlockBurn\(httpRpc, block\)\)/);
  assert.match(read(`${COMP}Ledger.tsx`), /const reads = useBlockReads\(\);/);
});

test("BlockReads: each block read once and kept, one read in flight, a failure kept until Retry, an old block never asked", async () => {
  const blk = fx.blocks[0];
  const burnOf = (b) => ({ block: b, bps: 1800, tax: BigInt(b), by: [] });
  const pending = [];
  const reads = new BlockReads((b) => new Promise((res, rej) => pending.push({ b, res, rej })));
  let changes = 0;
  const off = reads.subscribe(() => changes++);
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const now = blk.block + 3;
  // nothing asked before a row opens
  assert.equal(reads.asked, 0);
  assert.deepEqual(reads.view(blk.block), { kind: "wait" });
  reads.open(blk.block, now);
  assert.equal(reads.asked, 1);
  // a second block opened while the first is out waits (one in flight)
  reads.open(blk.block + 1, now);
  assert.equal(reads.asked, 1);
  assert.deepEqual(reads.view(blk.block + 1), { kind: "wait" });
  pending.shift().res(burnOf(blk.block));
  await settle();
  // the first is kept; the open one is asked next
  assert.deepEqual(reads.view(blk.block), { kind: "ok", burn: burnOf(blk.block) });
  assert.equal(reads.burnOf(blk.block).tax, BigInt(blk.block));
  assert.equal(reads.asked, 2);
  assert.equal(pending[0].b, blk.block + 1);
  pending.shift().rej(new Error("HTTP 503"));
  await settle();
  assert.deepEqual(reads.view(blk.block + 1), { kind: "fail", retry: true });
  // never asked again: a kept block, or a failed one until Retry
  reads.open(blk.block, now);
  reads.open(blk.block + 1, now);
  assert.equal(reads.asked, 2);
  reads.retry(blk.block + 1, now);
  assert.equal(reads.asked, 3);
  assert.deepEqual(reads.view(blk.block + 1), { kind: "wait" });
  pending.shift().res(burnOf(blk.block + 1));
  await settle();
  assert.equal(reads.view(blk.block + 1).kind, "ok");
  // closed while out: it lands and is kept, and nothing else is asked
  reads.open(blk.block + 2, now);
  reads.close();
  pending.shift().res(burnOf(blk.block + 2));
  await settle();
  assert.equal(reads.view(blk.block + 2).kind, "ok");
  assert.equal(reads.asked, 4);
  // a block older than the nodes keep: never asked, the link alone, no Retry
  reads.open(blk.block - KEEP_BLOCKS - 1, blk.block);
  assert.equal(reads.asked, 4);
  assert.deepEqual(reads.view(blk.block - KEEP_BLOCKS - 1), { kind: "fail", retry: false });
  reads.retry(blk.block - KEEP_BLOCKS - 1, blk.block);
  assert.equal(reads.asked, 4);
  // just inside: asked
  reads.open(blk.block - KEEP_BLOCKS, blk.block);
  assert.equal(reads.asked, 5);
  assert.ok(changes >= 5 && reads.version() === changes, `${changes} changes`);
  off();
  assert.ok(KEEP_BLOCKS >= 100 && KEEP_BLOCKS <= 256, "inside what every public node keeps (one keeps about 256 blocks, Dec 18, 2026)");
});

test("the ledger's block number: a button with aria-expanded and aria-controls on its detail's row, one open at a time", () => {
  const src = read(`${COMP}Ledger.tsx`);
  assert.match(src, /<button type="button" className="lg-b js-only" data-block=\{b\.block\} aria-expanded=\{isOpen\} aria-controls=\{id\} onClick=\{\(\) => toggle\(b\.block\)\}>/);
  assert.match(src, /const id = `lg-d-\$\{b\.block\}`;/);
  assert.match(src, /<tr key=\{`d\$\{b\.block\}`\} id=\{id\} className=\{`lg-det\$\{x\}`\} hidden=\{!isOpen\}>/);
  assert.match(src, /<span className="sr-only">Block <\/span>\s*\{blockText\(b\.block\)\}\s*<i className="lg-chev" aria-hidden="true" \/>/);
  // one open: a single open block number in state; Escape closes; the row taps the same
  assert.match(src, /const \[open, setOpen\] = useState<number \| null>\(null\);/);
  assert.match(src, /if \(e\.key !== "Escape" \|\| open === null\) return;/);
  assert.match(src, /onKeyDown=\{onKey\}/);
  assert.match(src, /onClick=\{\(e\) => onRow\(e, b\.block\)\}/);
  // the reader's place: the rows held while open, the count of newer blocks, the newest on close
  assert.match(src, /const rows = \(held \?\? ledger\)\.slice\(0, SLOTS\);/);
  assert.match(src, /setHeld\(rows\);/);
  assert.match(src, /const pending = held && held\.length \? Math\.max\(0, newest - held\[0\]\.block\) : 0;/);
  // without JavaScript: the head's block number links to the block, in a new tab
  assert.match(src, /<a className="lg-a no-js" href=\{polkadotBlockUrl\(b\.block\)\} target="_blank" rel="noopener">\s*\{blockText\(b\.block\)\}\s*<span className="sr-only"> in Polkadot\.js \(opens in a new tab\)<\/span>/);
  // tap targets: the button and the rows 44 px, the phone's hidden rows by class (a detail row in between)
  const css = read(`${COMP}burns.css`);
  assert.match(css, /\.lg > tbody > \.lg-row > :is\(th, td\) \{ height: 44px; \}/);
  assert.match(css, /\.lg-b \{[^}]*min-height: 44px;/);
  assert.match(css, /\.lg-b:focus-visible \{ outline: 2px solid var\(--swarm-text\); outline-offset: 2px; \}/);
  assert.match(css, /@media \(max-width: 640px\) \{ \.lg > tbody > \.lg-x \{ display: none; \} \}/);
  assert.doesNotMatch(css, /nth-child\(n\+5\)/);
  // the detail's row is hidden by its attribute: no rule sets its display
  assert.doesNotMatch(css, /\.lg-det[^{]*\{[^}]*display:/);
});

test("the detail: labels and numbers, the Polkadot.js link in a new tab, Retry and +N new as buttons, no gold", async () => {
  const src = read(`${COMP}BlockDetail.tsx`);
  assert.match(src, /<a className=\{className\} href=\{polkadotBlockUrl\(block\)\} target="_blank" rel="noopener">\s*Full block in Polkadot\.js<span className="sr-only"> \(opens in a new tab\)<\/span>/);
  assert.match(src, /<PolkadotLink block=\{b\.block\} className="btn-out lg-pj" \/>/);
  assert.match(src, /export const TOP = 5;/);
  assert.match(src, /<ScreenerLogo netuid=\{netuid\} name=\{name \|\| `SN\$\{netuid\}`\} logo=\{nm && nm\.logoV \? nm\.logoV : null\} \/>/);
  assert.match(src, /<span className="sn-id">SN\{netuid\}<\/span>/);
  // τ to 6 places from shownOf's units (the parts add up to the shown total); the row's 4 when the block was not read
  assert.match(src, /\{six\(units\)\}/);
  assert.match(src, /const parts = burn \? shownOf\(burn, TOP\) : null;/);
  assert.match(src, /const taxText = parts \? six\(parts\.tax\) : tau4\(taoOf\(tax\)\);/);
  assert.doesNotMatch(src, /tau\(taoOf\(/, "no 6 place amount from a model");
  // the +N new button keeps its box at 0 (hidden, not removed), so a block arriving moves nothing
  assert.match(src, /className=\{pending > 0 \? "btn-out lg-q" : "btn-out lg-q lg-q-off"\}/);
  assert.match(read(`${COMP}burns.css`), /\.lg-q-off \{ visibility: hidden; \}/);
  // shown text: labels only, under 6 words, no sentence (the How's lines are the sentences)
  const { default: ts } = await import("typescript");
  const shown = [];
  for (const f of [`${COMP}BlockDetail.tsx`, `${COMP}Ledger.tsx`]) {
    const sf = ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n) => {
      if (ts.isJsxText(n) && n.text.trim()) {
        const t = n.text.trim().replace(/\s+/g, " ");
        const el = n.parent && ts.isJsxElement(n.parent) ? n.parent.openingElement : null;
        const srOnly = el && el.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === "className" && a.initializer && ts.isStringLiteral(a.initializer) && a.initializer.text === "sr-only");
        // screen reader words (the link's "(opens in a new tab)", the captions) are read, not shown
        // (the ledger's own caption is the table's as it was)
        if (f.endsWith("Ledger.tsx") && t.startsWith("The newest blocks:")) assert.ok(srOnly);
        else if (srOnly) assert.ok(t.split(/\s+/).length <= 8, `${f}: ${t}`);
        else shown.push(t);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  for (const t of ["Pool tax τ", "Other τ", "Full block in Polkadot.js", "Retry", "Block by block"]) assert.ok(shown.includes(t), t);
  for (const t of shown) {
    assert.doesNotMatch(t, /[.!?]$/, `a sentence: ${t}`);
    assert.ok(t.split(/\s+/).filter(Boolean).length < 6, `too long for a label: ${t}`);
  }
  // no gold in the ledger or the detail
  const css = read(`${COMP}burns.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  const block = css.slice(css.indexOf(".lg {"), css.indexOf(".dc {"));
  assert.ok(block.includes(".lg-d {") && block.includes(".lg-sr {"), "the ledger's and the detail's rules");
  assert.doesNotMatch(block, /gold|#F5C542|#D99A1E|#FFF7CF/i);
  for (const f of NEW_FILES) assert.doesNotMatch(read(f), /gold|#F5C542/i, f);
});

test("the new files: no excluded source, no dash or zero width character, no n/a, no cadence or banned word in their text", async () => {
  const BANNED = /locked in|forever|for life|lifetime|coming soon/i;
  // the two excluded sources, spelled so this file never names them (hub-guards' rule holds here too)
  const EXCLUDED = new RegExp(["tao" + "stats", "tao" + "\\.app"].join("|"), "i");
  const CADENCE = [
    /\b(?:every|hourly|daily|live|real-time|updated|refresh(?:es|ed)?|minutes?|seconds?)\b/i,
    /\b\d+\s*(?:s|sec|min|h)\b/i,
    /\bevery\s+(?:new\s+)?block\b/i,
  ];
  const { default: ts } = await import("typescript");
  for (const f of [...NEW_FILES, `${COMP}burns.css`, "tests/hub-burns-block.test.mjs"]) {
    const text = read(f);
    assert.doesNotMatch(text, EXCLUDED, `${f}: an excluded source`);
    assert.doesNotMatch(text, /[\u2013\u2014\u200B-\u200D\u2060\uFEFF]/, `${f}: a dash or a zero width character`);
    assert.doesNotMatch(text, new RegExp("martinez" + "access", "i"), f);
  }
  for (const f of NEW_FILES) {
    assert.doesNotMatch(read(f), /\bn\/a\b/i, f);
    const sf = ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, f.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const bad = [];
    const visit = (n) => {
      let text = null;
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)) text = n.text;
      else if (ts.isTemplateExpression(n)) text = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join("X");
      if (text && text.trim() && (CADENCE.some((re) => re.test(text)) || BANNED.test(text))) bad.push(text.trim());
      ts.forEachChild(n, visit);
    };
    visit(sf);
    assert.deepEqual(bad, [], f);
  }
});

test("the netuid of a PendingPoolLiquidityTax key and of the parent read's keys: the last two bytes (Identity u16)", () => {
  const blk = fx.blocks[0];
  for (const [n] of blk.pendingAt) assert.ok(blk.netuids.includes(n) && n !== 0);
  const keys = blockReadKeys(blk.netuids);
  assert.ok(keys.slice(6).every((k) => blk.netuids.includes(netuidOf(k))));
});
