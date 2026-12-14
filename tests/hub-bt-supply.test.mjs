// Chain track B3 and B6 (Dec 14, 2026): the day-block entries behind Supply and halving and Stake flow's 30D and 90D
// (lib/hub/supply.ts, lib/hub/bittensorReader.ts readNetAt, lib/hub/sources.ts hub-bt-net-day-v1). Fixtures, all from
// the archive node on Dec 14, 2026 (probes P2 and P3): bt-net-days-2026-12-14.json.gz (the network keys at every
// monthly block, the 30D day block and the head), bt-flow-days-2026-12-14.json.gz (31 day blocks of per-subnet counters
// and the 30 pairs checked by the probe) and bt-net-day-9720000.json.gz (one block's raw answers, replayed through the
// real reader with the spec 502 codecs of the extended snapshot fixture).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { HistoricalBudget, builderFromMetadata, createRpc, historicalBudgetAt, isHistoricalBudget } from "../lib/hub/chain.ts";
import { NET_SUBNET_ITEMS, readNetAt } from "../lib/hub/bittensorReader.ts";
import { historyBlocks } from "../lib/hub/btHistory.ts";
import {
  FLOW_FROM_BLOCK,
  FLOWS_FROM_TS,
  MONTHLY_FROM,
  NET_NETUIDS,
  ROOT_GAP_TAO,
  basketChange,
  dayBlocksAfter,
  dayPair,
  daysBetween,
  flowWindow,
  fullDate,
  mintedBetween,
  netDayOf,
  netIssued,
  netPlan,
  nextHalving,
  nextThreshold,
  rootShareAt,
  supplyPoints,
  supplySteps,
  tao,
} from "../lib/hub/supply.ts";
import { SNAP_V3 } from "./hub-bt-fixtures.mjs";

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const NET = gz("bt-net-days-2026-12-14.json.gz");
const FLOW = gz("bt-flow-days-2026-12-14.json.gz");
const ONE = gz("bt-net-day-9720000.json.gz");
const B = builderFromMetadata(SNAP_V3.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2]);

/** The P2 rows as cached entries (network keys only). */
const netDays = () =>
  NET.rows.map((r) => ({
    block: r.block,
    ts: r.ts,
    issued: r.issued,
    stake: r.stake,
    root: r.root,
    beta: r.betaIndex ? { bits: r.betaIndex.stake_level, block: Number(r.betaIndex.block) } : null,
    spec: r.spec,
  }));
/** The P3 day blocks as cached entries (per-subnet counters; root's pool as the network key too). */
const flowDays = () =>
  FLOW.blocks.map((b) => {
    const root = b.rows.find((r) => r[0] === 0);
    return {
      block: b.block,
      ts: b.ts,
      issued: "1",
      stake: null,
      root: root ? root[4] : null,
      beta: null,
      spec: b.spec,
      subnets: b.rows.map((r) => [r[0], r[1] === null ? null : Number(r[1]), r[2], r[3], r[4]]),
    };
  });
const HEAD = NET.rows.find((r) => r.roles.includes("head"));
const NOW = { block: HEAD.block, ts: HEAD.ts, issuedTao: tao(HEAD.issued) };

/** An archive stand-in answering the recorded block 9,720,000; `patch(key)` may replace a value (undefined keeps it). */
function oneBlock({ patch, refuse, log = [] } = {}) {
  const values = new Map(ONE.changes.map(([k, v]) => [k.toLowerCase(), v]));
  values.set(B.buildStorage("SubtensorModule", "TotalIssuance").keys.enc().toLowerCase(), ONE.net.issued);
  values.set(B.buildStorage("SubtensorModule", "TotalStake").keys.enc().toLowerCase(), ONE.net.stake);
  values.set(B.buildStorage("SubtensorModule", "BetaIndexSnapshot").keys.enc().toLowerCase(), ONE.net.beta);
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => [c.method, c.method === "state_queryStorageAt" ? c.params[0].length : c.params[0]]));
    const out = calls.map((c) => {
      const ok = (result) => ({ jsonrpc: "2.0", id: c.id, result });
      if (c.method === "chain_getBlockHash") return ok(c.params[0].map((b) => (b === ONE.block ? ONE.hash : null)));
      if (c.method === "state_queryStorageAt") {
        if (refuse) return { jsonrpc: "2.0", id: c.id, error: { code: -32004, message: "Historical work rate limit exceeded", data: { budget: "historical_references" } } };
        const changes = c.params[0].flatMap((k) => {
          let v = values.has(k) ? values.get(k) : null;
          if (patch) {
            const p = patch(k, v);
            if (p === "drop") return [];
            if (p !== undefined) v = p;
          }
          return [[k, v]];
        });
        return ok([{ block: c.params[1], changes }]);
      }
      return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded ${c.method}` } };
    });
    return { status: 200, text: JSON.stringify(out) };
  };
  return createRpc({ urls: ["https://archive.example"], post, gapMs: 0, deadline: Date.now() + 30_000 });
}

test("net day: one block's network and per-subnet keys in one state_queryStorageAt, decoded to the rao (block 9,720,000)", async () => {
  const log = [];
  const raw = await readNetAt(oneBlock({ log }), B, ONE.block, NET_NETUIDS);
  // two POSTs: the hash, then every key in one call (one historical block for the archive's budget)
  assert.deepEqual(log, [[["chain_getBlockHash", [ONE.block]]], [["state_queryStorageAt", 6 + 161 * 4 - 1]]]);
  const d = netDayOf(raw);
  assert.equal(d.block, 9_720_000);
  assert.equal(d.ts, ONE.expected.ts);
  assert.equal(d.issued, ONE.expected.issued);
  assert.equal(d.stake, ONE.expected.stake);
  assert.equal(d.root, ONE.expected.root);
  assert.deepEqual(d.beta, { bits: ONE.expected.betaStakeLevel, block: Number(ONE.expected.betaBlock) });
  assert.equal(d.spec, 502);
  // the per-subnet rows equal probe P3's hand-checked decode of the same block, netuid for netuid
  const p3 = FLOW.blocks.find((b) => b.block === 9_720_000).rows.map((r) => [r[0], r[1] === null ? null : Number(r[1]), r[2], r[3], r[4]]);
  assert.deepEqual(d.subnets, p3);
  assert.equal(d.subnets[0][0], 0, "root is kept (it has no NetworkRegisteredAt)");
  assert.equal(d.subnets[0][4], d.root, "root's pool is the network key SubnetTAO[0]");
  assert.deepEqual(NET_SUBNET_ITEMS, ["SubnetTaoFlow", "SubnetProtocolFlow", "SubnetTAO", "NetworkRegisteredAt"]);
  // an older block (before FLOW_FROM_BLOCK) reads the network keys only
  const log2 = [];
  const net = await readNetAt(oneBlock({ log: log2 }), B, ONE.block, null);
  assert.deepEqual(log2[1], [["state_queryStorageAt", 6]]);
  assert.equal(net.subnets, null);
  assert.equal(netDayOf(net).subnets, undefined);
  assert.ok(FLOW_FROM_BLOCK === 9_079_200 && FLOW_FROM_BLOCK % 7200 === 0);
});

test("net day: a missing TotalIssuance or block time, or a key left out of the answer, throws (never cached)", async () => {
  const issuedKey = B.buildStorage("SubtensorModule", "TotalIssuance").keys.enc().toLowerCase();
  const nowKey = B.buildStorage("Timestamp", "Now").keys.enc().toLowerCase();
  await assert.rejects(readNetAt(oneBlock({ patch: (k) => (k === issuedKey ? null : undefined) }), B, ONE.block, null), /no TotalIssuance/);
  await assert.rejects(readNetAt(oneBlock({ patch: (k) => (k === nowKey ? null : undefined) }), B, ONE.block, null), /no Timestamp\.Now/);
  await assert.rejects(readNetAt(oneBlock({ patch: (k) => (k === issuedKey ? "drop" : undefined) }), B, ONE.block, null), /left a key out/);
  await assert.rejects(readNetAt(oneBlock(), B, 9_712_800, null), /no hash for block 9712800/);
  // optional keys with no value read null; the entry is still whole
  const betaKey = B.buildStorage("SubtensorModule", "BetaIndexSnapshot").keys.enc().toLowerCase();
  const d = netDayOf(await readNetAt(oneBlock({ patch: (k) => (k === betaKey ? null : undefined) }), B, ONE.block, null));
  assert.equal(d.beta, null);
  // netDayOf refuses an issuance out of range or a time that is not one
  const raw = await readNetAt(oneBlock(), B, ONE.block, null);
  assert.throws(() => netDayOf({ ...raw, issued: BigInt(0) }), /TotalIssuance is out of range/);
  assert.throws(() => netDayOf({ ...raw, issued: BigInt(21_000_001) * BigInt(1e9) }), /TotalIssuance is out of range/);
  assert.throws(() => netDayOf({ ...raw, ts: BigInt(5) }), /no block time/);
});

test("net day: -32004 is HistoricalBudget (named), and the instance remembers when it saw one", async () => {
  const before = historicalBudgetAt();
  const t0 = Date.now();
  const e = await readNetAt(oneBlock({ refuse: true }), B, ONE.block, NET_NETUIDS).catch((x) => x);
  assert.ok(e instanceof HistoricalBudget, "a refusal is the named error");
  assert.equal(e.name, "HistoricalBudget");
  assert.match(e.message, /-32004/);
  assert.ok(historicalBudgetAt() >= t0 && historicalBudgetAt() >= before, "the refusal time is kept for the day-block pause");
  assert.ok(isHistoricalBudget({ code: -32004, message: "Historical work rate limit exceeded" }));
  assert.ok(isHistoricalBudget('{"code":-32004,"message":"Historical work rate limit exceeded"}'));
  assert.ok(!isHistoricalBudget({ code: -32000 }) && !isHistoricalBudget('{"code":4001}') && !isHistoricalBudget(null));
});

test("the loader: hub-bt-net-day-v1 kept for good, one new read at a time, 6 a minute, a 15 minute pause after -32004", () => {
  const src = readFileSync(new URL("../lib/hub/sources.ts", import.meta.url), "utf8");
  assert.match(src, /\["hub-bt-net-day-v1"\],\s*\{ revalidate: false, tags: \["hub-bt-net-day"\] \}/);
  assert.match(src, /hub-bt-net-day-v1 {11}one day block's supply, stake and flow counters never/);
  assert.match(src, /const NET_PASS_BLOCKS = 6;\nconst NET_PASS_MS = MIN;\nconst NET_PAUSE_MS = 15 \* MIN;/);
  // the pause follows any -32004 this instance saw (chain.ts), the pass cap the reads started in the last minute
  assert.match(src, /const refused = historicalBudgetAt\(\);\n {2}if \(refused && now - refused < NET_PAUSE_MS\) return false;/);
  assert.match(src, /if \(!netOpen\(started\)\) throw new Deferred\(block\);/);
  // one read at a time: each read waits for the one before
  assert.match(src, /const run = netTurn\.then\(/);
  assert.match(src, /netTurn = run\.catch\(\(\) => undefined\);/);
  // the per-subnet keys from FLOW_FROM_BLOCK on, decided by the block alone; looked up at render (getBtNet), with
  // DAY_WAIT_MS at most and after() for the rest; SourceId btnet
  assert.match(src, /readNetAt\(rpc, b, block, block >= FLOW_FROM_BLOCK \? NET_NETUIDS : null\)/);
  assert.match(src, /const days = await loadNet\(plan\.order, DAY_WAIT_MS\);/);
  assert.match(src, /after\(\(\) => all\)/);
  assert.match(src, /settle\(\n\s*"btnet",\n\s*"Bittensor archive node",/);
  // a held-back block is not a failure: it is asked again on the next render; a failed one after DAY_RETRY_MS
  assert.match(src, /else if \(e\?\.name !== "Deferred"\) \{\n\s*netRetryAt\.set\(block, Date\.now\(\) \+ DAY_RETRY_MS\);/);
});

test("net plan: the hub's day-block convention (30D anchor H - 216,000, 90D H - 648,000, days strictly after), from the snapshot block", () => {
  const H = 9_722_045;
  const p = netPlan(H);
  assert.equal(p.d30.length, 30);
  assert.equal(p.d30[0], 9_511_200);
  assert.equal(p.d30.at(-1), 9_720_000);
  assert.equal(p.d90.length, 90);
  assert.equal(p.d90[0], 9_079_200);
  // the same day blocks as the price history (btHistory.ts historyBlocks) for the same head
  const hist = historyBlocks(H).filter((b) => b % 7200 === 0);
  assert.deepEqual(p.d30, hist);
  // monthly: every multiple of 216,000 from Sep 17, 2023
  assert.equal(p.monthly.length, 40);
  assert.equal(p.monthly[0], MONTHLY_FROM);
  assert.equal(p.monthly.at(-1), 9_720_000);
  assert.ok(p.monthly.every((b) => b % 216_000 === 0));
  // the fill order: the oldest 30D day block first, each block once
  assert.equal(p.order[0], 9_511_200);
  assert.equal(new Set(p.order).size, p.order.length);
  assert.equal(p.order.length, new Set([...p.d30, ...p.d90, ...p.monthly, 9_079_200]).size);
  assert.ok(p.order.indexOf(9_504_000) < p.order.indexOf(9_086_400), "the supply line's months before the rest of 90D");
  // an anchor on a day boundary is not a day block (strictly after)
  assert.deepEqual(dayBlocksAfter(9_504_000, 9_520_000), [9_511_200, 9_518_400]);
  // the 20-block edge: a day block 10 blocks behind the snapshot waits; 20 behind is asked
  assert.equal(netPlan(9_727_210).d30.at(-1), 9_720_000);
  assert.equal(netPlan(9_727_220).d30.at(-1), 9_727_200);
});

test("halving: the threshold for 10.4M, 11.83M and 15.8M is 10.5M, 15.75M and 18.375M; on a threshold, the next", () => {
  assert.equal(nextThreshold(10_400_000).threshold, 10_500_000);
  assert.equal(nextThreshold(11_830_000).threshold, 15_750_000);
  assert.equal(nextThreshold(15_800_000).threshold, 18_375_000);
  assert.equal(nextThreshold(10_500_000).threshold, 15_750_000);
  assert.equal(nextThreshold(0).k, 0);
});

test("halving: the date at 12 s a block from the snapshot's block and time (block 9,722,045, 0.5 τ a block)", () => {
  const h = nextHalving(NOW.issuedTao, 0.5, NOW.ts);
  assert.equal(h.threshold, 15_750_000);
  assert.ok(Math.abs(h.toGoTao - (15_750_000 - 11_830_008.488783138)) < 1e-6);
  assert.equal(h.blocks, Math.ceil(h.toGoTao / 0.5));
  assert.equal(h.at, NOW.ts + h.blocks * 12_000);
  assert.equal(fullDate(h.at), "Dec 7, 2029");
  assert.equal(h.days, 1089);
  assert.equal(daysBetween(Date.UTC(2026, 11, 14, 23), Date.UTC(2026, 11, 15, 1)), 1);
  assert.equal(nextHalving(0, 0.5, NOW.ts), null);
});

test("Net issued 30D: from the oldest 30D day block to the snapshot, to the rao, normalised to 30 days by Timestamp", () => {
  const days = netDays();
  // P2's window (9,504,000 to the head): +104,181.508354179 τ over 30.29056 days, 3,439.41 τ a day
  const n = netIssued(days.find((d) => d.block === 9_504_000), NOW);
  assert.equal(BigInt(HEAD.issued) - BigInt(days.find((d) => d.block === 9_504_000).issued), BigInt("104181508354179"));
  assert.ok(Math.abs(n.deltaTao - 104_181.508354179) < 1e-6);
  assert.ok(Math.abs(n.spanDays - 30.29056) < 1e-5);
  assert.equal(n.perDay.toFixed(2), "3439.41");
  assert.equal(Math.round(n.per30), 103_182);
  // no entry, or one not older than the snapshot: n/a
  assert.equal(netIssued(null, NOW), null);
  assert.equal(netIssued({ ...days[0], block: NOW.block, ts: NOW.ts }, NOW), null);
  // emission: 1 τ a block before the first halving (block 7,103,975), 0.5 after
  assert.equal(mintedBetween(1_728_000, 1_944_000), 216_000);
  assert.equal(mintedBetween(9_072_000, 9_288_000), 108_000);
  assert.equal(mintedBetween(7_000_000, 7_216_000), 103_975 + 112_025 * 0.5);
});

test("supply line: every monthly entry, then the snapshot; the four steps that are not emission, recomputed", () => {
  const days = netDays();
  const plan = netPlan(NOW.block);
  const pts = supplyPoints(days, plan.monthly, NOW);
  assert.equal(pts.length, 41);
  assert.equal(pts[0].block, 1_296_000);
  assert.ok(pts.at(-1).now && pts.at(-1).block === NOW.block);
  assert.ok(pts.every((p, i) => i === 0 || p.block > pts[i - 1].block));
  // issuance peaked at 7,592,260 τ on Apr 22, 2024 and fell to 6,848,860 on May 24, 2024 (probe P2)
  assert.equal(Math.round(pts.find((p) => p.block === 2_808_000).issuedTao), 7_592_260);
  assert.equal(Math.round(pts.find((p) => p.block === 3_024_000).issuedTao), 6_848_860);
  // a month not in yet is left out (a gap), never filled in
  assert.equal(supplyPoints(days.filter((d) => d.block !== 5_400_000), plan.monthly, NOW).length, 40);
  // the steps, from the entries (the Sep 2026 runtime needs the day block after it, 9,079,200)
  const withStep = [...days, { block: 9_079_200, ts: 0, issued: "1", stake: null, root: null, beta: null, spec: 459 }];
  assert.deepEqual(supplySteps(withStep), [
    { term: "Late 2023", text: "up to +278,640 τ a month above emission" },
    { term: "May 2024", text: "-743,400.7 τ, runtime 144 to 150" },
    { term: "Jul 2025", text: "+369,527 τ above emission, runtime 277 to 292" },
    { term: "Sep 2026", text: "+169,585.7 τ above emission, runtime 458 to 459" },
  ]);
  // a step whose blocks are not in is left out
  assert.deepEqual(
    supplySteps(days.filter((d) => d.block !== 3_024_000 && d.block !== 1_512_000)).map((s) => s.term),
    ["Jul 2025", "Sep 2026"],
  );
});

test("Basket index 30D and root's share of stake, from the same entry", () => {
  const days = netDays();
  const then = days.find((d) => d.block === 9_504_000);
  const level = Number(BigInt(HEAD.betaIndex.stake_level)) / 2 ** 64;
  assert.equal((basketChange({ level }, then) * 100).toFixed(4), "0.0164");
  assert.equal((rootShareAt(then) * 100).toFixed(2), "73.73");
  assert.equal((rootShareAt(days.find((d) => d.block === HEAD.block)) * 100).toFixed(2), "75.18");
  assert.equal(basketChange({ level }, days.find((d) => d.block === 8_856_000)), null, "no basket index before Aug 28, 2026");
  assert.equal(rootShareAt(days.find((d) => d.block === 4_752_000)), null, "no root pool before dTAO");
});

test("day pairs: the hub's identity on all 30 of probe P3's pairs, to the rao (net, in, out, protocol, root, compared, max miss)", () => {
  const days = flowDays();
  for (let i = 1; i < days.length; i++) {
    const p = dayPair(days[i - 1], days[i]);
    const e = FLOW.pairs[i - 1];
    assert.equal(p.from.block, e.from);
    assert.equal(p.ok, e.failed.length === 0);
    assert.equal(p.compared, e.compared, `${e.from}: compared`);
    assert.equal(p.maxMiss.toString(), e.maxMissRao, `${e.from}: max miss`);
    assert.equal(p.net.toString(), e.netRao, `${e.from}: net`);
    assert.equal(p.inflow.toString(), e.inRao, `${e.from}: in`);
    assert.equal(p.outflow.toString(), e.outRao, `${e.from}: out`);
    assert.equal(p.proto.toString(), e.protoRao, `${e.from}: protocol`);
    assert.equal(p.rootDelta.toString(), e.rootDTaoRao, `${e.from}: root`);
    assert.deepEqual(p.newSubnets, e.newSubnets.map(([n]) => n));
    assert.deepEqual(p.reregistered, e.reregistered.map(([n]) => n));
    assert.equal(p.rootGap, false, "only Sep 15 to 16 passes the root gap rule");
  }
});

test("day pairs: same NetworkRegisteredAt at both blocks, root apart, nothing before Jun 30, 2026", () => {
  const days = flowDays();
  const [a, b] = [days[29], days[30]];
  // SN138 registered between the two blocks: not compared, listed as new
  const p = dayPair(a, b);
  assert.deepEqual(p.newSubnets, [138]);
  assert.ok(!p.flows.some((f) => f.netuid === 138 || f.netuid === 0));
  // a netuid whose registration changed is left out of the pair (re-registered)
  const moved = { ...b, subnets: b.subnets.map((r) => (r[0] === 51 ? [51, r[1] + 1, r[2], r[3], r[4]] : r)) };
  const q = dayPair(a, moved);
  assert.deepEqual(q.reregistered, [51]);
  assert.equal(q.compared, p.compared - 1);
  // a block before Jun 30, 2026: never charted
  assert.equal(dayPair({ ...a, ts: FLOWS_FROM_TS - 1 }, b), null);
  // a block without per-subnet values (an old monthly block): no pair
  assert.equal(dayPair({ ...a, subnets: undefined }, b), null);
});

test("root gap rule: root's unbooked growth above 10,000 τ in a day is a gap on root's line only", () => {
  const days = flowDays().slice(0, 3);
  // add 172,163.8 τ to root's pool at the middle block with neither counter moving (the Sep 15 to 16, 2026 reconciliation)
  const extra = BigInt("172163800000000");
  const bumped = days.map((d, i) =>
    i < 1 ? d : { ...d, root: (BigInt(d.root) + extra).toString(), subnets: d.subnets.map((r) => (r[0] === 0 ? [0, null, r[2], r[3], (BigInt(r[4]) + extra).toString()] : r)) },
  );
  const p = dayPair(bumped[0], bumped[1]);
  assert.ok(p.rootGap && p.ok, "the subnets still pass");
  assert.ok(p.rootUnbooked > BigInt(ROOT_GAP_TAO) * BigInt(1e9));
  assert.equal(dayPair(bumped[1], bumped[2]).rootGap, false);
  const w = flowWindow(bumped.map((d) => d.block), bumped);
  assert.equal(w.days[0].root, null, "root's line has a gap there");
  assert.notEqual(w.days[0].net, null, "the subnet bar stays");
  assert.equal(w.rootGaps, 1);
  // the window's root change still counts every day (first to last block)
  assert.equal(w.root, tao(BigInt(bumped[2].root) - BigInt(bumped[0].root)));
});

test("30D window: totals only when every day block is in and every pair passed; gaps are never filled in", () => {
  const days = flowDays();
  const blocks = days.map((d) => d.block);
  const w = flowWindow(blocks, days);
  assert.ok(w.complete);
  assert.equal(w.daysIn, 31);
  assert.equal(w.pairsOk, 30);
  // probe P3's window: net -166,220.0 τ, chain flow +96,345.9 τ, root +159,326.23 τ
  assert.equal(w.net.toFixed(1), "-166220.0");
  assert.equal(w.proto.toFixed(1), "96345.9");
  assert.equal(w.root.toFixed(2), "159326.23");
  assert.ok(Math.abs(w.inflow + w.outflow - w.net) < 1e-6, "in plus out is net");
  assert.equal(w.days.length, 30);
  assert.ok(Math.abs(w.days.reduce((s, d) => s + d.net, 0) - w.net) < 1e-6, "the daily bars add up to the tile");
  assert.equal(w.inCount + w.outCount, w.subnets.filter((s) => s.tao !== 0).length);
  // one day block missing: n/a totals, two gaps on the chart, the days in counted
  const holed = days.filter((d) => d.block !== 9_612_000);
  const g = flowWindow(blocks, holed);
  assert.equal(g.complete, false);
  assert.equal(g.daysIn, 30);
  for (const k of ["net", "inflow", "outflow", "inCount", "outCount", "proto", "root"]) assert.equal(g[k], null, k);
  assert.equal(g.days.filter((d) => d.net === null).length, 2);
  assert.equal(g.days.length, 30, "the gaps keep their place");
  // a pair that fails the pool check is a gap too
  const bad = days.map((d) => (d.block === 9_612_000 ? { ...d, subnets: d.subnets.map((r) => (r[0] === 4 ? [4, r[1], r[2], r[3], (BigInt(r[4]) + BigInt(1e9)).toString()] : r)) } : d));
  const f = flowWindow(blocks, bad);
  assert.equal(f.complete, false);
  assert.equal(f.net, null);
  assert.equal(f.days.filter((d) => d.net === null).length, 2);
  // a subnet replaced mid-window counts from its new registration: its old subnet is its own entry
  const rereg = days.map((d, i) => (i >= 20 ? { ...d, subnets: d.subnets.map((r) => (r[0] === 9 ? [9, 9_650_000, r[2], r[3], r[4]] : r)) } : d));
  const r = flowWindow(blocks, rereg);
  const nine = r.subnets.filter((s) => s.netuid === 9);
  assert.equal(nine.length, 2);
  assert.deepEqual(nine.map((s) => s.current).sort(), [false, true]);
  assert.equal(nine.find((s) => s.current).days, 10);
  assert.equal(r.newSubnets >= 1, true);
});

// ---------- the Supply and halving panel (lib/hub/charts/supply.ts, _components/SupplyPanel.tsx)

const { SUPPLY_REFS, SUPPLY_Y_MAX, layoutSupply, signedTao, supplyAnswer, supplyCap, supplyHow, supplyTable, supplyTiles, supplyView } = await import("../lib/hub/charts/supply.ts");
const { stakingHow } = await import("../lib/hub/charts/staking.ts");

/** The page's BtNet at the probe's head: every P2 entry plus the Sep 2026 step block. */
const btNet = (drop = () => false) => {
  const plan = netPlan(NOW.block);
  const days = [...netDays(), { block: 9_079_200, ts: Date.UTC(2026, 8, 16), issued: "1", stake: null, root: null, beta: null, spec: 459 }].filter((d) => !drop(d));
  return { head: NOW.block, d30: plan.d30, d90: plan.d90, monthly: plan.monthly, days: days.sort((a, b) => a.block - b.block) };
};

test("supply panel: five tiles at most, from the snapshot and the 30D day block (block 9,722,045, 0.5 τ a block)", () => {
  // the hub's own 30D day block is 9,511,200 (P2's window was 9,504,000); the fixture has P2's rows, so give it that one
  const net = btNet();
  const first = net.d30[0];
  assert.equal(first, 9_511_200);
  const p2 = net.days.find((d) => d.block === 9_504_000);
  net.days.push({ ...p2, block: first, ts: p2.ts + 7_200 * 12_000 });
  const v = supplyView(net, NOW, 0.5);
  const tiles = supplyTiles(v);
  assert.equal(tiles.length + 1, 5, "four tiles here plus Market cap");
  assert.deepEqual(
    tiles.map((t) => [t.label, t.value, t.unit ?? null, t.sub ?? null]),
    [
      ["TAO issued", "11,830,008", "τ", "56.33% of 21M"],
      ["Next halving", "Dec 7, 2029", null, "in 1,089 days"],
      ["Yearly inflation", "11.11%", null, "3,600 τ minted a day"],
      ["Net issued 30D", signedTao(v.net30.per30), "τ", `${Math.round(v.net30.perDay).toLocaleString("en-US")} τ a day`],
    ],
  );
  assert.equal(v.net30.from.block, first);
  // the same 30 days at 0.5 τ a block, normalised as Net issued is
  assert.ok(Math.abs(v.minted30 - ((NOW.block - first) * 0.5 * 30) / v.net30.spanDays) < 1e-6);
  assert.ok(v.paceAt > v.halving.at, "the net pace is under the emission pace");
  // Market cap at a TAO price: issued and 21M times it; n/a without one
  assert.deepEqual(supplyCap(NOW.issuedTao, 156.2), { cap: "$1.85B", fdv: "$3.28B" });
  assert.equal(supplyCap(NOW.issuedTao, null), null);
  // the line: 40 monthly points before the head, then the snapshot; How lists the steps and the points in
  assert.equal(v.line.length, 41);
  assert.equal(v.monthlyIn, 40);
  const how = supplyHow(v);
  assert.deepEqual(how.slice(0, 4).map((h) => h.term), ["Block", "Block emission", "To go", "Date at 12 s a block"]);
  assert.equal(how.find((h) => h.term === "To go").text, "3,919,992 τ to 15,750,000");
  assert.ok(how.find((h) => h.term === "Date at 12 s a block").text.startsWith("Dec 7, 2029, "));
  assert.equal(how.find((h) => h.term === "Monthly points").text, "40 of 40, every 216,000 blocks");
  assert.deepEqual(how.slice(-4).map((h) => h.term), ["Late 2023", "May 2024", "Jul 2025", "Sep 2026"]);
  for (const h of how) assert.ok(!/[–—]/.test(h.term + h.text) && h.text.length <= 80, h.term);
  const tbl = supplyTable(v);
  assert.equal(tbl.rows.length, 41);
  assert.deepEqual(tbl.rows[0], ["Sep 17, 2023", "1,296,000", tbl.rows[0][2]]);
  assert.ok(tbl.rows.at(-1)[0].endsWith(", now"));
  assert.match(supplyAnswer(v), /^11,830,008 τ issued at block 9,722,045/);
});

test("supply panel: n/a states (no archive, a month not in, the 30D day block not in) and never a projection", () => {
  // no archive entries: the snapshot's point only; Net issued 30D and the pace read n/a; How says what is missing
  const bare = supplyView(null, NOW, 0.5);
  assert.equal(bare.line.length, 1);
  assert.equal(bare.net30, null);
  assert.equal(supplyTiles(bare)[3].value, null);
  assert.equal(supplyHow(bare).find((h) => h.term === "At the 30D net pace").text, "n/a");
  // a month not in: a break in the line, never filled in
  const gap = supplyView(btNet((d) => d.block === 5_400_000), NOW, 0.5);
  const missing = gap.line.find((p) => p.block === 5_400_000);
  assert.equal(missing.issued, null);
  assert.equal(gap.monthlyIn, 39);
  const m = layoutSupply(gap.line, 900);
  const path = m.nodes.find((n) => n.t === "path" && n.c === "viz-price");
  assert.equal((path.d.match(/M/g) || []).length, 2, "the line breaks once");
  assert.equal(m.hits.length, 41);
  assert.equal(m.hits.find((h) => h.tip.value === "No reading").tip.name, "block 5,400,000");
  // the table lists read points only: a month not in has no time of its own, so no row (never an estimated date)
  const gapRows = supplyTable(gap).rows;
  assert.equal(gapRows.length, 40);
  assert.ok(!gapRows.some((r) => r[1] === "5,400,000"));
  assert.ok(!gapRows.some((r) => r.includes("n/a")));
  assert.equal(supplyTable(bare).rows.length, 1);
  assert.equal(supplyTable(bare).caption, "TAO issued every 216,000 blocks, then block 9,722,045");
  // the 30D day block not in: Net issued reads n/a and How names the block
  const no30 = supplyView(btNet(), NOW, 0.5);
  assert.equal(no30.net30, null);
  assert.equal(supplyHow(no30).find((h) => h.term === "Net issued window").text, "from block 9,511,200, not read yet");
  // no runtime emission: no halving date
  assert.equal(supplyTiles(supplyView(null, NOW, 0))[1].value, null);
  // the chart: 0 to 16M, the two thresholds, the first halving's ring, nothing right of the snapshot
  const full = layoutSupply(supplyView(btNet(), NOW, 0.5).line, 1100);
  const ticks = full.nodes.filter((n) => n.t === "text" && n.c.startsWith("t-tick")).map((n) => n.s);
  for (const s of ["0", "4M", "8M", "12M", "16M", "Halving 1", "Halving 2"]) assert.ok(ticks.includes(s), s);
  assert.deepEqual(SUPPLY_REFS.map((r) => r.v), [10_500_000, 15_750_000]);
  assert.equal(SUPPLY_Y_MAX, 16_000_000);
  assert.equal(full.nodes.filter((n) => n.c === "viz-ref").length, 3, "two thresholds and the halving's drop");
  assert.equal(full.nodes.filter((n) => n.c === "bt-sup-ring").length, 1);
  const end = full.nodes.find((n) => n.t === "circle" && n.c === "m-price ring2");
  const xs = full.nodes.filter((n) => n.t === "path" && n.c === "viz-price").flatMap((n) => [...n.d.matchAll(/[ML]([\d.]+),/g)].map((x) => Number(x[1])));
  assert.ok(Math.max(...xs) <= end.cx + 0.01, "no point after the snapshot");
  assert.ok(!JSON.stringify(full).includes("gold"));
  assert.equal(layoutSupply([], 320).nodes[0].s, "No readings");
});

test("Staking How: Basket index 30D from the archive's first 30D day block; n/a until it is in", () => {
  const st = { issuedTao: NOW.issuedTao, stakeTao: null, rootTao: 1, taoWeight: null, maxTake: null, minTake: null, betaIndex: null, gate: null, roles: null, registration: null };
  const at = (b) => stakingHow(st, NOW.block, NOW.ts, 0.5, null, b).find((h) => h.term === "Basket index 30D");
  assert.equal(at({ change: 0.000164, from: 9_511_200, read: true }).text, "+0.0164% since block 9,511,200");
  assert.equal(at({ change: null, from: 9_511_200, read: false }).text, "n/a, block 9,511,200 not read yet");
  assert.equal(at({ change: null, from: 9_511_200, read: true }).text, "n/a");
  assert.equal(at(null), undefined, "no archive: no line");
});

test("supply panel wiring: one line in BittensorSection between the Price group and Staking, its chip, no gold", () => {
  const sec = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/BittensorSection.tsx", import.meta.url), "utf8");
  assert.equal(sec.match(/<SupplyPanel /g).length, 1);
  assert.ok(sec.indexOf("<HashLanding />") < sec.indexOf("<SupplyPanel ") && sec.indexOf("<SupplyPanel ") < sec.indexOf("<StakingPanel "));
  assert.match(sec, /<BtJump present=\{\["tao", "supply", "staking", "sumprices"\]\} \/>/);
  const panel = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/SupplyPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /id="supply"/);
  const live = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/SupplyLive.tsx", import.meta.url), "utf8");
  for (const src of [panel, live]) assert.ok(!/(?<!Never )gold|[–—]|locked in|forever|for life|lifetime|coming soon/i.test(src));
  assert.match(live, /liveTaoUsd\(taoUsd\.px, taoUsd\.at, hl\)/);
  assert.match(live, /room: cap && served \? \[room\(served\.cap\)\]/);
});

test("stake flow panel 30D and 90D: the day blocks' window, totals only when whole, gaps on the chart, Root TAO to now in How", async () => {
  const { windowView, stakeFlowTiles, layoutFlowDays } = await import("../lib/hub/charts/stakeFlow.ts");
  const days = flowDays();
  const blocks = days.map((d) => d.block);
  const net = { head: blocks.at(-1) + 7_200, d30: blocks, d90: blocks, monthly: [], days };
  const v = windowView("30D", net, [{ netuid: 9, name: "nine" }], { rootTao: 4_000_000, stakeTao: 5_000_000 });
  // probe P3's window: net -166,220.0 τ, chain flow +96,345.9 τ, root +159,326.23 τ, in over 35 subnets, out over 108
  assert.equal(v.ok, true);
  assert.equal(v.net.toFixed(1), "-166220.0");
  assert.equal(v.proto.toFixed(1), "96345.9");
  assert.equal(v.root.toFixed(2), "159326.23");
  assert.equal(v.inCount, 35);
  assert.equal(v.outCount, 108);
  assert.equal(v.days.length, 30);
  const tiles = stakeFlowTiles(v, null, null);
  assert.deepEqual(tiles.map((t) => t.label), ["Net flow 30D", "In and out", "Chain flow 30D", "Root TAO 30D"]);
  assert.equal(tiles[0].value, "-166,220");
  assert.equal(tiles[0].sub, undefined, "no dollars without a price");
  assert.equal(tiles[1].cols[0].value, "+16.6K");
  assert.equal(tiles[1].cols[1].sub, "108 subnets");
  assert.deepEqual(tiles[1].cols.map((c) => [c.key, c.short]), [["Stake in", "In"], ["Stake out", "Out"]]);
  assert.equal(v.how.find((h) => h.term === "Day blocks in").text, "31 of 31");
  assert.ok(v.table.rows.some((r) => r[0] === "SN9 nine"));
  // root from the first day block to the snapshot is named for that span, never the 30D tile's own term
  assert.match(v.how.find((h2) => h2.term === "Root TAO to now").text, /^[+-][\d,]+ τ since block /);
  assert.ok(v.how.some((h2) => h2.term === "Root share"));
  assert.ok(!v.how.some((h2) => h2.term === "Root TAO 30D"));
  // one day block missing: two gaps on the chart, the totals n/a, How says how many are in
  const holed = { ...net, days: days.filter((d) => d.block !== blocks[10]) };
  const h = windowView("30D", holed, null, null);
  assert.equal(h.ok, false);
  assert.equal(h.net, null);
  assert.deepEqual(stakeFlowTiles(h, 300, 0.75).map((t) => t.value), [null, null, null, null]);
  assert.equal(h.days.filter((d) => d.net === null).length, 2);
  assert.equal(h.how.find((h2) => h2.term === "Day blocks in").text, "30 of 31");
  const m = layoutFlowDays(h.days, 1100);
  assert.equal(m.hits.length, 30);
  assert.ok(m.nodes.some((n) => n.c === "viz-gap"));
  assert.equal(m.nodes.filter((n) => n.t === "rect" && /^m-(long|short)$/.test(n.c)).length, 28);
  const rootLine = m.nodes.find((n) => n.c === "viz-line s-cat1");
  assert.ok((rootLine.d.match(/M/g) || []).length >= 2, "root's line breaks at the gap, never interpolated");
  // nothing read: n/a everywhere, no chart days
  const empty = windowView("90D", null, null, null);
  assert.equal(empty.net, null);
  assert.equal(layoutFlowDays(empty.days, 320).nodes[0].s, "No days in yet");
});

test("stake flow wiring: one line after Staking, ids flows and supply, four windows, default 1D, never before Jun 30", () => {
  const sec = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/BittensorSection.tsx", import.meta.url), "utf8");
  assert.equal(sec.match(/<StakeFlowPanel /g).length, 1);
  assert.ok(sec.indexOf("<StakingPanel ") < sec.indexOf("<StakeFlowPanel ") && sec.indexOf("<StakeFlowPanel ") < sec.indexOf("<SumPanel "));
  const panel = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/StakeFlowPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /id="flows"/);
  assert.match(panel, /capped\(getSubnetRecent\(\), WAIT_MS\)/);
  const client = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/StakeFlow.tsx", import.meta.url), "utf8");
  assert.match(client, /useState<FlowWin>\(FLOW_DEFAULT\)/);
  for (const src of [panel, client]) assert.ok(!/(?<!Never )gold|[–—]|locked in|forever|for life|lifetime|coming soon/i.test(src));
  assert.equal(FLOWS_FROM_TS, Date.UTC(2026, 5, 30));
});
