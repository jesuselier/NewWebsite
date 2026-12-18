// Chain track B3 and B6 (Dec 14, 2026): the day-block entries behind Supply and halving and Stake flow's 30D and 90D
// (lib/hub/supply.ts, lib/hub/bittensorReader.ts readNetAt, lib/hub/sources-net.ts hub-bt-net-day-v1). Fixtures, all from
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
  FLOW_PAIRS,
  FLOWS_FROM_TS,
  GENESIS_BLOCK,
  MONTHLY_FROM,
  NET_NETUIDS,
  NET_PASS_BLOCKS,
  NET_PASS_MS,
  NET_PAUSE_MS,
  ROOT_GAP_TAO,
  basketChange,
  dayBlocksAfter,
  dayPair,
  daysBetween,
  flowBlocks,
  flowWindow,
  fullDate,
  latestFlowWindow,
  mintedBetween,
  netDayOf,
  netIssued,
  netPlan,
  nextHalving,
  nextThreshold,
  rootShareAt,
  SUPPLY_STEPS,
  lineBlocks,
  seedPoints,
  supplyLine,
  supplySchedule,
  supplySteps,
  supplyStepsAt,
  takeNetRead,
  tao,
  windowBefore,
} from "../lib/hub/supply.ts";
import { FLOW_CHECK_RAO } from "../lib/hub/subnetFlows.ts";
import { SEED_FETCHED, SEED_LAST_MONTHLY, SEED_SOURCE, SUPPLY_SEED } from "../lib/hub/supplySeed.ts";
import { EARLY_D0, EARLY_TAO } from "../lib/hub/taoEarly.ts";
import { FIRST_HALVING } from "../lib/hub/bittensor.ts";
import { textWidth } from "../lib/hub/viz/marks.ts";
import { compactUsd, signedCompactUsd, usdPrice, utcDay, utcTime } from "../lib/hub/format.ts";
import { SNAP_V3, taoDec2 } from "./hub-bt-fixtures.mjs";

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
  // the first block of the 90 day pairs at build (the snapshot's block 9,722,045), so every 90D day block has them
  assert.ok(FLOW_FROM_BLOCK === 9_072_000 && FLOW_FROM_BLOCK % 7200 === 0);
  assert.equal(netPlan(NOW.block).f90[0], FLOW_FROM_BLOCK);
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

test("the loader: hub-bt-net-day-v1 and v2 kept for good, one new read at a time, 6 a minute, a 15 minute pause after -32004", () => {
  // the loader is lib/hub/sources-net.ts (fix round, Dec 16, 2026: only the page imports it); the key table stays in the
  // header of lib/hub/sources.ts with every other entry's
  const src = readFileSync(new URL("../lib/hub/sources-net.ts", import.meta.url), "utf8");
  const keys = readFileSync(new URL("../lib/hub/sources.ts", import.meta.url), "utf8");
  assert.match(src, /\["hub-bt-net-day-v1"\],\s*\{ revalidate: false, tags: \["hub-bt-net-day"\] \}/);
  assert.match(keys, /hub-bt-net-day-v1 {11}one day block's supply, stake and flow counters never/);
  // Dec 16, 2026: the day blocks from SHORTS_FROM_BLOCK on hold the Lending books under a key of their own; the ones
  // before keep v1 (unchanged, never read again)
  assert.match(src, /\["hub-bt-net-day-v2"\],\s*\{ revalidate: false, tags: \["hub-bt-net-day"\] \}/);
  assert.match(keys, /hub-bt-net-day-v2 {11}the same with the Lending books, for the day {6}never/);
  // which of the two a block takes is supply.ts netReadOf's (tested in hub-bt-netday-seed); the loader's behaviour,
  // the seed first (no lookup, no read), then this instance's copy, the Data Cache, a read, is run in
  // tests/hub-bt-netday-loader.test.mjs
  assert.match(src, /const NET_DAY_CACHED = \{ v1: btNetDayCached, v2: btNetDayV2Cached \} as const;/);
  assert.match(src, /const p = NET_DAY_CACHED\[netReadOf\(block\)\.key\]\(block\)/);
  assert.match(src, /seedLoad \?\?= import\("\.\/netDaySeed"\)\.then\(/);
  assert.match(src, /parseNetDaySeed\(NET_DAY_SEED\)/);
  // the pause follows any -32004 this instance saw (chain.ts), the pass cap the reads started in the last minute: the
  // pure takeNetRead (supply.ts, its behaviour tested below) decides, with this instance's starts and refusal time.
  // Dec 17, 2026: the queue moved to lib/hub/sources.ts (archiveTurn), shared with the burns page's UTC day reads
  // (lib/hub/sources-burns-days.ts), so both keep one container-wide pace without the days route loading this module
  assert.match(keys, /if \(!takeNetRead\(netStarts, Date\.now\(\), historicalBudgetAt\(\)\)\) throw new Deferred\(what\);/);
  assert.match(keys, /const netStarts: number\[\] = \[\];/);
  assert.ok(!/function netOpen|const NET_PASS_BLOCKS/.test(src + keys), "one pacing rule, in supply.ts");
  assert.ok(!/netStarts|netTurn|takeNetRead/.test(src.replace(/\/\/.*$/gm, "")), "one queue, in sources.ts");
  assert.match(src, /return archiveTurn\(`bt net: block \$\{block\}`, async \(\): Promise<NetDay> => \{/);
  // one read at a time: each read waits for the one before
  assert.match(keys, /const run = netTurn\.then\(/);
  assert.match(keys, /netTurn = run\.catch\(\(\) => undefined\);/);
  // the per-subnet keys from FLOW_FROM_BLOCK on, decided by the block alone; looked up at render (getBtNet), with
  // DAY_WAIT_MS at most and after() for the rest; SourceId btnet
  assert.match(src, /const how = netReadOf\(block\);\n\s*const raw = await readNetAt\(rpc, b, block, how\.subnets \? NET_NETUIDS : null, \{ lending: how\.lending \}\);/);
  assert.match(src, /await loadSeed\(\);\n\s*const days = await loadNet\(netOrder\(plan\.order\), DAY_WAIT_MS\);/);
  assert.match(src, /after\(\(\) => all\)/);
  assert.match(src, /settle\(\n\s*"btnet",\n\s*"Bittensor archive node",/);
  // a held-back block is not a failure: it is asked again on the next render; a failed one after DAY_RETRY_MS
  assert.match(src, /else if \(e\?\.name !== "Deferred"\) \{\n\s*netRetryAt\.set\(block, Date\.now\(\) \+ DAY_RETRY_MS\);/);
});

test("archive pacing: at most 6 new day-block reads in any minute, none for 15 minutes after a -32004, a held read takes no place", () => {
  assert.deepEqual([NET_PASS_BLOCKS, NET_PASS_MS, NET_PAUSE_MS], [6, 60_000, 900_000]);
  const t0 = 1_000_000;
  const starts = [];
  // six reads in the same minute start; the seventh is held, and a held read takes no place in the pass
  for (let i = 0; i < 6; i++) assert.equal(takeNetRead(starts, t0 + i * 1_000, 0), true, `read ${i + 1}`);
  assert.equal(takeNetRead(starts, t0 + 59_999, 0), false, "the 7th within the minute");
  assert.equal(takeNetRead(starts, t0 + 59_999, 0), false);
  assert.equal(starts.length, 6);
  // a minute after the first read started, one place is free again (and only one)
  assert.equal(takeNetRead(starts, t0 + 60_000, 0), true);
  assert.equal(takeNetRead(starts, t0 + 60_000, 0), false);
  assert.deepEqual(starts, [t0 + 1_000, t0 + 2_000, t0 + 3_000, t0 + 4_000, t0 + 5_000, t0 + 60_000]);
  // a -32004 seen 14:59 ago holds every read, even with the pass empty; 15:00 after it, reads start again
  const fresh = [];
  const refused = 5_000_000;
  assert.equal(takeNetRead(fresh, refused + 899_999, refused), false);
  assert.equal(fresh.length, 0, "held: no place taken");
  assert.equal(takeNetRead(fresh, refused + 900_000, refused), true);
  assert.equal(takeNetRead([], refused, refused), false, "the moment of the refusal");
  // 0 is never: no refusal seen
  assert.equal(takeNetRead([], 10, 0), true);
  // a burst of 21 reads in a minute (the archive refused after about 21, probe P2) becomes 6
  const burst = [];
  assert.equal(Array.from({ length: 21 }, (_, i) => takeNetRead(burst, t0 + i * 100, 0)).filter(Boolean).length, 6);
});

test("net plan: the 30D anchor (H - 216,000, days strictly after) and Stake flow's 30 and 90 day pairs, from the snapshot block", () => {
  const H = 9_722_045;
  const p = netPlan(H);
  assert.equal(p.d30.length, 30);
  assert.equal(p.d30[0], 9_511_200);
  assert.equal(p.d30.at(-1), 9_720_000);
  // Stake flow: 30 and 90 day pairs (31 and 91 day blocks) ending at the newest day block, so 30D sums 30 days, never 29
  assert.deepEqual(FLOW_PAIRS, { "30D": 30, "90D": 90 });
  assert.equal(p.f30.length, 31);
  assert.deepEqual([p.f30[0], p.f30.at(-1)], [9_504_000, 9_720_000]);
  assert.equal(p.f90.length, 91);
  assert.deepEqual([p.f90[0], p.f90.at(-1)], [9_072_000, 9_720_000]);
  for (const w of [p.f30, p.f90]) assert.ok(w.every((b, i) => b % 7200 === 0 && (i === 0 || b - w[i - 1] === 7200)));
  assert.equal((p.f30.at(-1) - p.f30[0]) / 7200, 30);
  assert.equal((p.f90.at(-1) - p.f90[0]) / 7200, 90);
  // the same day blocks as the price history (btHistory.ts historyBlocks) for the same head
  const hist = historyBlocks(H).filter((b) => b % 7200 === 0);
  assert.deepEqual(p.d30, hist);
  // monthly: every multiple of 216,000 from Apr 19, 2023 (the line starts at genesis, block 1, a month before)
  assert.equal(MONTHLY_FROM, 216_000);
  assert.equal(p.monthly.length, 45);
  assert.equal(p.monthly[0], MONTHLY_FROM);
  assert.equal(p.monthly.at(-1), 9_720_000);
  assert.ok(p.monthly.every((b) => b % 216_000 === 0));
  // the fill order: the first 30D day block, then the 30D window newest first, each block once
  assert.equal(p.order[0], 9_511_200);
  assert.equal(p.order[1], 9_720_000);
  assert.equal(new Set(p.order).size, p.order.length);
  // Dec 15, 2026: the seed holds every monthly block to 9,720,000 and the steps' blocks, so a cold fill reads only the
  // moving day blocks (it read 37 monthly blocks and the Sep 2026 step's day block before the 90D window)
  assert.equal(SEED_LAST_MONTHLY, 9_720_000);
  assert.equal(p.order.length, new Set([...p.d30, ...p.f30, ...p.f90]).size);
  assert.equal(p.order.length, 91);
  for (const b of [1_296_000, 5_400_000, 8_856_000, 2_848_979, 9_075_799]) assert.ok(!p.order.includes(b), `${b}: seeded, never read`);
  assert.ok(p.order.indexOf(9_504_000) < p.order.indexOf(9_086_400), "the 30D window before the rest of 90D");
  // a monthly block after the seed and older than the 90D window is read after the 30D window, before the rest of 90D
  const five = netPlan(H + 5 * 216_000);
  assert.ok(!five.f90.includes(9_936_000) && five.order.includes(9_936_000));
  assert.ok(five.order.indexOf(9_936_000) > five.order.indexOf(five.f30[0]) && five.order.indexOf(9_936_000) < five.order.indexOf(five.f90.at(-32)));
  assert.ok(!five.order.includes(9_720_000), "a seeded month outside the day windows is never read");
  // the block before the 90D window (its window a day earlier, while the newest waits): only from FLOW_FROM_BLOCK on,
  // so at build it is not asked (9,064,800 has no per-subnet keys); three days later it is 9,086,400, read last
  assert.ok(!p.order.includes(9_064_800));
  const later = netPlan(H + 3 * 7_200);
  assert.equal(later.f90[0], 9_093_600);
  assert.equal(later.order.at(-1), 9_086_400);
  assert.deepEqual(windowBefore(later.f30), netPlan(H + 2 * 7_200).f30);
  assert.deepEqual(flowBlocks(9_727_220, 2), [9_712_800, 9_720_000, 9_727_200]);
  // an anchor on a day boundary is not a day block (strictly after)
  assert.deepEqual(dayBlocksAfter(9_504_000, 9_520_000), [9_511_200, 9_518_400]);
  // the 20-block edge: a day block 10 blocks behind the snapshot waits; 20 behind is asked
  assert.equal(netPlan(9_727_210).d30.at(-1), 9_720_000);
  assert.equal(netPlan(9_727_220).d30.at(-1), 9_727_200);
  assert.equal(netPlan(9_727_210).f30.at(-1), 9_720_000);
  assert.equal(netPlan(9_727_220).f30.at(-1), 9_727_200);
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

test("supply seed: genesis, every multiple of 216,000 to 9,720,000 and the steps' two blocks, each equal to probe P2's to the rao", () => {
  // lib/hub/supplySeed.ts, written by scripts/build-supply-seed.mjs from the archive node on Dec 15, 2026
  assert.equal(SUPPLY_SEED.length, 1 + 45 + 6);
  assert.equal(SEED_FETCHED, "2026-12-15");
  assert.match(SEED_SOURCE, /^Bittensor archive node: /);
  const blocks = SUPPLY_SEED.map((e) => e[0]);
  assert.equal(blocks[0], GENESIS_BLOCK);
  for (let k = 1; k <= 45; k++) assert.ok(blocks.includes(k * 216_000), `${k * 216_000}`);
  for (const st of SUPPLY_STEPS) assert.ok(st.after === st.before + 1 && blocks.includes(st.before) && blocks.includes(st.after));
  SUPPLY_SEED.forEach(([b, ts, issued, spec, hash], i) => {
    assert.match(issued, /^[1-9]\d*$/);
    assert.match(hash, /^0x[0-9a-f]{64}$/);
    assert.ok(Number.isInteger(spec) && spec >= 101);
    if (i === 0) return;
    const [pb, pts, , pspec] = SUPPLY_SEED[i - 1];
    assert.ok(b > pb && ts > pts && spec >= pspec, `block ${b}: block, time and runtime never go back`);
  });
  assert.equal(new Set(SUPPLY_SEED.map((e) => e[4])).size, SUPPLY_SEED.length, "one hash per block");
  // Finney genesis: block 1, Mar 20, 2023 18:48 UTC, 4,181,329.66 τ (block 0 has the same TotalIssuance and no time)
  assert.deepEqual(SUPPLY_SEED[0].slice(0, 4), [1, 1679338080009, "4181329662284940", 101]);
  // every block probe P2 read on Dec 14 (40 monthly blocks) has the same time, TotalIssuance and runtime
  let same = 0;
  for (const r of NET.rows) {
    const e = SUPPLY_SEED.find((x) => x[0] === r.block);
    if (!e) continue;
    assert.deepEqual([e[1], e[2], e[3]], [r.ts, r.issued, r.spec], `block ${r.block}`);
    same++;
  }
  assert.equal(same, 40);
  // the steps' blocks, to the rao
  const at = (b) => SUPPLY_SEED.find((e) => e[0] === b);
  assert.deepEqual(
    SUPPLY_STEPS.map((st) => [at(st.before)[3], at(st.after)[3], (BigInt(at(st.after)[2]) - BigInt(at(st.before)[2])).toString(), Math.round((at(st.after)[1] - at(st.before)[1]) / 1000)]),
    [
      [145, 146, "-943052405695494", 108],
      [277, 290, "387347560658654", 24],
      [458, 459, "172001936798878", 12],
    ],
  );
  // pure data: no import, nothing read at run time; generated, with the script named
  const text = readFileSync(new URL("../lib/hub/supplySeed.ts", import.meta.url), "utf8");
  assert.ok(!/^import\b/m.test(text) && !text.includes("fetch("));
  assert.match(text, /^\/\/ GENERATED by scripts\/build-supply-seed\.mjs on 2026-12-15 from the Bittensor archive node \(archive\.chain\.opentensor\.ai\);/);
  // the script: the archive node only, one block every 12 s (5 a minute, under the shared budget of about 6)
  const script = readFileSync(new URL("../scripts/build-supply-seed.mjs", import.meta.url), "utf8");
  assert.deepEqual([...new Set([...script.matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]))], ["archive.chain.opentensor.ai"]);
  assert.match(script, /const GAP_MS = 12_000;/);
  assert.match(script, /const LAST_MONTHLY = 9_720_000;/);
});

test("supply line: the seed whole on a cold cache, the archive's newer months added, the snapshot last, never cut", () => {
  const cold = supplyLine([], NOW);
  assert.equal(cold.points.length, 53, "genesis, 45 monthly blocks, the steps' six blocks, the snapshot");
  assert.deepEqual([cold.have, cold.want], [46, 46]);
  assert.equal(cold.points[0].block, GENESIS_BLOCK);
  assert.ok(cold.points.at(-1).now && cold.points.at(-1).block === NOW.block && cold.points.at(-1).issuedTao === NOW.issuedTao);
  assert.ok(cold.points.every((p, i) => i === 0 || (p.block > cold.points[i - 1].block && p.ts > cold.points[i - 1].ts)));
  assert.deepEqual(seedPoints().map((p) => p.block), cold.points.slice(0, -1).map((p) => p.block));
  // the archive's entries for the same blocks change nothing (the same values); its other day blocks are not points
  const warm = supplyLine(netDays(), NOW);
  assert.deepEqual(warm.points, cold.points.map((p) => (p.now ? p : { ...p })));
  // issuance was 7,592,260 τ on Apr 22, 2024 and 6,848,860 on May 24, 2024 (probe P2): the drop between is the
  // Apr 29, 2024 recount, -943,052.4 τ at one block, with a month of emission and staking around it
  const by = (b) => cold.points.find((p) => p.block === b);
  assert.equal(Math.round(by(2_808_000).issuedTao), 7_592_260);
  assert.equal(Math.round(by(3_024_000).issuedTao), 6_848_860);
  assert.equal((by(3_024_000).issuedTao - by(2_808_000).issuedTao).toFixed(1), "-743400.7");
  assert.deepEqual(supplySteps(cold.points), [
    { term: "Apr 29, 2024", text: "-943,052.4 τ, block 2,848,979, runtime 146 recount" },
    { term: "Jul 7, 2025", text: "+387,347.6 τ, block 5,947,549, runtime 290 recount" },
    { term: "Sep 15, 2026", text: "+172,001.9 τ, block 9,075,799, runtime 459 root mint" },
  ]);
  assert.deepEqual(supplyStepsAt(cold.points).map((st) => [st.kind, st.before.spec, st.after.spec]), [
    ["recount", 145, 146],
    ["recount", 277, 290],
    ["root mint", 458, 459],
  ]);
  // a month after the seed: wanted from the archive, left out until read (the line runs on), then in
  const later = { block: 9_940_000, ts: NOW.ts + (9_940_000 - NOW.block) * 12_000, issuedTao: NOW.issuedTao + 108_977 };
  assert.deepEqual(lineBlocks(later.block).monthly.slice(-2), [9_720_000, 9_936_000]);
  // review, Dec 15, 2026: a monthly block is wanted from NET_MARGIN (20) blocks after it, as netPlan reads it; before,
  // the 20 blocks after each showed "46 of 47" with nothing to read
  assert.deepEqual(lineBlocks(9_936_000).monthly.slice(-1), [9_936_000]);
  const early = { block: 9_936_019, ts: later.ts - 3_981 * 12_000, issuedTao: NOW.issuedTao + 107_000 };
  assert.deepEqual([supplyLine([], early).have, supplyLine([], early).want], [46, 46]);
  assert.ok(netPlan(early.block).order.every((b) => b !== 9_936_000));
  const due = { ...early, block: 9_936_020 };
  assert.deepEqual([supplyLine([], due).have, supplyLine([], due).want], [46, 47]);
  assert.ok(netPlan(due.block).order.includes(9_936_000));
  const waiting = supplyLine([], later);
  assert.deepEqual([waiting.points.length, waiting.have, waiting.want], [53, 46, 47]);
  const read = supplyLine([{ block: 9_936_000, ts: later.ts - 4_000 * 12_000, issued: "11937000000000000", stake: null, root: null, beta: null, spec: 510 }], later);
  assert.deepEqual([read.points.length, read.have, read.want], [54, 47, 47]);
  assert.equal(read.points.at(-2).block, 9_936_000);
  // no snapshot: the seed alone
  assert.equal(supplyLine([], null).points.length, 52);
});

test("schedule: from the snapshot at 0.5 τ a block, Halving 2 on Next halving's date, Halving 3 10,500,000 blocks later", () => {
  const h = nextHalving(NOW.issuedTao, 0.5, NOW.ts);
  const s = supplySchedule(NOW, 0.5, Date.UTC(2034, 0, 1));
  assert.equal(s.length, 3);
  assert.deepEqual([s[0].halving, s[0].issuedTao, s[0].block, s[0].ts, s[0].rateAfter], [2, 15_750_000, NOW.block + h.blocks, h.at, 0.25]);
  assert.equal(fullDate(s[0].ts), "Dec 7, 2029");
  assert.deepEqual([s[1].halving, s[1].issuedTao, s[1].block - s[0].block, s[1].rateAfter], [3, 18_375_000, 10_500_000, 0.125]);
  assert.equal(s[1].ts, s[0].ts + 10_500_000 * 12_000);
  assert.equal(fullDate(s[1].ts), "Dec 4, 2033");
  // the end, Jan 1, 2034, at 0.125 τ a block
  const n = Math.floor((Date.UTC(2034, 0, 1) - s[1].ts) / 12_000);
  assert.deepEqual([s[2].halving, s[2].ts, s[2].block, s[2].issuedTao], [undefined, Date.UTC(2034, 0, 1), s[1].block + n, 18_375_000 + n * 0.125]);
  // to Jan 1, 2031 (phones): Halving 2, then the end
  assert.deepEqual(supplySchedule(NOW, 0.5, Date.UTC(2031, 0, 1)).map((x) => x.halving), [2, undefined]);
  // nothing without emission, or with no time ahead
  assert.deepEqual(supplySchedule(NOW, 0, Date.UTC(2034, 0, 1)), []);
  assert.deepEqual(supplySchedule(NOW, 0.5, NOW.ts), []);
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
  // the window's root change leaves the gap day out, as the line does (integration fixes, Dec 15, 2026: it had counted
  // every day, first to last block): here the second day's change alone
  assert.equal(w.root, tao(BigInt(bumped[2].root) - BigInt(bumped[0].root) - p.rootDelta));
  assert.equal(w.root, w.days[1].root);
  assert.equal(w.days[0].rootGap, tao(p.rootDelta), "the gap day keeps its change for the tooltip");
  assert.equal(w.days[1].rootGap, undefined);
  assert.deepEqual(w.rootGapDays, [{ ts: bumped[1].ts, tao: tao(p.rootDelta) }], "the gap day and its change, for How");
});

test("the two edges: root unbooked 10,000 τ is no gap, 10,000 τ and 1 rao is; a pool 0.05 τ off passes, 1 rao more is left out", () => {
  const days = flowDays().slice(0, 2);
  const base = dayPair(days[0], days[1]);
  // root: set the later block's pool so the day's unbooked growth is exactly the target
  const rootAt = (unbookedRao) => {
    const extra = BigInt(unbookedRao) - base.rootUnbooked;
    const b = days[1];
    return dayPair(days[0], { ...b, subnets: b.subnets.map((r) => (r[0] === 0 ? [0, null, r[2], r[3], (BigInt(r[4]) + extra).toString()] : r)) });
  };
  const T = BigInt(1e9);
  for (const [unbooked, gap] of [
    [BigInt(9_999) * T, false],
    [BigInt(ROOT_GAP_TAO) * T, false],
    [BigInt(ROOT_GAP_TAO) * T + BigInt(1), true],
    [BigInt(10_001) * T, true],
  ]) {
    const q = rootAt(unbooked);
    assert.equal(q.rootUnbooked, unbooked);
    assert.equal(q.rootGap, gap, `${unbooked} rao unbooked`);
    assert.ok(q.ok && q.compared === base.compared, "a root gap never touches the subnets");
  }
  // a subnet: set SN4's later pool so its miss against the two counters is exactly the target, either way
  const r0 = days[0].subnets.find((r) => r[0] === 4);
  const r1 = days[1].subnets.find((r) => r[0] === 4);
  const exact = BigInt(r0[4]) + (BigInt(r1[2]) - BigInt(r0[2])) + (BigInt(r1[3]) - BigInt(r0[3]));
  const sn4At = (missRao) => dayPair(days[0], { ...days[1], subnets: days[1].subnets.map((r) => (r[0] === 4 ? [4, r[1], r[2], r[3], (exact + missRao).toString()] : r)) });
  assert.equal(FLOW_CHECK_RAO, BigInt(50_000_000));
  // past 0.05 τ a miss still counts up to 1% of the subnet's flow that day (a short opened and closed inside it,
  // Dec 16, 2026), named as off; 1 rao more is left out of the day
  const flow4 = BigInt(r1[2]) - BigInt(r0[2]);
  const pct = (flow4 < 0n ? -flow4 : flow4) / 100n;
  assert.ok(pct > FLOW_CHECK_RAO + 1n, `SN4's day flow ${flow4} rao is over 5 τ`);
  for (const [miss, state] of [
    [FLOW_CHECK_RAO, "within"],
    [-FLOW_CHECK_RAO, "within"],
    [FLOW_CHECK_RAO + 1n, "off"],
    [-FLOW_CHECK_RAO - 1n, "off"],
    [pct, "off"],
    [-pct, "off"],
    [pct + 1n, "out"],
    [-pct - 1n, "out"],
  ]) {
    const q = sn4At(miss);
    assert.equal(q.failed.includes(4), state === "out", `${miss} rao off`);
    assert.equal(q.off.includes(4), state === "off", `${miss} rao off`);
    assert.equal(q.flows.some((f) => f.netuid === 4), state !== "out");
    assert.equal(q.within, base.within - (state === "within" ? 0 : 1));
    assert.equal(q.compared, base.compared - (state === "out" ? 1 : 0));
    assert.equal(q.ok, true, "one subnet off is counted or left out of the day; the day stays");
  }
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
  assert.equal(w.inCount + w.outCount, w.subnets.length, "in and out add up to the subnets compared");
  assert.equal(w.leftOut, 0);
  assert.equal(w.behind, null);
  // every subnet's pool is its pool at the last day block it was compared at, a replaced one's too (never n/a)
  const lastRows = new Map(days.at(-1).subnets.map((r) => [r[0], r]));
  for (const s of w.subnets.filter((x) => x.current)) assert.equal(s.pool, tao(lastRows.get(s.netuid)[4]), `SN${s.netuid}`);
  const gone = w.subnets.filter((x) => !x.current);
  assert.equal(gone.length, 6, "six netuids replaced in probe P3's window");
  assert.equal(w.replaced, 6);
  assert.equal(w.newSubnets, 10);
  for (const s of gone) assert.ok(Number.isFinite(s.pool) && s.pool > 0, `SN${s.netuid} registered ${s.registeredAt}`);
  // one day block missing: no totals, two gaps on the chart, the days in counted
  const holed = days.filter((d) => d.block !== 9_612_000);
  const g = flowWindow(blocks, holed);
  assert.equal(g.complete, false);
  assert.equal(g.daysIn, 30);
  for (const k of ["net", "inflow", "outflow", "inCount", "outCount", "proto", "root"]) assert.equal(g[k], null, k);
  assert.equal(g.days.filter((d) => d.net === null).length, 2);
  assert.equal(g.days.length, 30, "the gaps keep their place");
  // one subnet far off its counters at one day block (100,000 τ, over 1% of any day's flow): left out of its two
  // days (counted), every other number stays
  const off4 = (d, by = BigInt(1e14)) => ({ ...d, subnets: d.subnets.map((r) => (r[0] === 4 ? [4, r[1], r[2], r[3], (BigInt(r[4]) + by).toString()] : r)) });
  const bad = days.map((d) => (d.block === 9_612_000 ? off4(d) : d));
  const f = flowWindow(blocks, bad);
  assert.equal(f.complete, true);
  assert.equal(f.leftOut, 2);
  assert.equal(f.pairsOk, 30);
  assert.equal(f.days.filter((d) => d.net === null).length, 0);
  const sn4 = (x) => x.subnets.find((s) => s.netuid === 4);
  assert.equal(sn4(f).days, 28);
  assert.equal(days[15].block, 9_612_000);
  const pairs4 = [dayPair(days[14], days[15]), dayPair(days[15], days[16])].map((q) => q.flows.find((x) => x.netuid === 4).rao);
  assert.ok(Math.abs(f.net - (w.net - tao(pairs4[0] + pairs4[1]))) < 1e-6, "the window's net leaves SN4's two days out");
  assert.equal(f.inCount + f.outCount, f.subnets.length);
  assert.deepEqual(f.offBy, []);
  // 0.06 τ off: past 0.05 τ but under 1% of both days' flow, so counted on both days and named; the totals stand
  const near = flowWindow(blocks, days.map((d) => (d.block === 9_612_000 ? off4(d, BigInt(60_000_000)) : d)));
  assert.equal(near.leftOut, 0);
  assert.deepEqual(near.offBy, [{ netuid: 4, days: 2 }]);
  assert.equal(near.net, w.net);
  assert.ok(Math.abs(near.pools - w.pools) < 1e-9, "the pools over both days: 0.06 τ in, 0.06 τ out");
  // most subnets off at one day block (a runtime change): those two days are gaps, the totals wait
  const sys = days.map((d) => (d.block === 9_612_000 ? { ...d, subnets: d.subnets.map((r) => (r[0] > 0 && r[1] !== null ? [r[0], r[1], r[2], r[3], (BigInt(r[4]) + BigInt(1e9)).toString()] : r)) } : d));
  const x = flowWindow(blocks, sys);
  assert.equal(x.complete, false);
  assert.equal(x.net, null);
  assert.equal(x.days.filter((d) => d.net === null).length, 2);
  assert.equal(dayPair(days[14], sys[15]).ok, false);
  // a subnet replaced mid-window counts from its new registration: its old subnet is its own entry
  const rereg = days.map((d, i) => (i >= 20 ? { ...d, subnets: d.subnets.map((r) => (r[0] === 9 ? [9, 9_650_000, r[2], r[3], r[4]] : r)) } : d));
  const r = flowWindow(blocks, rereg);
  const nine = r.subnets.filter((s) => s.netuid === 9);
  assert.equal(nine.length, 2);
  assert.deepEqual(nine.map((s) => s.current).sort(), [false, true]);
  assert.equal(nine.find((s) => s.current).days, 10);
  assert.equal(r.newSubnets, w.newSubnets, "a replaced netuid is not a new one");
  assert.equal(r.replaced, w.replaced + 1);
  // the old subnet: compared up to day block 19 (the pair into 20 changed registration), its pool there
  assert.equal(nine.find((s) => !s.current).pool, tao(days[19].subnets.find((q) => q[0] === 9)[4]), "the old subnet's pool at its last day");
});

test("the window shown: while only the newest day block waits, the whole window one day earlier, named in How", () => {
  const days = flowDays();
  // a day later: the window ends at 9,727,200, not read yet; the 30 pairs a day earlier are all in
  const blocks = [...days.slice(1).map((d) => d.block), 9_727_200];
  assert.equal(flowWindow(blocks, days).complete, false);
  const l = latestFlowWindow(blocks, days);
  assert.equal(l.complete, true);
  assert.equal(l.behind, 9_727_200);
  assert.deepEqual([l.blocks[0], l.blocks.at(-1)], [9_504_000, 9_720_000]);
  assert.equal(l.net.toFixed(1), "-166220.0");
  // any other block missing too: no window a day earlier either, the latest window with its gaps
  const holed = days.filter((d) => d.block !== 9_612_000);
  const h = latestFlowWindow(blocks, holed);
  assert.equal(h.complete, false);
  assert.equal(h.behind, null);
  assert.equal(h.blocks.at(-1), 9_727_200);
  // the newest in but an older one missing: never the day-earlier window (it would hide the newest day)
  const shifted = days.slice(1).map((d) => d.block);
  assert.equal(latestFlowWindow(shifted, holed).behind, null);
  // whole: itself
  assert.equal(latestFlowWindow(days.map((d) => d.block), days).behind, null);
});

// ---------- the Supply and halving panel (lib/hub/charts/supply.ts, _components/SupplyPanel.tsx)

const {
  SUPPLY_END,
  SUPPLY_KEYS,
  SUPPLY_REFS,
  compactTao,
  layoutSupply,
  layoutSupplyUsd,
  signedTao,
  supplyAnswer,
  supplyCap,
  supplyHow,
  supplyTable,
  supplyTiles,
  supplyUsd,
  supplyUsdAnswer,
  supplyUsdHow,
  supplyUsdTable,
  supplyUsdTiles,
  supplySnap,
  supplyView,
  taoCloses,
  usdSchedule,
} = await import("../lib/hub/charts/supply.ts");
const { pickHit } = await import("../lib/hub/viz/model.ts");
const { stakingHow } = await import("../lib/hub/charts/staking.ts");

/** The page's BtNet at the probe's head: every P2 entry. */
const btNet = (drop = () => false) => {
  const plan = netPlan(NOW.block);
  const days = netDays().filter((d) => !drop(d));
  return { head: NOW.block, d30: plan.d30, f30: plan.f30, f90: plan.f90, monthly: plan.monthly, days: days.sort((a, b) => a.block - b.block) };
};
/** btNet with the hub's own first 30D day block (9,511,200; P2's window was 9,504,000), as P2's entry 7,200 blocks on. */
const btNet30 = () => {
  const net = btNet();
  const p2 = net.days.find((d) => d.block === 9_504_000);
  net.days.push({ ...p2, block: net.d30[0], ts: p2.ts + 7_200 * 12_000 });
  return net;
};
const DAY = 86_400_000;
/** The closes the panel values TAO at: the early seed (MEXC) and Hyperliquid's daily candles of Dec 2, 2026. */
const closesDec2 = () => taoCloses({ d0: EARLY_D0, closes: EARLY_TAO }, taoDec2().candles);
const PX = 184.25; // the Dec 2, 2026 candle's close

test("supply panel: five tiles at most, from the snapshot and the 30D day block (block 9,722,045, 0.5 τ a block)", () => {
  const net = btNet30();
  assert.equal(net.d30[0], 9_511_200);
  const v = supplyView(net, NOW, 0.5);
  const tiles = supplyTiles(v);
  assert.equal(tiles.length + 1, 5, "four tiles here plus Market cap");
  assert.deepEqual(
    tiles.map((t) => [t.label, t.value, t.unit ?? null, t.sub ?? null]),
    [
      ["TAO issued", "11,830,008", "τ", "56.33% of 21M"],
      ["Next halving", "Dec 7, 2029", null, "in 1,089 days"],
      ["Yearly inflation", "11.11%", null, "3,600 τ minted a day"],
      ["Net issued 30D", signedTao(v.net30.deltaTao), "τ", `${Math.round(v.net30.perDay).toLocaleString("en-US")} τ a day`],
    ],
  );
  assert.equal(v.net30.from.block, 9_511_200);
  assert.ok(Math.abs(v.minted30 - (NOW.block - 9_511_200) * 0.5) < 1e-6);
  assert.ok(v.paceAt > v.halving.at, "the net pace is under the emission pace");
  assert.deepEqual(tiles.map((t) => t.compact ?? null), [{ text: "11.8M", under: 300 }, null, null, { text: compactTao(v.net30.deltaTao, true), under: 440 }]);
  assert.deepEqual([compactTao(103_073, true), compactTao(-166_220, true), compactTao(11_830_905), compactTao(950)], ["+103K", "-166K", "11.8M", "950"]);
  assert.deepEqual(supplyCap(NOW.issuedTao, 156.2), { cap: "$1.85B", fdv: "$3.28B" });
  assert.equal(supplyCap(NOW.issuedTao, null), null);
  // the line: the seed's 52 points and the snapshot; How names where it starts and how many points are in
  assert.equal(v.line.length, 53);
  assert.deepEqual([v.pointsIn, v.pointsWant], [46, 46]);
  assert.equal(v.steps.length, 3);
  const how = supplyHow(v);
  assert.deepEqual(how.slice(0, 4).map((h) => h.term), ["Block", "Block emission", "To go", "Date at 12 s a block"]);
  assert.equal(how.find((h) => h.term === "To go").text, "3,919,992 τ to 15,750,000");
  assert.ok(how.find((h) => h.term === "Date at 12 s a block").text.startsWith("Dec 7, 2029, "));
  assert.equal(how.find((h) => h.term === "At the 30D net pace").text, fullDate(NOW.ts + (v.halving.toGoTao / v.net30.perDay) * 86_400_000));
  assert.equal(how.find((h) => h.term === "Minted in window").text, `${Math.round(v.minted30).toLocaleString("en-US")} τ`);
  assert.equal(how.find((h) => h.term === "Line from").text, "Finney genesis, Mar 20, 2023, 4,181,330 τ");
  assert.equal(how.find((h) => h.term === "Points").text, "every 216,000 blocks, 46 of 46");
  assert.equal(how.find((h) => h.term === "Schedule").text, "halves at 10.5M, 15.75M, 18.375M, toward 21M");
  // review, Dec 15, 2026: the two marked recounts are not the only ones (every runtime upgrade from mid 2024 into 2026
  // ran migrate_init_total_issuance; archive, Aug 2025: +27,724.3 τ at runtime 297 to 298, +58,403.3 at 298 to 301)
  assert.deepEqual(how.slice(-5), [
    { term: "Apr 29, 2024", text: "-943,052.4 τ, block 2,848,979, runtime 146 recount" },
    { term: "Jul 7, 2025", text: "+387,347.6 τ, block 5,947,549, runtime 290 recount" },
    { term: "Sep 15, 2026", text: "+172,001.9 τ, block 9,075,799, runtime 459 root mint" },
    { term: "Other recounts", text: "each runtime upgrade, mid 2024 into 2026, not marked" },
    { term: "Before Apr 29, 2024", text: "staking and unstaking moved the count" },
  ]);
  for (const h of how) assert.ok(!/[–—]/.test(h.term + h.text) && h.text.length <= 80 && !/\bn\/a\b/.test(h.text), h.term);
  // the table: every point, oldest first, then the schedule's two halvings to Jan 1, 2034
  const tbl = supplyTable(v);
  assert.equal(tbl.rows.length, 53 + 2);
  assert.deepEqual(tbl.rows[0], ["Mar 20, 2023, genesis", "1", "4,181,329.7"]);
  assert.deepEqual(tbl.rows.find((r) => r[1] === "2,848,979"), ["Apr 29, 2024, recount", "2,848,979", "6,695,558.5"]);
  assert.deepEqual(tbl.rows.find((r) => r[1] === "9,075,799"), ["Sep 15, 2026, root mint", "9,075,799", "11,517,224.3"]);
  assert.equal(tbl.rows[52][0], `${fullDate(NOW.ts)}, now`);
  assert.deepEqual(tbl.rows.slice(-2).map((r) => [r[0], r[2]]), [
    ["Dec 7, 2029, schedule", "15,750,000.0"],
    ["Dec 4, 2033, schedule", "18,375,000.0"],
  ]);
  assert.ok(!tbl.rows.flat().some((c) => /n\/a|[–—]/.test(c)));
  assert.match(supplyAnswer(v), /^11,830,008 τ issued at block 9,722,045/);
});

test("supply chart, τ: one unbroken line from genesis, the schedule after Today, thresholds, halvings and steps per width", () => {
  const v = supplyView(btNet(), NOW, 0.5);
  for (const W of [1000, 760, 600, 599, 480, 479, 324]) {
    const m = layoutSupply(v, W);
    const wide = W >= 480;
    const line = m.nodes.filter((n) => n.t === "path" && n.c === "viz-price");
    assert.equal(line.length, 1);
    assert.equal((line[0].d.match(/M/g) || []).length, 1, `${W}: the line is never cut`);
    assert.equal((line[0].d.match(/L/g) || []).length, 52, `${W}: 53 points`);
    assert.equal(m.nodes.filter((n) => n.c === "bt-sup-wash").length, 1);
    const proj = m.nodes.filter((n) => n.c === "bt-sup-proj");
    assert.equal(proj.length, 1);
    const end = m.nodes.find((n) => n.c === "m-price ring2");
    assert.ok(proj[0].d.startsWith(`M${end.cx},${end.cy}`), `${W}: the schedule starts at the snapshot`);
    // the thresholds (Halving 3 from 480 px) and 21M, labelled at the left; their values at the right; no gridlines
    const texts = m.nodes.filter((n) => n.t === "text").map((n) => n.s);
    const refs = wide ? SUPPLY_REFS : SUPPLY_REFS.filter((r) => !r.wide);
    // review, Dec 15, 2026: a threshold's label that would reach Today (and the now point under it) takes its short
    // form; at 324 px "Halving 1 at 10.5M" and its halo covered the now point and cut the Today rule
    for (const r of refs) assert.ok((texts.includes(r.label) || (W < 360 && texts.includes(r.short))) && texts.includes(r.tick), `${W}: ${r.label}`);
    // review, Dec 15, 2026: the thresholds read alike, every one short when any full one would reach Today
    assert.ok(refs.every((r) => texts.includes(r.label)) || refs.every((r) => texts.includes(r.short)), `${W}: ${texts}`);
    if (W === 324) assert.ok(texts.includes("Halving 2") && !texts.includes("Halving 2 at 15.75M"), `${W}: ${texts}`);
    assert.equal(texts.includes("Halving 3 at 18.375M"), wide);
    // each label clear of its own line: the baseline 8 px over it (6 put the halo of "g" across the line), and clear of
    // Today (6 px before its rule, with the 4 px halo)
    const refLines = m.nodes.filter((n) => n.t === "line" && n.c === "viz-ref" && n.y1 === n.y2);
    const todayRule = m.nodes.find((n) => n.t === "line" && n.c === "viz-ref" && n.x1 === n.x2);
    const anyShort = refs.some((r) => {
      const label = m.nodes.find((n) => n.t === "text" && (n.s === r.label || n.s === r.short));
      return label.x + textWidth(r.label, 11, "body") + 4 > todayRule.x1 - 6;
    });
    for (const r of refs) {
      const label = m.nodes.find((n) => n.t === "text" && (n.s === r.label || n.s === r.short));
      assert.ok(refLines.some((l) => Math.abs(l.y1 - 8 - label.y) < 0.11), `${W}: ${label.s} 8 px over its line`);
      assert.ok(label.x + textWidth(label.s, 11, "body") + 4 <= todayRule.x1 - 6 + 0.11, `${W}: ${label.s} clear of Today`);
      assert.equal(label.s, anyShort ? r.short : r.label, `${W}: the full labels where they all fit`);
    }
    assert.equal(m.nodes.filter((n) => n.t === "line" && n.c === "viz-ref").length, refs.length + 1, `${W}: the refs and Today`);
    assert.ok(texts.includes("Today") && texts.includes("0"));
    assert.equal(m.nodes.filter((n) => n.c === "viz-grid").length, 0);
    // halvings: the first on the history, then on the schedule (Halving 3 inside the axis only from 480 px)
    assert.equal(m.nodes.filter((n) => n.c === "bt-sup-ring").length, wide ? 3 : 2);
    // the steps: a ring each at every width, labelled from 600 px (the first from 480)
    assert.equal(m.nodes.filter((n) => n.c === "bt-sup-step").length, 3);
    // Jesus, Dec 15, 2026 ("a small explanation on why it dipped"): the Apr 2024 drop says why at every width, under
    // its ring on the wash: one line from 760 px, two from 480 (540 before the 2 px search), two shorter under that
    const STEP_TEXT = /^(Recount|Root mint|Recount, no TAO burned|no TAO burned|no burn)$/;
    const words = texts.filter((t) => STEP_TEXT.test(t));
    const dropWords = W >= 760 ? ["Recount, no TAO burned"] : W >= 480 ? ["Recount", "no TAO burned"] : ["Recount", "no burn"];
    assert.deepEqual(words, W >= 600 ? [...dropWords, "Recount", "Root mint"] : dropWords, `${W}: ${words}`);
    // review, Dec 15, 2026: no step label on a threshold line (at 1440 px the Jul 2025 "Recount" sat on Halving 1's
    // line; it now goes under its ring, to the right): no line inside its text and halo, 11 px type
    for (const n of m.nodes.filter((n) => n.t === "text" && STEP_TEXT.test(n.s))) {
      for (const l of refLines) assert.ok(l.y1 <= n.y - 8 - 4 - 1 || l.y1 >= n.y + 4 + 1, `${W}: ${n.s} at ${n.x},${n.y} on the line at ${l.y1}`);
      // a word under its ring sits on the wash alone: no halo (it drew a dark box there), a shade lighter than a tick
      // (review, Dec 15, 2026: the tick colour read 4.34:1 on the wash)
      if (n.a !== "middle") assert.equal(n.c, "t-tick bt-sup-why", `${W}: ${n.s}`);
      else assert.equal(n.c, "t-tick bt-sup-why halo", `${W}: ${n.s}`);
    }
    if (W >= 600) assert.ok(m.nodes.some((n) => n.t === "text" && n.s === "Recount" && n.a !== "middle"), `${W}: Jul 2025's word under its ring`);
    // the time axis: years, to Jan 1, 2034 (Jan 1, 2031 under 480 px)
    const years = texts.filter((t) => /^\d{4}$/.test(t));
    assert.deepEqual([years[0], years.at(-1)], ["2024", W >= 760 ? "2033" : wide ? "2032" : "2030"], `${W}: ${years}`);
    // hits: the 53 points with each step's two blocks as one and Halving 1's ring, then the schedule's halvings; the
    // keyboard starts on now
    assert.equal(m.hits.length, 53 - 3 + 1 + (wide ? 2 : 1));
    const ring1 = m.hits.findIndex((h) => h.tip.name === "Dec 15, 2025, Halving 1");
    assert.deepEqual([m.hits[ring1].tip.value, m.hits[ring1].tip.rows.map((r) => r.a)], ["10,500,000 τ", ["block 7,103,975", "0.5 τ a block after"]]);
    assert.ok(m.hits[ring1 - 1].cx < m.hits[ring1].cx && m.hits[ring1].cx < m.hits[ring1 + 1].cx, `${W}: in order`);
    const ringNode = m.nodes.filter((n) => n.c === "bt-sup-ring")[0];
    assert.deepEqual([m.hits[ring1].cx, m.hits[ring1].cy], [ringNode.cx, ringNode.cy], `${W}: on its ring`);
    assert.equal(m.hitMode, "x");
    assert.equal(m.hits[m.start].tip.name, `${fullDate(NOW.ts)}, now`);
    assert.equal(m.hits[0].tip.name, "Mar 20, 2023, Finney genesis");
    // the why first, in the name under the size (review, Dec 15, 2026: it was the third line)
    const step = m.hits.find((h) => h.tip.name === "Apr 29, 2024, recount, no TAO moved");
    assert.deepEqual([step.tip.value, step.dots.length, step.tip.rows.map((r) => r.a)], ["-943,052 τ", 2, ["block 2,848,979", "runtime 145 to 146"]]);
    const mint = m.hits.find((h) => h.tip.name === "Sep 15, 2026, TAO minted into root's pool");
    assert.equal(mint.tip.rows[0].a, "block 9,075,799");
    assert.equal(m.hits.at(-1).tip.name, wide ? "Dec 4, 2033, Halving 3" : "Dec 7, 2029, Halving 2");
    assert.ok(!JSON.stringify(m).includes("gold") && !/[–—]/.test(JSON.stringify(m)));
  }
  assert.equal(layoutSupply({ ...v, line: [] }, 320).nodes[0].s, "No readings");
});

test("supply chart, τ: the drop's words clear of every other label, every threshold, the Today rule and the line, at every width", () => {
  const v = supplyView(btNet(), NOW, 0.5);
  // from 240 px, the narrowest chart (review, Dec 15, 2026: a 320 px phone draws it 254 px wide, and the drop had no
  // words there; the sweep started at 272)
  for (const W of [...Array.from({ length: 146 }, (_, k) => 240 + k * 8), 254]) {
    const m = layoutSupply(v, W);
    const texts = m.nodes.filter((n) => n.t === "text");
    const box = (n) => {
      const w = textWidth(n.s, 11, "body");
      const l = n.a === "middle" ? n.x - w / 2 : n.a === "end" ? n.x - w : n.x;
      return { l, r: l + w, t: n.y - 8, b: n.y + 3 };
    };
    const drop = texts.filter((n) => /^(Recount|Recount, no TAO burned|no TAO burned|no burn)$/.test(n.s) && n.y > 0).slice(0, 2);
    assert.ok(drop.length >= 1 && drop[0].s.startsWith("Recount"), `${W}: the drop is labelled`);
    assert.ok(drop.some((n) => /burn/.test(n.s)), `${W}: the drop says no burn`);
    // the drop's words never overlap another label (each text box, without halos)
    for (const d of drop) {
      const a = box(d);
      for (const n of texts) {
        if (n === d) continue;
        const b = box(n);
        assert.ok(!(a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b), `${W}: "${d.s}" on "${n.s}"`);
      }
    }
    // clear of the thresholds, the Today rule and the line
    const today = m.nodes.find((n) => n.t === "line" && n.c === "viz-ref" && n.x1 === n.x2);
    const refs = m.nodes.filter((n) => n.t === "line" && n.c === "viz-ref" && n.y1 === n.y2);
    const line = m.nodes.find((n) => n.t === "path" && n.c === "viz-price");
    const pts = line.d.replace(/^M/, "").split("L").map((p) => p.split(",").map(Number));
    for (const d of drop) {
      const a = box(d);
      assert.ok(a.r + 4 <= today.x1 - 6 + 0.11, `${W}: "${d.s}" before Today`);
      for (const r of refs) assert.ok(r.y1 < a.t - 1 || r.y1 > a.b + 1, `${W}: "${d.s}" on a threshold`);
      for (let k = 1; k < pts.length; k++) {
        const [x0, y0] = pts[k - 1];
        const [x1, y1] = pts[k];
        for (let j = 0; j <= 24; j++) {
          const px = x0 + ((x1 - x0) * j) / 24;
          const py = y0 + ((y1 - y0) * j) / 24;
          assert.ok(!(px > a.l && px < a.r && py > a.t && py < a.b), `${W}: the line through "${d.s}"`);
        }
      }
    }
  }
});

test("supply chart, τ: a finger reaches every step, Today and each halving (Halving 1 on the history too), at every width", () => {
  // review, Dec 15, 2026: at 390 px the root mint sat 0.05 px from the Sep 15, 2026 monthly point, which won every tap
  // and hover (nearest x, the first on a tie), and the other steps' tap zones were 1 to 2 px wide
  const v = supplyView(btNet(), NOW, 0.5);
  for (const W of [240, 254, 294, 322, 362, 479, 480, 600, 760, 1000, 1304]) {
    const m = layoutSupply(v, W);
    const snap = supplySnap(W);
    assert.equal(snap, W < 480 ? 8 : 5);
    const marked = m.hits.map((h, i) => ({ h, i })).filter(({ h }) => h.snap);
    // three steps, Today, Halving 1 on the history and the schedule's halvings inside the axis
    assert.equal(marked.length, 3 + 1 + 1 + (W >= 480 ? 2 : 1), `${W}`);
    assert.ok(marked.some(({ h }) => h.tip.name === "Dec 15, 2025, Halving 1"), `${W}`);
    for (const { h, i } of marked) {
      // the nearest marked hit wins up to `snap` px either side; every other marked hit is further than that
      const others = marked.filter((o) => o.i !== i).map((o) => o.h.cx);
      for (let dx = 0.5 - snap; dx <= snap - 0.5; dx += 0.5) {
        const x = h.cx + dx;
        if (others.some((ox) => Math.abs(ox - x) <= Math.abs(dx))) continue;
        assert.equal(pickHit(m, x, m.h / 2), i, `${W}: ${h.tip.name} at ${dx} px`);
      }
    }
    const mint = m.hits.findIndex((h) => h.tip.name === "Sep 15, 2026, TAO minted into root's pool");
    assert.equal(pickHit(m, m.hits[mint].cx, m.h / 2), mint, `${W}: the root mint at its own x`);
    // away from every marked hit, the nearest point as before
    const far = m.hits.findIndex((h) => h.tip.name.startsWith("Mar 20, 2023"));
    assert.equal(pickHit(m, m.hits[far].cx, m.h / 2), far);
  }
});

test("supply panel: a cold cache shows the whole seeded line; Net issued 30D left out until its day block is in, never n/a", () => {
  for (const bare of [supplyView(null, NOW, 0.5), supplyView({ ...btNet(), days: [] }, NOW, 0.5)]) {
    assert.equal(bare.line.length, 53);
    assert.deepEqual([bare.pointsIn, bare.pointsWant], [46, 46]);
    assert.equal(bare.steps.length, 3);
    assert.equal(bare.net30, null);
    assert.deepEqual(supplyTiles(bare).map((t) => [t.label, t.value !== null]), [["TAO issued", true], ["Next halving", true], ["Yearly inflation", true]]);
    const how = supplyHow(bare);
    assert.ok(!how.some((h) => h.term === "At the 30D net pace" || h.term === "Minted in window"));
    assert.ok(!how.some((h) => /\bn\/a\b/.test(h.text)));
    assert.equal(how.find((h) => h.term === "Net issued window").text, "from block 9,511,200, not read yet");
    const m = layoutSupply(bare, 390);
    const line = m.nodes.find((n) => n.t === "path" && n.c === "viz-price");
    assert.equal((line.d.match(/M/g) || []).length, 1);
    assert.equal((line.d.match(/L/g) || []).length, 52);
    assert.equal(m.nodes.filter((n) => n.c === "bt-sup-proj").length, 1, "the schedule from the snapshot");
    assert.equal(supplyTable(bare).rows.length, 53 + 2);
  }
  // the 30D day block not in: three tiles here, How names the block
  const no30 = supplyView(btNet(), NOW, 0.5);
  assert.equal(no30.net30, null);
  assert.equal(supplyTiles(no30).length, 3);
  // no runtime emission: no halving date, no schedule, no halving rings on it
  const still = supplyView(null, NOW, 0);
  // review, Dec 15, 2026: the tile is left out, never n/a (StatTiles shows n/a for a null value)
  assert.deepEqual(supplyTiles(still).map((t) => t.label), ["TAO issued", "Yearly inflation"]);
  assert.ok(supplyTiles(still).every((t) => t.value !== null));
  const m0 = layoutSupply(still, 1000);
  assert.equal(m0.nodes.filter((n) => n.c === "bt-sup-proj").length, 0);
  assert.equal(m0.nodes.filter((n) => n.c === "bt-sup-ring").length, 1);
  assert.ok(!supplyHow(still).some((h) => h.term === "To go"));
});

test("supply in $: TAO minted at each day's close from genesis (MEXC, then Hyperliquid), the halving's period split, steps out", () => {
  const closes = closesDec2();
  // the early seed's first day (Mar 4, 2023) to Hyperliquid's last candle (Dec 2, 2026), no day without a close
  assert.equal(closes.d0, EARLY_D0);
  assert.equal(closes.hlFrom, Date.UTC(2024, 1, 19) / DAY);
  assert.equal(closes.hlFrom, EARLY_D0 + EARLY_TAO.length);
  assert.equal(closes.d0 + closes.c.length - 1, Date.UTC(2026, 11, 2) / DAY);
  assert.ok(closes.c.every((c) => c !== null && c > 0));
  assert.equal(taoCloses(null, null), null);
  const v = supplyView(btNet30(), NOW, 0.5);
  const usd = supplyUsd(v, closes);
  // one point per point of the line, the steps' six blocks left out: genesis at $0, the 45 months, the snapshot
  assert.equal(usd.points.length, 47);
  assert.deepEqual([usd.points[0].block, usd.points[0].totalUsd, usd.points[0].from], [GENESIS_BLOCK, 0, null]);
  assert.ok(usd.points.at(-1).now);
  assert.ok(!usd.points.some((p) => SUPPLY_STEPS.some((st) => st.before === p.block || st.after === p.block)));
  // the TAO: block emission from block 1 to the snapshot, 1 τ a block to the first halving, 0.5 after
  const tao = usd.points.reduce((t, p) => t + p.mintedTao, 0);
  assert.equal(tao, FIRST_HALVING.block - 1 + (NOW.block - FIRST_HALVING.block) * 0.5);
  assert.equal(tao, 8_413_009);
  assert.equal(usd.points.find((p) => p.block === 7_128_000).mintedTao, 191_975 + 24_025 * 0.5, "the halving's period");
  // each period, recomputed here day by day: the TAO minted evenly over its time, each UTC day at that day's close
  const closeOn = (d) => closes.c[Math.min(d - closes.d0, closes.c.length - 1)];
  const byHand = (tao, s, e) => {
    let usd = 0;
    for (let t = s; t < e; ) {
      const d = Math.floor(t / DAY);
      const next = Math.min(e, (d + 1) * DAY);
      usd += (tao * (next - t)) / (e - s) * closeOn(d);
      t = next;
    }
    return usd;
  };
  let total = 0;
  for (const p of usd.points.slice(1)) {
    const h = FIRST_HALVING;
    const want =
      p.from.block < h.block && p.block > h.block
        ? byHand(h.block - p.from.block, p.from.ts, h.ts) + byHand((p.block - h.block) * 0.5, h.ts, p.ts)
        : byHand(mintedBetween(p.from.block, p.block), p.from.ts, p.ts);
    assert.ok(Math.abs(p.mintedUsd - want) < 1e-6 * want, `period to ${p.block}`);
    total += want;
    assert.ok(Math.abs(p.totalUsd - total) < 1e-6 * total);
  }
  // against an independent count (block by block, each block's TAO at the close of the UTC day of its time, Dec 15,
  // 2026, HUB-NOTES): Mar 19 to Apr 22, 2024 on Hyperliquid's closes, Apr 19 to May 19, 2023 on MEXC's, the peak
  // period (Feb 16 to Mar 19, 2024: 216,000 τ at $646.93, $139.74M), the halving's period and the total to Dec 14, 2026
  const at = (b) => usd.points.find((p) => p.block === b);
  assert.equal(at(2_808_000).from.block, 2_592_000);
  for (const [b, tao, avg, dollars] of [
    [432_000, 216_000, 43.9408, 9.491e6],
    [2_592_000, 216_000, 646.927, 139.736e6],
    [2_808_000, 216_000, 551.4624, 119.116e6],
    [7_128_000, 203_987.5, 288.6403, 58.879e6],
    [9_720_000, 108_000, 185.9317, 20.081e6],
  ]) {
    assert.equal(at(b).mintedTao, tao);
    assert.ok(Math.abs(at(b).avgClose - avg) < 0.01, `${b}: ${at(b).avgClose}`);
    assert.ok(Math.abs(at(b).mintedUsd - dollars) < 1e3, `${b}: ${at(b).mintedUsd}`);
  }
  assert.equal(at(216_000).mintedTao, 215_999, "block 1 to 216,000");
  assert.ok(Math.abs(usd.points.at(-1).totalUsd - 2_523_053_384) < 2e4);
  assert.equal(compactUsd(usd.points.at(-1).totalUsd), "$2.52B");
  assert.equal(fullDate(usd.peak.ts), "Mar 19, 2024");
  assert.equal(compactUsd(usd.peak.mintedUsd), "$140M");
  // the days after Dec 2 (the fixture's last candle) at Dec 2's close, counted
  assert.equal(usd.filledDays, 12);
  assert.ok(Math.abs(usd.net30.usd - v.net30.deltaTao * byHand(1, v.net30.from.ts, v.net30.to.ts)) < 1e-6 * usd.net30.usd);
  // the closes stop short of genesis: no $ view
  assert.equal(supplyUsd(v, taoCloses(null, taoDec2().candles)), null);
  assert.equal(supplyUsd(v, null), null);
  // the schedule at a price: the dollars so far, then each TAO still to be issued at that price
  const sched = usdSchedule(v, usd, PX, SUPPLY_END.wide);
  assert.deepEqual(sched.map((s) => s.halving), [2, 3, undefined]);
  assert.ok(Math.abs(sched[0].usd - (usd.points.at(-1).totalUsd + (15_750_000 - NOW.issuedTao) * PX)) < 1e-3);
});

test("supply in $: the toggle's tiles, How, table and chart, at $184.25 (the Dec 2 close)", () => {
  const v = supplyView(btNet30(), NOW, 0.5);
  const usd = supplyUsd(v, closesDec2());
  const total = usd.points.at(-1).totalUsd;
  const tiles = supplyUsdTiles(v, usd, PX);
  assert.equal(tiles.length + 1, 5, "four tiles plus Market cap, as in τ");
  assert.deepEqual(
    tiles.map((t) => [t.label, t.short ?? null, t.value, t.sub ?? null, t.live ?? false]),
    [
      ["Minted since Mar 2023", "Minted", compactUsd(total), "at each day's close", false],
      ["Next halving", null, "Dec 7, 2029", "in 1,089 days", false],
      ["Yearly inflation", "Inflation", "$242M", "$663K minted a day", true],
      ["Net issued 30D", "Net 30D", signedCompactUsd(usd.net30.usd), `${usdPrice(usd.net30.avgClose)} avg close`, false],
    ],
  );
  assert.equal(tiles[2].subCompact.text, "$663K a day");
  // one line on phones (it wrapped at 320 and 390 px on the local server, Dec 15, 2026)
  assert.deepEqual(tiles[3].subCompact, { text: `at ${usdPrice(usd.net30.avgClose)}`, under: 520 });
  // the same tiles in τ, and the Market cap the same in both
  assert.deepEqual(supplyTiles(v).map((t) => t.label), ["TAO issued", "Next halving", "Yearly inflation", "Net issued 30D"]);
  const how = supplyUsdHow(v, usd, PX);
  const term = (t) => how.find((h) => h.term === t).text;
  assert.equal(term("TAO price"), "Hyperliquid daily closes from Feb 19, 2024, MEXC TAO/USDT before");
  assert.equal(term("Minted"), "1 τ a block to block 7,103,975, 0.5 τ after");
  assert.equal(term("Since genesis"), `8,413,009 τ, ${compactUsd(total)}`);
  assert.equal(term("Schedule"), "at $184.25, live");
  assert.equal(term("To Halving 2"), `+${compactUsd(v.halving.toGoTao * PX)}, Dec 7, 2029`);
  assert.equal(term("Steps"), "recounts and root mint not in $");
  assert.equal(term("Days without a close"), "12, at the close before");
  // review, Dec 15, 2026: a period is 216,000 blocks (about 30 days, 31.6 for the latest whole one), so not "30 days"
  assert.ok(how.some((h) => h.term === "Peak period") && how.some((h) => h.term === "Latest period"));
  assert.ok(!how.some((h) => /30 days/.test(h.term)));
  for (const h of how) assert.ok(!/[–—]/.test(h.term + h.text) && h.text.length <= 80 && !/\bn\/a\b/.test(h.text), h.term);
  const tbl = supplyUsdTable(v, usd, PX);
  assert.deepEqual(tbl.columns.map((c) => c.label), ["Period end (UTC)", "Minted τ", "Avg close", "Minted $", "Total $"]);
  assert.equal(tbl.rows.length, 46 + 2);
  assert.equal(tbl.rows[0][0], "Apr 19, 2023");
  assert.equal(tbl.rows[45][0], `${fullDate(NOW.ts)}, now`);
  assert.deepEqual(tbl.rows.slice(-2).map((r) => [r[0], r[2]]), [
    ["Dec 7, 2029, schedule", "$184.25"],
    ["Dec 4, 2033, schedule", "$184.25"],
  ]);
  assert.ok(!tbl.rows.flat().some((c) => /n\/a|[–—]/.test(c)));
  assert.match(supplyUsdAnswer(usd, PX), /^\$[\d.]+[KMB] of TAO minted since Finney genesis at each day's close; the schedule at \$184\.25 a TAO\.$/);
  for (const W of [1000, 760, 324]) {
    const m = layoutSupplyUsd(v, usd, PX, W);
    const line = m.nodes.find((n) => n.t === "path" && n.c === "viz-price");
    assert.equal((line.d.match(/M/g) || []).length, 1);
    assert.equal((line.d.match(/L/g) || []).length, 46);
    assert.equal(m.nodes.filter((n) => n.c === "bt-sup-proj").length, 1);
    assert.ok(m.nodes.filter((n) => n.c === "viz-grid").length >= 2, "dollar gridlines");
    assert.equal(m.nodes.filter((n) => n.c === "bt-sup-step").length, 0, "the steps are not minting");
    assert.equal(m.nodes.filter((n) => n.c === "bt-sup-ring").length, W >= 480 ? 2 : 1);
    assert.ok(!m.nodes.some((n) => n.t === "text" && /Halving \d at/.test(n.s)), "no TAO thresholds in $");
    assert.equal(m.hits.length, 47 + (W >= 480 ? 2 : 1));
    assert.equal(m.hits[m.start].tip.name, `${fullDate(NOW.ts)}, now`);
    // Today and the halvings pull the pointer as in τ (review, Dec 15, 2026: 2 px left of Today read the month before)
    const marked = m.hits.map((h, i) => ({ h, i })).filter(({ h }) => h.snap);
    assert.deepEqual(marked.map(({ i }) => i), [m.start, ...m.hits.slice(m.start + 1).map((_, k) => m.start + 1 + k)], `${W}`);
    const snap = supplySnap(W);
    for (const { h, i } of marked) for (const dx of [-snap + 0.5, -2, 0, 2]) assert.equal(pickHit(m, h.cx + dx, m.h / 2), i, `${W}: ${h.tip.name} at ${dx}`);
    assert.ok(!JSON.stringify(m).includes("gold"));
  }
  // the keys, per unit
  assert.deepEqual(Object.values(SUPPLY_KEYS), ["TAO issued", "Schedule", "Halving thresholds", "Minted, $ at each day's close", "Schedule at the live price"]);
});

test("Staking How: Basket index 30D from the archive's first 30D day block; until it is in, the block named", () => {
  const st = { issuedTao: NOW.issuedTao, stakeTao: null, rootTao: 1, taoWeight: null, maxTake: null, minTake: null, betaIndex: null, gate: null, roles: null, registration: null };
  const at = (b) => stakingHow(st, NOW.block, NOW.ts, 0.5, null, b).find((h) => h.term === "Basket index 30D");
  assert.equal(at({ change: 0.000164, from: 9_511_200, read: true }).text, "+0.0164% since block 9,511,200");
  assert.equal(at({ change: null, from: 9_511_200, read: false }).text, "block 9,511,200 not read yet");
  assert.equal(at({ change: null, from: 9_511_200, read: true }), undefined, "a block read without a basket index: no line, never n/a");
  assert.equal(at(null), undefined, "no archive: no line");
});

test("supply panel wiring: one line in BittensorSection after the subnets (Sum of subnet prices) and before Staking, its chip, no gold", () => {
  const sec = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/BittensorSection.tsx", import.meta.url), "utf8");
  assert.equal(sec.match(/<SupplyPanel /g).length, 1);
  assert.ok(sec.indexOf("<SumPanel ") < sec.indexOf("<SupplyPanel ") && sec.indexOf("<SupplyPanel ") < sec.indexOf("<StakingPanel "));
  assert.match(sec, /const BT_CHIPS = \["tao", "subnet-heatmap", "supply", "dca"\];/);
  // the panel gets the TAO daily candles for the $ view (Dec 15, 2026)
  // and the burns page's link for the key's "Burn tracker" (Dec 17, 2026; "All burns" until Dec 18)
  assert.match(sec, /<SupplyPanel d=\{d\} asOf=\{asOf\} btnet=\{props\.btnet\} tao=\{props\.tao\} taoUsd=\{taoUsd\} renderedAt=\{renderedAt\} burnsHref=\{props\.burnsHref\} \/>/);
  const panel = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/SupplyPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /id="supply"/);
  assert.match(panel, /supplyUsd\(view, taoCloses\(\{ d0: EARLY_D0, closes: EARLY_TAO \}, tao\.data\.candles\)\)/);
  assert.match(panel, /<SupplyChart view=\{view\} usd=\{usd\} taoUsd=\{taoUsd\} title="Supply and halving" burnsHref=\{burnsHref\} \/>/);
  const live = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/SupplyLive.tsx", import.meta.url), "utf8");
  for (const src of [panel, live]) assert.ok(!/(?<!Never )gold|[–—]|locked in|forever|for life|lifetime|coming soon/i.test(src));
  assert.match(live, /liveTaoUsd\(taoUsd\.px, taoUsd\.at, hl\)/);
  // Market cap only with a TAO price, left out without one, never n/a (review, Dec 15, 2026)
  assert.match(live, /\.\.\.\(cap \? \[\{ label: "Market cap", short: "Mkt cap", value: cap\.cap, room: servedCap \? \[room\(servedCap\.cap\)\] : undefined, sub: `FDV \$\{cap\.fdv\}` \}\] : \[\]\)/);
  // the τ or $ switch: the section's one choice (the screener's store), $ only with a price and the dollar history;
  // without JavaScript τ only (the $ button hidden, charts-bittensor.css)
  assert.match(live, /import \{ setUnit, useUnit \} from "\.\.\/unitStore";/);
  assert.match(live, /const unit: ScreenerUnit = chosen === "usd" && dollars \? "usd" : "tao";/);
  assert.match(live, /<Seg\s+label="Amounts in"\s+options=\{\[\s+\{ value: "tao", label: "τ" \},\s+\{ value: "usd", label: "\$", disabled: !dollars \},\s+\]\}/);
  assert.match(live, /onChange=\{\(u: ScreenerUnit\) => setUnit\(u\)\}/);
  // a live tile keeps the served text's room, so a tick never widens it
  assert.match(live, /room: s && s\.value \? \[room\(s\.value\)\] : undefined/);
  // the schedule's key is the line's, fainter (hub.css), never dashed
  assert.match(live, /\{ label: SUPPLY_KEYS\.schedule, key: "price", shape: "line", faint: true \}/);
  // both units' keys in one grid cell, the other hidden, so τ to $ never moves the chart (review, Dec 15, 2026: at
  // 390 px the $ key took two lines, the τ key one, and the chart moved 21 px)
  assert.match(live, /<div className="bt-sup-keys">\s*<div className=\{unit === "usd" \? "bt-sup-off" : undefined\} aria-hidden=\{unit === "usd" \? true : undefined\}>/);
  assert.match(live, /<div className=\{unit === "usd" \? undefined : "bt-sup-off"\} aria-hidden=\{unit === "usd" \? undefined : true\}>/);
  assert.equal(live.match(/<Legend\b/g).length, 2);
  assert.match(readFileSync(new URL("../app/(swarm)/swarm/hub/hub.css", import.meta.url), "utf8"), /\.lk-line\.lk-faint \{ border-top-width: 1px; opacity: \.55; \}/);
  // phones: the compact value shown under its width, the full one kept for screen readers
  assert.match(live, /<span className=\{`bt-v bt-v\$\{compact\.under\}`\}>\s*<span className="bt-vf">\{full\}<\/span>\s*<span className="bt-vs" aria-hidden="true">/);
  assert.match(live, /const v = phoneText\(t\.value, t\.compact\);/);
  assert.match(live, /value: tileValue\(t\)/);
  // the subs the same way (integration fixes, Dec 15, 2026: "3,600 τ minted a day" wrapped at 390 px)
  assert.match(live, /sub: t\.sub === undefined \? undefined : phoneText\(t\.sub, t\.subCompact\)/);
  // two rows of tiles on phones (fix round: three under 600 px): the 3 + 2 grid from 879 px down, no 599 px override
  // for five; four tiles one row, two by two under 600 px; the compact values swap in under 440 and 300 px
  const css = readFileSync(new URL("../app/(swarm)/swarm/hub/charts-bittensor.css", import.meta.url), "utf8");
  assert.ok(css.includes('html:not([data-js]) #bittensor .seg button[aria-checked="false"] { display: none; }'));
  for (const c of ["bt-sup-wash", "bt-sup-proj", "bt-sup-step", "bt-sup-ring"]) assert.match(css, new RegExp(`\\.c-svg \\.${c}\\b`), c);
  assert.ok(!/dasharray/.test(css.slice(css.indexOf(".c-svg .bt-sup-proj"), css.indexOf("}", css.indexOf(".c-svg .bt-sup-proj")))));
  assert.ok(css.includes(".bt-sup-keys { display: grid; flex: 1 1 auto; min-width: 0; }\n.bt-sup-keys > * { grid-area: 1 / 1; min-width: 0; }\n.bt-sup-keys > .bt-sup-off { visibility: hidden; }"));
  const chain = css.slice(css.indexOf("Chain track, B3 and B6"));
  assert.match(chain, /@container \(max-width: 879px\) \{\n {2}\.bt-supply \.tiles\[data-n="5"\] \{ grid-template-columns: repeat\(6, minmax\(0, 1fr\)\); \}/);
  assert.ok(!/@container \(max-width: 599px\) \{[^}]*\.bt-supply \.tiles\[data-n="5"\]/.test(chain), "no 2-column override for five tiles");
  assert.match(chain, /\.bt-supply \.tiles\[data-n="4"\] \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
  assert.match(chain, /\.bt-supply \.bt-vs \{ display: none; \}/);
  assert.match(chain, /@container \(max-width: 439px\) \{\n {2}\.bt-supply \.bt-v440 > \.bt-vf \{ position: absolute;[^}]*clip: rect\(0 0 0 0\);[^}]*\}\n {2}\.bt-supply \.bt-v440 > \.bt-vs \{ display: inline; \}/);
  assert.match(chain, /@container \(max-width: 299px\) \{\n {2}\.bt-supply \.bt-v300 > \.bt-vf \{ position: absolute;[^}]*\}\n {2}\.bt-supply \.bt-v300 > \.bt-vs \{ display: inline; \}/);
});

test("the pool tax burn's key links to the burns page in both keys, τ and $ (Dec 17, 2026)", () => {
  const page = readFileSync(new URL("../app/(swarm)/swarm/hub/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<BittensorSection [^>]*burnsHref=\{links\.burns\} \/>/);
  const live = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/SupplyLive.tsx", import.meta.url), "utf8");
  // the key's last item, after the label and value pairs: one link, the arrow drawn by the stylesheet
  assert.match(live, /function BurnKey\(\{ line, href \}: \{ line: BurnKeyLine; href: string \}\)/);
  assert.match(live, /\)\)\}\s*<li className="bt-burn-go">\s*<a href=\{href\}>Burn tracker<\/a>\s*<\/li>\s*<\/ul>/);
  // the words once in the code, its comments left out (BurnKey's doc comment names them too): a second link, as JSX text,
  // a {"Burn tracker"} string or an attribute, fails
  const liveCode = live.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  assert.equal((liveCode.match(/Burn tracker/g) || []).length, 1, "one link, in BurnKey");
  // the τ key and the $ key (the τ line when there is no dollar line) each render BurnKey with the link
  assert.ok(live.includes("{burnTao ? <BurnKey line={burnTao} href={burnsHref} /> : null}"));
  assert.ok(live.includes("{burnUsd ? <BurnKey line={burnUsd} href={burnsHref} /> : burnTao ? <BurnKey line={burnTao} href={burnsHref} /> : null}"));
  assert.equal((live.match(/<BurnKey /g) || []).length, 3);
  const css = readFileSync(new URL("../app/(swarm)/swarm/hub/charts-bittensor.css", import.meta.url), "utf8");
  assert.match(css, /\.bt-burn-go a::after \{[^}]*mask:/);
  assert.ok(!/gold|#F5C542/i.test(css.slice(css.indexOf(".bt-burn-go"), css.indexOf("}", css.lastIndexOf(".bt-burn-go")))));
});

test("stake flow panel 30D and 90D: 30 and 90 days, totals and table only when whole, gaps on the chart, How to the letter", async () => {
  const { windowView, stakeFlowTiles, stakeFlowViews, firstFlowWindow, layoutFlowDays } = await import("../lib/hub/charts/stakeFlow.ts");
  // probe P3's 31 day blocks (30 pairs) as the 30D window; 9,504,000 with P2's TotalStake for root's share then
  const p2 = NET.rows.find((r) => r.block === 9_504_000);
  const days = flowDays().map((d) => (d.block === 9_504_000 ? { ...d, stake: p2.stake } : d));
  const blocks = days.map((d) => d.block);
  const net = { head: NOW.block, d30: blocks, f30: blocks, f90: flowBlocks(NOW.block, 90), monthly: [], days };
  const root = { rootTao: tao(HEAD.root), stakeTao: tao(HEAD.stake) };
  const v = windowView("30D", net, [{ netuid: 9, name: "nine" }], root);
  // probe P3's window: net -166,220.0 τ, chain flow +96,345.9 τ, root +159,326.23 τ, in over 35 subnets, out over 108
  assert.equal(v.ok, true);
  assert.equal(v.net.toFixed(1), "-166220.0");
  assert.equal(v.proto.toFixed(1), "96345.9");
  assert.equal(v.root.toFixed(2), "159326.23");
  assert.equal(v.inCount, 35);
  assert.equal(v.outCount, 108);
  assert.equal(v.days.length, 30);
  // How, to the letter: 30 days (was 29), the counts adding up (35 + 108 = 143), root to now and root's share
  assert.deepEqual(v.how, [
    { term: "Window", text: "block 9,504,000 to 9,720,000, 30 days" },
    { term: "Times", text: `${utcTime(days[0].ts)} to ${utcTime(days[30].ts)}` },
    { term: "Day blocks in", text: "31 of 31" },
    { term: "Days compared", text: "30 of 30" },
    { term: "Pool check", text: "every compared subnet within 0.05 τ" },
    { term: "Flow", text: "stake in minus stake out, τ; not price" },
    { term: "Subnets compared", text: "143" },
    { term: "New in window", text: "10, counted from their registration" },
    { term: "Replaced in window", text: "6 netuids, old and new subnet apart" },
    { term: "Root gaps", text: "0 days over 10,000 τ unbooked" },
    { term: "Root TAO to now", text: "+170,826 τ since block 9,504,000" },
    { term: "Root share", text: "75.18% now, 73.73% at block 9,504,000" },
  ]);
  assert.equal(v.inCount + v.outCount, Number(v.how.find((h) => h.term === "Subnets compared").text));
  // a subnet whose flow is exactly 0 over the window (SN86's old subnet over the 90D window at build) is counted apart
  const flatNine = days.map((d) => ({ ...d, subnets: d.subnets.map((r) => (r[0] === 9 ? [9, r[1], "5", "0", "1000000000000"] : r)) }));
  const fv = windowView("30D", { ...net, days: flatNine }, null, null);
  const flatCount = fv.table.rows.filter((r) => r[1] === "0.0").length;
  assert.equal(flatCount, 1);
  assert.equal(fv.how.find((h) => h.term === "Subnets compared").text, `${fv.inCount + fv.outCount + flatCount}, ${flatCount} with no flow`);
  assert.ok(!v.how.some((h) => h.term === "Root TAO 30D"), "root to now is named for its span, never the tile's term");
  // the tiles: dollars at the TAO price, counts under In and Out with τ, Pools under Chain flow, every tone set
  const tiles = stakeFlowTiles(v, 150, root.rootTao / root.stakeTao);
  assert.deepEqual(
    tiles.map((t) => [t.label, t.value, t.unit ?? null, t.tone ?? null, t.sub ?? null]),
    [
      ["Net flow 30D", "-166,220", "τ", "down", "-$24.9M"],
      ["In and out", null, null, null, null],
      ["Chain flow 30D", "+96,346", "τ", "up", "Pools -69,874 τ"],
      ["Root TAO 30D", "+159,326", "τ", "up", "75.2% of stake"],
    ],
  );
  assert.deepEqual(
    tiles[1].cols.map((c) => [c.key, c.short, c.value, c.unit, c.tone, c.sub]),
    [
      ["Stake in", "In", "+16.6K", "τ", "up", "35 subnets"],
      ["Stake out", "Out", "-183K", "τ", "down", "108 subnets"],
    ],
  );
  assert.equal(stakeFlowTiles(v, null, null)[0].sub, undefined, "no dollars without a price");
  // the table: every compared subnet, a replaced one by its registration with its pool at its last day, never n/a
  assert.equal(v.table.caption, "Stake flow of every compared subnet over 30 days, block 9,504,000 to 9,720,000, largest inflow first");
  assert.equal(v.table.rows.length, 143);
  assert.ok(v.table.rows.some((r) => r[0] === "SN9 nine"));
  assert.deepEqual(v.table.rows.find((r) => r[0] === "SN7, registered 2,627,691"), ["SN7, registered 2,627,691", "-152.2", "-1.6", "8", "5,202"]);
  assert.ok(!v.table.rows.some((r) => r.includes("n/a") || r.includes("")), "no n/a, no empty cell");
  // 90D with 31 of its 91 day blocks in: no totals, no table rows (never a partial sum), How says how many are in
  const v90 = windowView("90D", net, null, root);
  assert.equal(v90.ok, false);
  assert.equal(v90.net, null);
  assert.equal(v90.table.rows.length, 0);
  assert.equal(v90.table.caption, "Stake flow over 90D, block 9,072,000 to 9,720,000: 31 of 91 day blocks in");
  assert.deepEqual(v90.how.slice(0, 4), [
    { term: "Window", text: "block 9,072,000 to 9,720,000, 90 days" },
    { term: "Day blocks in", text: "31 of 91" },
    { term: "Days compared", text: "30 of 90" },
    { term: "Pool check", text: "every compared subnet within 0.05 τ" },
  ]);
  assert.ok(!v90.how.some((h) => ["Subnets compared", "New in window", "Root gaps"].includes(h.term)), "no partial counts");
  // no n/a tile (Dec 16, 2026): a window that is not whole has no tile at all (its tab cannot be chosen either)
  assert.deepEqual(stakeFlowTiles(v90, 150, 0.75), []);
  // the four views: 1D and 7D's How say how many of the 91 are in; the first window is 1D, else the first whole one
  const views = stakeFlowViews({ flows: null, headTs: null, subnets: null, root, net });
  assert.deepEqual(views["1D"].how.at(-1), { term: "30D and 90D", text: "31 of 91 day blocks in" });
  assert.equal(firstFlowWindow(views), "30D", "1D not read: the first whole window");
  assert.equal(firstFlowWindow({ ...views, "1D": { ...views["1D"], ok: true } }), "1D");
  assert.equal(firstFlowWindow({ ...views, "30D": v90 }), "1D", "none whole: 1D (no tile without a number)");
  // the newest day block not read yet: the whole window a day earlier, named in How
  const later = { ...net, f30: [...blocks.slice(1), 9_727_200] };
  const l = windowView("30D", later, null, null);
  assert.equal(l.ok, true);
  assert.equal(l.net.toFixed(1), "-166220.0");
  assert.equal(l.how.find((h) => h.term === "Newest day block").text, "9,727,200, not read yet");
  assert.equal(l.how.find((h) => h.term === "Window").text, "block 9,504,000 to 9,720,000, 30 days");
  // one subnet far off its counters at one day block (100,000 τ): left out of its two days, counted in How, the
  // window stays whole
  const offAt = (by) => days.map((d) => (d.block === 9_612_000 ? { ...d, subnets: d.subnets.map((r) => (r[0] === 4 ? [4, r[1], r[2], r[3], (BigInt(r[4]) + by).toString()] : r)) } : d));
  const o = windowView("30D", { ...net, days: offAt(BigInt(1e14)) }, null, null);
  assert.equal(o.ok, true);
  assert.equal(o.how.find((h) => h.term === "Pool check").text, "2 subnet days over 0.05 τ");
  // each left-out subnet named with its days (Dec 16, 2026), and why; no Shorts line for a window before shorting
  assert.equal(o.how.find((h) => h.term === "Left out").text, "SN4 2 days: pool off by over 1 τ and 1% of the day's flow, no position open");
  assert.ok(!o.how.some((h) => h.term === "Shorts" || h.term.startsWith("Pool off")), "the window ends before shorting went live");
  // 0.06 τ off: counted on both days, named
  const o2 = windowView("30D", { ...net, days: offAt(BigInt(60_000_000)) }, null, null);
  assert.equal(o2.how.find((h) => h.term === "Pool check").text, "2 subnet days over 0.05 τ");
  assert.equal(o2.how.find((h) => h.term === "Pool off, under 1 τ or 1% of flow").text, "SN4 2 days; counted");
  assert.ok(!o2.how.some((h) => h.term === "Left out"));
  assert.equal(o2.net, v.net);
  assert.ok(!v.how.some((h) => h.term === "Left out" || h.term === "Shorts" || h.term.startsWith("Pool off")), "nothing left out: no such line");
  // the Sep 15 to 16, 2026 reconciliation as a root gap: named with its day and size
  const extra = BigInt("168020000000000");
  const gapDays = days.map((d, i) => (i < 10 ? d : { ...d, root: (BigInt(d.root) + extra).toString(), subnets: d.subnets.map((r) => (r[0] === 0 ? [0, null, r[2], r[3], (BigInt(r[4]) + extra).toString()] : r)) }));
  const rg = windowView("30D", { ...net, days: gapDays }, null, null);
  const delta = tao(BigInt(gapDays[10].root) - BigInt(gapDays[9].root));
  assert.equal(rg.how.find((h) => h.term === "Root gaps").text, `1 day over 10,000 τ unbooked, left out: ${utcDay(days[10].ts)} +${Math.round(delta).toLocaleString("en-US")} τ`);
  // the Root TAO tile leaves that day out, as root's line does (integration fixes, Dec 15, 2026)
  assert.ok(Math.abs(rg.root - (v.root - tao(BigInt(days[10].root) - BigInt(days[9].root)))) < 1e-6, `${rg.root}`);
  // one day block missing: two gaps on the chart, no totals, How says how many are in
  const holed = { ...net, days: days.filter((d) => d.block !== blocks[10]) };
  const h = windowView("30D", holed, null, null);
  assert.equal(h.ok, false);
  assert.equal(h.net, null);
  assert.deepEqual(stakeFlowTiles(h, 300, 0.75), [], "no tile without its number");
  assert.equal(h.days.filter((d) => d.net === null).length, 2);
  assert.equal(h.how.find((h2) => h2.term === "Day blocks in").text, "30 of 31");
  const m = layoutFlowDays(h.days, 1100);
  assert.equal(m.hits.length, 30);
  assert.ok(m.nodes.some((n) => n.c === "viz-gap"));
  assert.equal(m.nodes.filter((n) => n.t === "rect" && /^m-(long|short)$/.test(n.c)).length, 28);
  const rootLine = m.nodes.find((n) => n.c === "viz-line s-cat1");
  assert.ok((rootLine.d.match(/M/g) || []).length >= 2, "root's line breaks at the gap, never interpolated");
  // nothing read (a cold cache): the plan's counts, no check that did not run
  const cold = windowView("90D", { ...net, days: [] }, null, null);
  assert.equal(cold.net, null);
  assert.ok(!cold.how.some((x) => x.term === "Days compared" || x.term === "Pool check" || /\b0 of 0\b/.test(x.text)));
  assert.equal(cold.how.find((x) => x.term === "Day blocks in").text, "0 of 91");
  const empty = windowView("90D", null, null, null);
  assert.equal(empty.net, null);
  assert.equal(layoutFlowDays(empty.days, 320).nodes[0].s, "No days in yet");
});

test("stake flow wiring: one line right under Sum of subnet prices, then Subnet shorts, Supply and Staking (Jesus's order, Dec 16, 2026), ids flows and supply, four windows, default 1D, never before Jun 30", () => {
  const sec = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/BittensorSection.tsx", import.meta.url), "utf8");
  assert.equal(sec.match(/<StakeFlowPanel /g).length, 1);
  const at = ["<SumPanel ", "<StakeFlowPanel ", "<ShortsPanel ", "<SupplyPanel ", "<StakingPanel "].map((el) => sec.indexOf(el));
  for (let i = 1; i < at.length; i++) assert.ok(at[i - 1] > 0 && at[i - 1] < at[i], `panel ${i} in place`);
  // nothing between Sum of subnet prices and Stake flow, or between Supply and halving and Staking, but the order note
  assert.ok(!/<[A-Z]\w+Panel /.test(sec.slice(at[0] + 1, at[1])) && !/<[A-Z]\w+Panel /.test(sec.slice(at[3] + 1, at[4])));
  const panel = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/StakeFlowPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /id="flows"/);
  assert.match(panel, /capped\(getSubnetRecent\(\), WAIT_MS\)/);
  const client = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/StakeFlow.tsx", import.meta.url), "utf8");
  // the first window is 1D, else the first whole one; a window that is not whole is never offered (no n/a tiles)
  assert.match(client, /const first = firstFlowWindow\(views\);\n {2}const \[win, setWin\] = useState<FlowWin>\(first\);/);
  assert.match(client, /const options = FLOW_WINDOWS\.map\(\(w\) => \(\{ value: w, label: w, disabled: w !== first && !views\[w\]\.ok \}\)\);/);
  assert.match(client, /<Seg label="Window" options=\{options\} value=\{win\} onChange=\{setWin\} \/>/);
  // In and out carry their unit like the other tiles
  assert.match(client, /c\.value !== null && c\.unit \? \(\s*<>\s*\{c\.value\} <TileUnit>\{c\.unit\}<\/TileUnit>/);
  // a cold cache (the plan, no entries) gives no window, and no age from the day blocks
  assert.match(panel, /const netIn = net && net\.days\.length \? net : null;/);
  assert.match(panel, /ok \|\| netIn\n\s*\? stakeFlowViews\(/);
  // the loader hands the plan on a cold cache instead of an error (the panels say what is in)
  const src = readFileSync(new URL("../lib/hub/sources-net.ts", import.meta.url), "utf8");
  assert.ok(!/throw new Error\(`bt net: none of the/.test(src));
  assert.match(src, /return \{ data: \{ head, d30: plan\.d30, f30: plan\.f30, f90: plan\.f90, monthly: plan\.monthly, days \}, asOf \};/);
  // the table's subnet names on one line (they broke mid-word on phones): the table scrolls in its own box
  const css = readFileSync(new URL("../app/(swarm)/swarm/hub/charts-bittensor.css", import.meta.url), "utf8");
  assert.match(css, /\.bt-flow \.tv tbody th \{ white-space: nowrap; overflow-wrap: normal; \}/);
  for (const src of [panel, client]) assert.ok(!/(?<!Never )gold|[–—]|locked in|forever|for life|lifetime|coming soon/i.test(src));
  assert.equal(FLOWS_FROM_TS, Date.UTC(2026, 5, 30));
});
