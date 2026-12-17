// Stake flow after runtime 508 (Dec 17, 2026; Jesus: "the stake flow isn't showing data atm"). The live 1D read "Pool
// check 4 of 139 within 0.05 τ, counters off, no flows shown". Runtime 508 (first executed block 9,737,441) brought a
// per-block pool liquidity tax (subtensor v508 coinbase/pool_liquidity_tax.rs): once root set
// SubtensorModule.PoolLiquidityTaxBps to 1,800 (block 9,737,500), every block from 9,737,501 burns the same share of
// every non-root pool and books it on neither SubnetTaoFlow nor SubnetProtocolFlow. So every pool fell short of its
// counters by about 0.054% a day, and the guard (lib/hub/subnetFlows.ts flowGuard) hid 1D, 7D and the 30D and 90D day
// pair across that day. The upgrade itself moved nothing, and SubnetTaoFlow is still exactly stake in minus stake out;
// the pool check now adds the modelled tax back (poolTaxFractionQ64, POOL_TAX_RATES, windowTax, poolTaxRao) and keeps
// the guard.
//
// Fixture: bt-flows-tax-2026-12-17.json.gz, read from archive.chain.opentensor.ai with plain JSON-RPC and the spec 508
// codecs (design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Stake flow after runtime 508"): every netuid registered at the
// head, its counters, pool, registration and Lending books, at the live 1D and 7D starts (9,734,452 and 9,691,352), the
// day blocks 9,734,400 and 9,741,600, the upgrade (9,737,440 to 9,737,442), the rate's block (9,737,500), 9,737,741 and
// the head then (9,741,752); and block 9,737,501's 139 PoolLiquidityTaxed events.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  FLOW_CHECK_RAO,
  POOL_TAX_ITEM,
  POOL_TAX_RATES,
  POOL_TAX_SPEC,
  VALUE_NETUID,
  buildFlows,
  classifyMiss,
  flowBetween,
  flowGuard,
  flowsOn,
  poolTaxFractionQ64,
  poolTaxRao,
  poolTaxRateAt,
  scheduleTax,
  shortsExplain,
  windowFlows,
  windowTax,
} from "../lib/hub/subnetFlows.ts";
import { recentView, stakeFlowTiles, windowView } from "../lib/hub/charts/stakeFlow.ts";
import { checkNetDay, dayPair, flowWindow, parseNetDaySeed } from "../lib/hub/supply.ts";
import { readSubnetMapsAt } from "../lib/hub/bittensorReader.ts";
import { builderFromMetadata, createRpc } from "../lib/hub/chain.ts";
import { NET_DAY_SEED } from "../lib/hub/netDaySeed.ts";
import { poolTaxCanary } from "../scripts/build-netday-seed.mjs";

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const FX = gz("bt-flows-tax-2026-12-17.json.gz");
const at = (block) => FX.blocks.find((b) => b.block === block);
const rowOf = (block, n) => at(block).rows.find((r) => r[0] === n);
const F1800 = 1_392_988_409_289n;
const HEAD = 9_741_752;
const D1 = 9_734_452;
const W1 = 9_691_352;

/**
 * A block's readings as the reader's maps (bigints, as the codecs give them): the counters, the Lending books and the
 * pool tax's rate (`bps`: the rate read there, null: a runtime without the item, so not in the maps); the head's with
 * the other items.
 */
function maps(block, head = false, bps = at(block).bps) {
  const m = { SubnetTaoFlow: [], SubnetProtocolFlow: [], SubnetTAO: [] };
  const books = ["Lending.ShortLiftTotal", "Lending.ShortProceedsTotal", "Lending.SyntheticOutstanding", "Lending.LongLiftTotal"];
  for (const k of books) m[k] = [];
  for (const r of at(block).rows) {
    m.SubnetTaoFlow.push([r[0], BigInt(r[2])]);
    m.SubnetProtocolFlow.push([r[0], BigInt(r[3])]);
    m.SubnetTAO.push([r[0], BigInt(r[4])]);
    books.forEach((k, i) => m[k].push([r[0], BigInt(r[5 + i])]));
  }
  if (bps !== null) m[POOL_TAX_ITEM] = [[VALUE_NETUID, bps]];
  if (head) {
    m.NetworkRegisteredAt = at(block).rows.filter((r) => r[1] !== null).map((r) => [r[0], BigInt(r[1])]);
    for (const k of ["SubnetVolume", "RootProp", "FirstEmissionBlockNumber", "SubtokenEnabled", "NetworkRegistrationAllowed"]) m[k] = [];
  }
  return m;
}

/** buildFlows over the fixture: head, 1D start, 7D start (null: not read); `rates` the rate read at [start, head]. */
function flowsAt(head, d1, w1, { rates, warned = [], edit } = {}) {
  const netuids = at(head).rows.map((r) => r[0]);
  const raw = {
    netuids,
    head: maps(head, true, rates ? rates[1] : at(head).bps),
    anchor: d1 ? maps(d1, false, rates ? rates[0] : at(d1).bps) : null,
    week: w1 ? maps(w1, false, rates ? rates[0] : at(w1).bps) : null,
  };
  if (edit) edit(raw);
  const warn = console.warn;
  console.warn = (m) => warned.push(m);
  try {
    return buildFlows(raw, head, d1 ? { block: d1, ts: at(d1).ts } : null, w1 ? { block: w1, ts: at(w1).ts } : null);
  } finally {
    console.warn = warn;
  }
}

/** A fixture block as a day-block entry (lib/hub/supply.ts NetDay), as the hub's own day read keeps it. */
function netDayAt(block) {
  const b = at(block);
  return {
    block,
    ts: b.ts,
    issued: b.totalIssuance,
    stake: b.totalStake,
    root: rowOf(block, 0)[4],
    beta: null,
    spec: b.spec,
    subnets: b.rows.filter((r) => r[0] === 0 || r[1] !== null).map((r) => [r[0], r[1], r[2], r[3], r[4]]),
    lending: b.rows.filter((r) => [r[7], r[8], r[5], r[6]].some((v) => v !== "0")).map((r) => [r[0], r[7], r[8], r[5], r[6]]),
  };
}

/** Pool change minus both counters' changes over (a, b], rao (negative: the pool lost TAO the counters never booked). */
function residual(a, b, n) {
  const x = rowOf(a, n);
  const y = rowOf(b, n);
  return BigInt(y[4]) - BigInt(x[4]) - (BigInt(y[2]) - BigInt(x[2])) - (BigInt(y[3]) - BigInt(x[3]));
}
const open = (block, n) => {
  const r = rowOf(block, n);
  return BigInt(r[7]) > 0n || BigInt(r[8]) > 0n;
};
const abs = (x) => (x < 0n ? -x : x);
const howOf = (v) => Object.fromEntries(v.how.map((h) => [h.term, h.text]));

test("pool tax: the runtime's per-block fraction, ported, and the rate's schedule as read on the chain", () => {
  // pool_liquidity_tax_fraction_q64(1800), the runtime's own Q64 maths: 7.5514e-8 a block
  assert.equal(poolTaxFractionQ64(1800), F1800);
  const per = Number(F1800) / 2 ** 64;
  assert.ok(Math.abs(1 - (1 - per) ** 2_628_000 - 0.18) < 1e-9, "18% a year over the runtime's 2,628,000 blocks");
  assert.ok(Math.abs(1 - (1 - per) ** 7200 - 0.000543553) < 1e-9, "0.0544% a day");
  assert.equal(poolTaxFractionQ64(0), 0n);
  assert.equal(poolTaxFractionQ64(9000), poolTaxFractionQ64(5000), "capped at 5,000 bps as the runtime");
  assert.ok(poolTaxFractionQ64(1900) > F1800);
  // the schedule: 0 until the Sudo call's block, 1,800 from it, as the archive reads at each block of the fixture
  assert.deepEqual(POOL_TAX_RATES, [{ setAt: 9_737_500, bps: 1800 }]);
  assert.deepEqual(FX.set9737500, [{ type: "PoolLiquidityTaxBpsSet", value: { bps: 1800 } }]);
  for (const b of FX.blocks) assert.equal(poolTaxRateAt(b.block), b.bps, `block ${b.block}`);
  assert.deepEqual(
    FX.blocks.map((b) => [b.block, b.spec]),
    [[9_691_352, 499], [9_734_400, 507], [9_734_452, 507], [9_737_440, 507], [9_737_441, 508], [9_737_442, 508], [9_737_500, 508], [9_737_741, 508], [9_741_600, 508], [9_741_752, 508]],
  );
  // the taxed blocks of a window (start, end]: from 9,737,501 on
  assert.deepEqual(scheduleTax(9_737_442, 9_737_741), { k: F1800 * 241n, bps: 1800, from: 9_737_501, read: false });
  assert.deepEqual(scheduleTax(9_737_500, 9_737_501), { k: F1800, bps: 1800, from: 9_737_501, read: false });
  assert.deepEqual(scheduleTax(9_737_441, 9_737_500), { k: 0n, bps: 1800, from: null, read: false });
  assert.deepEqual(scheduleTax(D1, HEAD), { k: F1800 * 4252n, bps: 1800, from: 9_737_501, read: false });
  assert.deepEqual(scheduleTax(9_737_741, HEAD), { k: F1800 * 4011n, bps: 1800, from: 9_737_742, read: false });
});

test("pool tax: block 9,737,501's 139 PoolLiquidityTaxed events are the model on the pools at 9,737,500 (116 to the rao, 137 within 2 rao)", () => {
  const pools = new Map(at(9_737_500).rows.map((r) => [r[0], BigInt(r[4])]));
  assert.equal(FX.events9737501.length, 139);
  assert.ok(!FX.events9737501.some(([n]) => n === 0), "root is not taxed");
  assert.deepEqual(
    FX.events9737501.map(([n]) => n),
    at(9_737_500).rows.filter((r) => r[0] !== 0 && r[1] !== null).map((r) => r[0]),
    "every other registered subnet is",
  );
  let exact = 0;
  let near = 0;
  let sum = 0n;
  for (const [n, burned] of FX.events9737501) {
    // floor(SubnetTAO x f / 2^64); the block's own coinbase adds a little to the pool before the tax
    const d = BigInt(burned) - ((pools.get(n) * F1800) >> 64n);
    if (d === 0n) exact++;
    if (abs(d) <= 2n) near++;
    sum += BigInt(burned);
  }
  assert.equal(exact, 116);
  assert.equal(near, 137);
  assert.equal(sum, 140_400_832n, "0.1404 TAO in the block");
  // poolTaxRao over one block: the mean pool times f; over SN51's 9,737,442 to 9,737,741, 241 blocks
  const t0 = BigInt(rowOf(9_737_442, 51)[4]);
  const t1 = BigInt(rowOf(9_737_741, 51)[4]);
  const { tax, slack } = poolTaxRao(t0, t1, F1800 * 241n);
  assert.equal(tax, ((t0 + t1) * F1800 * 241n) >> 65n);
  assert.equal(slack, (abs(t1 - t0) * F1800 * 241n) >> 65n);
  assert.ok(abs(residual(9_737_442, 9_737_741, 51) + tax) <= FLOW_CHECK_RAO + slack, "SN51's -3.26 τ miss is its tax");
  assert.deepEqual(poolTaxRao(t0, t1, 0n), { tax: 0n, slack: 0n });
});

test("runtime 508: the upgrade itself moved nothing (9,737,440 to 9,737,442, every subnet to the rao), the tax not yet on", () => {
  for (const [a, b] of [[9_737_440, 9_737_441], [9_737_441, 9_737_442]]) {
    for (const r of at(b).rows) {
      if (r[0] === 0 || r[1] === null) continue;
      assert.equal(residual(a, b, r[0]), 0n, `SN${r[0]} over ${a} to ${b}`);
    }
    const f = flowsAt(b, a, null);
    assert.equal(flowsOn(f, "d1"), true);
    assert.deepEqual(f.check.d1, { compared: 139, within: 139 });
    assert.equal(f.sums.d1.tax, undefined, "no taxed block, no Pool tax");
  }
});

test("runtime 508: without the tax added back the guard hid the live 1D, 7D and the window after the switch (as the live page read)", () => {
  // rates read 0 at both ends: the window is taken as untaxed (windowTax: the ends agree), today's rule before the fix
  const warned = [];
  const f = flowsAt(HEAD, D1, W1, { rates: [0, 0], warned });
  assert.equal(flowsOn(f, "d1"), false);
  assert.equal(flowsOn(f, "w1"), false);
  assert.deepEqual(f.check.d1, { compared: 139, within: 4 }, "the live page's 4 of 139");
  assert.ok(f.rows.every((r) => r[3] === null && r[4] === null));
  assert.ok(warned.some((w) => /1D pool check: 4 of 139 subnets within 0\.05 TAO, counters off, no flows shown/.test(w)));
  assert.ok(warned.some((w) => /the pool tax rate reads 0 bps at both ends, POOL_TAX_RATES says 0 and 1800; the rate read is used/.test(w)));
  // every books-free miss is negative, about f x taxed blocks x its pool
  const k = F1800 * 4252n;
  let clean = 0;
  for (const r of at(HEAD).rows) {
    if (r[0] === 0 || r[1] === null || r[1] > D1 || open(D1, r[0]) || open(HEAD, r[0])) continue;
    const resid = residual(D1, HEAD, r[0]);
    const { tax } = poolTaxRao(BigInt(rowOf(D1, r[0])[4]), BigInt(r[4]), k);
    if (abs(resid) > FLOW_CHECK_RAO) {
      clean++;
      assert.ok(resid < 0n, `SN${r[0]}: the pool lost TAO`);
      assert.ok(abs(resid + tax) < abs(resid), `SN${r[0]}: the tax explains most of it`);
    }
  }
  assert.ok(clean >= 79, `${clean} books-free misses`);
});

test("runtime 508: the live 1D's start to the fixture's head (9,734,452 to 9,741,752) and 7D (9,691,352 to it) show again, each flow SubnetTaoFlow's change", () => {
  const warned = [];
  const f = flowsAt(HEAD, D1, W1, { warned });
  assert.equal(flowsOn(f, "d1"), true);
  assert.equal(flowsOn(f, "w1"), true);
  assert.deepEqual(f.check.d1, { compared: 139, within: 66 });
  assert.deepEqual(f.leftOut.d1, [137], "SN137: -1.28 τ, no position open, over 1 τ and 1% of its flow");
  assert.equal(f.off.d1.length, 72);
  assert.deepEqual(f.check.w1, { compared: 136, within: 64 });
  assert.deepEqual(f.leftOut.w1, [61, 104]);
  // the tax over the counted pools, the rate and the first taxed block
  assert.deepEqual(f.sums.d1.tax, { tao: 595.963672694, bps: 1800, from: 9_737_501 });
  assert.deepEqual(f.sums.w1.tax, { tao: 594.0816963, bps: 1800, from: 9_737_501 });
  assert.ok(warned.some((w) => /1D pool check: 66 of 139 subnets within 0\.05 TAO, after 595\.963672694 TAO of pool tax; /.test(w)));
  assert.ok(!warned.some((w) => /pool tax rate reads/.test(w)), "the rates read agree with the schedule");
  // no flow moves: each counted subnet's is its SubnetTaoFlow change, to the rao; the pools hold the tax
  for (const [win, from, col] of [["d1", D1, 3], ["w1", W1, 4]]) {
    let net = 0n;
    let pools = 0n;
    for (const r of f.rows) {
      if (typeof r[col] !== "number") continue;
      const d = BigInt(rowOf(HEAD, r[0])[2]) - BigInt(rowOf(from, r[0])[2]);
      assert.equal(r[col], Number(d) / 1e9, `${win} SN${r[0]}`);
      net += d;
      pools += BigInt(rowOf(HEAD, r[0])[4]) - BigInt(rowOf(from, r[0])[4]);
    }
    assert.equal(f.sums[win].poolTao, Number(pools) / 1e9, `${win} pools`);
    assert.ok(Number(net) !== 0);
  }
  // the panel: Pool check after the pool tax, its Pool tax line, every tile with a number
  const subnets = at(HEAD).rows.filter((r) => r[0] > 0 && r[1] !== null).map((r) => ({ netuid: r[0], name: `n${r[0]}`, poolTao: Number(BigInt(r[4])) / 1e9, registeredAt: r[1] }));
  const v = recentView("1D", f, at(HEAD).ts, subnets, null, null);
  assert.equal(v.ok, true);
  const how = howOf(v);
  assert.equal(how["Pool check"], "66 of 139 within 0.05 τ after the pool tax");
  assert.equal(how["Pool tax"], "-596 τ on the subnets compared, 18% a year from block 9,737,501");
  assert.equal(how["Left out"], "SN137: pool off by over 1 τ and 1% of the flow, no position open");
  assert.equal(stakeFlowTiles(v, null, null).length, 4);
  assert.ok(!JSON.stringify(v).includes("n/a"));
  assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(v.how)));
  const w = howOf(recentView("7D", f, at(HEAD).ts, subnets, null, null));
  assert.equal(w["Pool check"], "64 of 136 within 0.05 τ after the pool tax");
  assert.equal(w["Pool tax"], "-594 τ on the subnets compared, 18% a year from block 9,737,501");
});

test("runtime 508: a window wholly after the switch, and one before it, read as before", () => {
  // 9,737,442 to 9,737,741 (241 taxed blocks): 133 of 139 within, every books-free subnet among them
  const a = flowsAt(9_737_741, 9_737_442, null);
  assert.equal(flowsOn(a, "d1"), true);
  assert.deepEqual(a.check.d1, { compared: 139, within: 133 });
  assert.deepEqual(a.leftOut.d1, []);
  assert.ok(a.off.d1.every((n) => open(9_737_442, n) || open(9_737_741, n)));
  // 9,737,741 to the head, every block taxed: the Pool tax line has no first block (the window's own first)
  const b = flowsAt(HEAD, 9_737_741, null);
  assert.equal(flowsOn(b, "d1"), true);
  assert.deepEqual(b.check.d1, { compared: 139, within: 90 });
  assert.equal(b.sums.d1.tax.from, 9_737_742);
  assert.equal(howOf(recentView("1D", b, at(HEAD).ts, null, null, null))["Pool tax"], "-560 τ on the subnets compared, 18% a year");
  // all on 507, before the tax: unchanged (79 of 139, SN104 left out), no Pool tax line
  const c = flowsAt(9_737_440, D1, null);
  assert.deepEqual(c.check.d1, { compared: 139, within: 79 });
  assert.deepEqual(c.leftOut.d1, [104]);
  assert.equal(c.sums.d1.tax, undefined);
  const how = howOf(recentView("1D", c, at(9_737_440).ts, null, null, null));
  assert.equal(how["Pool check"], "79 of 139 within 0.05 τ");
  assert.equal(how["Pool tax"], undefined);
});

test("runtime 508: the guard still hides a window whose counters are really off, and one whose tax rate is not known", () => {
  // a counter that books wrongly: every books-free subnet's SubnetTaoFlow 2 τ more at the head (its pool unchanged)
  const shove = (raw) => {
    const clean = new Set(at(HEAD).rows.filter((r) => !open(D1, r[0]) && !open(HEAD, r[0])).map((r) => r[0]));
    raw.head.SubnetTaoFlow = raw.head.SubnetTaoFlow.map(([n, v]) => [n, clean.has(n) ? v + 2_000_000_000n : v]);
  };
  const off = flowsAt(HEAD, D1, null, { edit: shove });
  assert.equal(flowsOn(off, "d1"), false);
  assert.ok(off.check.d1.within < 20);
  // 0.2 τ more on the books-free subnets that balance after the tax: ten of them, and the window still shows with those
  // ten out of the check; all 66, and the guard hides it
  const k = scheduleTax(D1, HEAD).k;
  const balanced = at(HEAD).rows
    .filter((r) => r[0] !== 0 && r[1] !== null && rowOf(D1, r[0])[1] === r[1] && !open(D1, r[0]) && !open(HEAD, r[0]))
    .filter((r) => {
      const { tax, slack } = poolTaxRao(BigInt(rowOf(D1, r[0])[4]), BigInt(r[4]), k);
      return abs(residual(D1, HEAD, r[0]) + tax) <= FLOW_CHECK_RAO + slack;
    })
    .map((r) => r[0]);
  assert.equal(balanced.length, 66);
  const nudge = (pick) => (raw) => {
    raw.head.SubnetTaoFlow = raw.head.SubnetTaoFlow.map(([n, v]) => [n, pick.has(n) ? v + 200_000_000n : v]);
  };
  const ten = flowsAt(HEAD, D1, null, { edit: nudge(new Set(balanced.slice(0, 10))) });
  assert.equal(flowsOn(ten, "d1"), true);
  assert.deepEqual(ten.check.d1, { compared: 139, within: 56 });
  const all = flowsAt(HEAD, D1, null, { edit: nudge(new Set(balanced)) });
  assert.equal(flowsOn(all, "d1"), false);
  assert.deepEqual(all.check.d1, { compared: 139, within: 0 });
  // a rate the schedule does not explain (0 at the start, 2,000 at the head): not shown, said in the log and in How
  const warned = [];
  const unknown = flowsAt(HEAD, D1, null, { rates: [0, 2000], warned });
  assert.equal(flowsOn(unknown, "d1"), false);
  assert.equal(unknown.sums.d1.tax, null);
  assert.ok(warned.some((w) => /the pool tax rate reads 0 bps at block 9734452 and 2000 at 9741752, which POOL_TAX_RATES does not explain; no flows shown/.test(w)));
  const v = recentView("1D", unknown, at(HEAD).ts, null, null, null);
  assert.equal(v.ok, false);
  assert.equal(howOf(v)["Pool check"], "pool tax rate not known for the window, no flows shown");
  assert.equal(howOf(v)["Pool tax"], undefined);
  assert.deepEqual(stakeFlowTiles(v, null, null).map((t) => t.label), ["Root TAO 1D"], "no flow tile, never n/a");
  // a runtime without the item (no rate read): the schedule
  const none = flowsAt(HEAD, D1, null, { rates: [null, null] });
  assert.deepEqual(none.check.d1, { compared: 139, within: 66 });
  assert.equal(flowsOn(none, "d1"), true);
});

/** windowFlows over the fixture with the console's warnings kept out (`edit` changes the head's maps first). */
function checkAt(label, head, start, edit) {
  const h = maps(head, true);
  if (edit) edit(h);
  const reg = new Map(at(head).rows.filter((r) => r[1] !== null).map((r) => [r[0], BigInt(r[1])]));
  const warn = console.warn;
  console.warn = () => {};
  try {
    return windowFlows(label, h, maps(start), { block: start }, at(head).rows.map((r) => r[0]), reg, head);
  } finally {
    console.warn = warn;
  }
}

test("runtime 508: the tax added back also counts in the vote of the subnets with a position open, whose short books then explain their miss", () => {
  // 1D: the guard's 107 balanced are the 66 within (every one books-free) and 41 with a position whose resid, the tax
  // added back, their short books explain (7 without it); 17 books-free off
  const d1 = checkAt("1D", HEAD, D1);
  assert.deepEqual([d1.within, d1.lending.length, d1.votes], [66, 56, { in: 107, out: 17 }]);
  const w1 = checkAt("7D", HEAD, W1);
  assert.deepEqual([w1.within, w1.votes, w1.ok], [64, { in: 107, out: 20 }, true]);
  // 0.2 τ more on 40 of the 66 balanced books-free subnets: 26 + 41 balanced against 17 + 40 off, still shown (with the
  // positions' votes not counted it would be 26 + 7 against 57, hidden); on 50 of them, 16 + 41 against 67: hidden
  const k = scheduleTax(D1, HEAD).k;
  const balanced = at(HEAD)
    .rows.filter((r) => r[0] !== 0 && r[1] !== null && rowOf(D1, r[0])[1] === r[1] && !open(D1, r[0]) && !open(HEAD, r[0]))
    .filter((r) => {
      const { tax, slack } = poolTaxRao(BigInt(rowOf(D1, r[0])[4]), BigInt(r[4]), k);
      return abs(residual(D1, HEAD, r[0]) + tax) <= FLOW_CHECK_RAO + slack;
    })
    .map((r) => r[0]);
  const nudge = (count) => (m) => {
    const pick = new Set(balanced.slice(0, count));
    m.SubnetTaoFlow = m.SubnetTaoFlow.map(([n, v]) => [n, pick.has(n) ? v + 200_000_000n : v]);
  };
  const forty = checkAt("1D", HEAD, D1, nudge(40));
  assert.deepEqual([forty.votes, forty.ok], [{ in: 67, out: 57 }, true]);
  const fifty = checkAt("1D", HEAD, D1, nudge(50));
  assert.deepEqual([fifty.votes, fifty.ok], [{ in: 57, out: 67 }, false]);
  // the day across the switch: 106 balanced (67 within, the rest explained) against 18 off, SN11 among them
  const p = dayPair(netDayAt(9_734_400), netDayAt(9_741_600));
  assert.deepEqual([p.votes, p.ok], [{ in: 106, out: 18 }, true]);
  // its Pools stay the raw SubnetTAO change over the subnets counted (the tax is in the check, never in the sums)
  let pools = 0n;
  for (const f of p.flows) pools += BigInt(rowOf(9_741_600, f.netuid)[4]) - BigInt(rowOf(9_734_400, f.netuid)[4]);
  assert.equal(p.pools, pools);
  // the model's slack widens both checks by exactly its own amount
  const tol = FLOW_CHECK_RAO;
  assert.equal(shortsExplain(tol + 10n, 0n, false), false);
  assert.equal(shortsExplain(tol + 10n, 0n, false, 10n), true);
  assert.equal(shortsExplain(tol + 11n, 0n, false, 10n), false);
  assert.equal(shortsExplain(0n, 0n, true, 10n), false, "a long open: never explained");
  assert.equal(classifyMiss(tol + 10n, 0n, false, false, 10n).within, true);
  assert.equal(classifyMiss(tol + 10n, 0n, false, false, 9n).within, false);
});

test("pool tax: a schedule of several rows (the next one added by hand): each row from its block, a row that turns it off", () => {
  const F2000 = poolTaxFractionQ64(2000);
  const R = [
    { setAt: 1_000, bps: 1800 },
    { setAt: 2_000, bps: 2000 },
    { setAt: 3_000, bps: 0 },
  ];
  assert.deepEqual([999, 1_000, 1_999, 2_000, 2_999, 3_000].map((b) => poolTaxRateAt(b, R)), [0, 1800, 1800, 2000, 2000, 0]);
  assert.deepEqual(scheduleTax(500, 3_500, R), { k: F1800 * 1000n + F2000 * 1000n, bps: 0, from: 1_001, read: false });
  // a row's own block still burns at the rate before it (the Sudo call runs after that block's block_step)
  assert.deepEqual(scheduleTax(1_999, 2_000, R), { k: F1800, bps: 2000, from: 2_000, read: false });
  assert.deepEqual(scheduleTax(2_000, 2_001, R), { k: F2000, bps: 2000, from: 2_001, read: false });
  assert.deepEqual(scheduleTax(2_500, 3_500, R), { k: F2000 * 500n, bps: 0, from: 2_501, read: false });
  assert.deepEqual(scheduleTax(3_000, 3_500, R), { k: 0n, bps: 0, from: null, read: false });
  // 1D and 7D across a change the rows have: the schedule; the same reads with the rows not added yet: unknown
  assert.deepEqual(windowTax(1_500, 2_500, 1800, 2000, R), scheduleTax(1_500, 2_500, R));
  assert.equal(windowTax(1_500, 2_500, 1800, 2000, [{ setAt: 1_000, bps: 1800 }]), null);
  assert.deepEqual(windowTax(2_100, 2_500, 2000, 2000, [{ setAt: 1_000, bps: 1800 }]), { k: F2000 * 400n, bps: 2000, from: 2_101, read: true });
  // the chain's own schedule, and the runtime it was checked on
  assert.deepEqual(scheduleTax(D1, HEAD), scheduleTax(D1, HEAD, POOL_TAX_RATES));
  assert.equal(POOL_TAX_SPEC, 508);
  assert.ok(FX.blocks.every((b) => b.spec <= POOL_TAX_SPEC));
});

test("pool tax: the seed script refuses a head rate the rows do not have, and notes a runtime newer than the model's", () => {
  const head = { number: HEAD, spec: 508 };
  assert.deepEqual(poolTaxCanary(1800, head), { fail: [], notes: [] });
  const changed = poolTaxCanary(2000, head);
  assert.equal(changed.fail.length, 1);
  assert.match(changed.fail[0], /reads 2000 bps at the head \(9741752\), POOL_TAX_RATES says 1800: add a row/);
  assert.equal(poolTaxCanary(null, head).fail.length, 1, "a runtime without the item while the rows say 1,800");
  assert.deepEqual(poolTaxCanary(0, { number: 9_737_499, spec: 508 }), { fail: [], notes: [] });
  const newer = poolTaxCanary(1800, { number: HEAD, spec: 509 });
  assert.deepEqual(newer.fail, []);
  assert.match(newer.notes[0], /runtime 509, newer than 508.*POOL_TAX_SPEC/);
  assert.ok(![...changed.fail, ...newer.notes].some((t) => /[\u2013\u2014]/.test(t)));
  // the pool tax burn (Dec 17, 2026): RemovalMode at the head, read Burn, must stay what Supply's How says
  assert.deepEqual(poolTaxCanary(1800, head, "Burn"), { fail: [], notes: [] });
  const recycle = poolTaxCanary(1800, head, "Recycle");
  assert.equal(recycle.fail.length, 1);
  assert.match(recycle.fail[0], /removal mode reads Recycle at the head \(9741752\), lib\/hub\/poolBurn.ts POOL_TAX_REMOVAL_MODE says Burn/);
  assert.ok(!/[\u2013\u2014]/.test(recycle.fail[0]));
  assert.equal(poolTaxCanary(1800, head, null).fail.length, 1, "no such item");
});

test("runtime 508: windowTax takes the schedule when the rates read agree with it, one rate read at both ends, else none", () => {
  const k = (start, end) => scheduleTax(start, end).k;
  assert.deepEqual(windowTax(D1, HEAD, 0, 1800), scheduleTax(D1, HEAD));
  assert.deepEqual(windowTax(D1, HEAD, null, 1800), scheduleTax(D1, HEAD), "a rate not read: the schedule");
  assert.deepEqual(windowTax(D1, HEAD, 0n, 1800n), scheduleTax(D1, HEAD), "u16 as a bigint");
  assert.deepEqual(windowTax(9_737_741, HEAD, 1800, 1800), { k: k(9_737_741, HEAD), bps: 1800, from: 9_737_742, read: false });
  // root set another rate before the window and no row says so yet: that rate over the whole window
  assert.deepEqual(windowTax(9_737_741, HEAD, 2000, 2000), { k: poolTaxFractionQ64(2000) * 4011n, bps: 2000, from: 9_737_742, read: true });
  assert.deepEqual(windowTax(9_737_741, HEAD, 0, 0), { k: 0n, bps: 0, from: null, read: true });
  // the ends differ where the schedule does not: unknown
  assert.equal(windowTax(9_737_741, HEAD, 1800, 2000), null);
  assert.equal(windowTax(D1, HEAD, 0, 2000), null);
  assert.deepEqual(windowTax(D1, HEAD, -1, 70_000), scheduleTax(D1, HEAD), "not a u16: not read");
});

test("runtime 508: the 30D and 90D day pair across the switch (9,734,400 to 9,741,600) stands with the tax added back", () => {
  const a = netDayAt(9_734_400);
  const b = netDayAt(9_741_600);
  assert.equal(checkNetDay(a), true);
  assert.equal(checkNetDay(b), true);
  // without the tax (the check as it was): 13 subnets in (books-free and balanced, or the short books explain the
  // miss), 81 out, the guard fails
  const short = (block, n) => BigInt(rowOf(block, n)[5]) + BigInt(rowOf(block, n)[6]);
  let cleanIn = 0;
  let cleanOut = 0;
  for (const r of b.subnets) {
    if (r[0] === 0 || rowOf(9_734_400, r[0])[1] !== r[1]) continue;
    const r0 = rowOf(9_734_400, r[0]);
    const got = flowBetween({ flow: BigInt(r0[2]), proto: BigInt(r0[3]), tao: BigInt(r0[4]) }, { flow: BigInt(r[2]), proto: BigInt(r[3]), tao: BigInt(r[4]) });
    const books = open(9_734_400, r[0]) || open(9_741_600, r[0]);
    const longOpen = BigInt(r0[8]) > 0n || BigInt(rowOf(9_741_600, r[0])[8]) > 0n;
    const explained = books && shortsExplain(residual(9_734_400, 9_741_600, r[0]), short(9_741_600, r[0]) - short(9_734_400, r[0]), longOpen);
    const c = classifyMiss(got.miss, got.rao, books, explained);
    if (c.guard === "in") cleanIn++;
    else if (c.guard === "out") cleanOut++;
  }
  assert.deepEqual([cleanIn, cleanOut, flowGuard(cleanIn, cleanOut)], [13, 81, false]);
  const p = dayPair(a, b);
  assert.equal(p.ok, true);
  assert.equal(p.within, 67);
  assert.deepEqual(p.failed, [11], "SN11 -13.9 τ, no position open at either day block");
  assert.equal(p.compared, 138);
  assert.equal(p.taxFrom, 9_737_501);
  assert.equal(Number(p.tax) / 1e9, 568.368920733, "the tax over the pools counted (SN11's 6.67 τ left out with it)");
  let taxed = 0n;
  for (const f of p.flows) taxed += poolTaxRao(BigInt(rowOf(9_734_400, f.netuid)[4]), BigInt(rowOf(9_741_600, f.netuid)[4]), scheduleTax(9_734_400, 9_741_600).k).tax;
  assert.equal(p.tax, taxed);
  // the day's flow is every counted subnet's SubnetTaoFlow change
  let net = 0n;
  for (const f of p.flows) net += BigInt(rowOf(9_741_600, f.netuid)[2]) - BigInt(rowOf(9_734_400, f.netuid)[2]);
  assert.equal(p.net, net);
  // as a window: whole, with the Pool tax in How
  const w = flowWindow([9_734_400, 9_741_600], [a, b]);
  assert.equal(w.complete, true);
  assert.deepEqual(w.tax, { tao: 568.368920733, bps: 1800, from: 9_737_501 });
  const net2 = { head: 9_741_855, d30: [], f30: [9_734_400, 9_741_600], f90: [9_734_400, 9_741_600], monthly: [], days: [a, b] };
  const v = windowView("30D", net2, null, null);
  assert.equal(v.ok, true);
  const how = howOf(v);
  assert.equal(how["Pool check"], `${p.off.length + 1} subnet days over 0.05 τ after the pool tax`);
  assert.equal(how["Pool tax"], "-568 τ on the subnets compared, 18% a year from block 9,737,501");
  assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(v.how)));
  // a pair before the switch: no tax, no Pool tax line
  const before = dayPair(netDayAt(9_734_400), netDayAt(9_737_440));
  assert.deepEqual([before.tax, before.taxFrom], [0n, null]);
});

test("runtime 508: the committed seed's reads of the fixture's day blocks are the same values (two independent reads)", () => {
  const { days } = parseNetDaySeed(NET_DAY_SEED);
  let compared = 0;
  for (const block of [9_734_400, 9_741_600]) {
    const d = days.find((x) => x.block === block);
    if (!d) continue; // a later refresh has moved past it
    compared++;
    const mine = netDayAt(block);
    const seeded = new Map(d.subnets.map((r) => [r[0], r]));
    for (const r of mine.subnets) assert.deepEqual(seeded.get(r[0]), r, `${block} SN${r[0]}`);
    assert.deepEqual(d.lending, mine.lending, `${block} books`);
    assert.equal(d.spec, mine.spec);
  }
  if (compared) {
    // and the seed's pair across the switch stands (scripts/build-netday-seed.mjs prints SN11 left out of it)
    const p = dayPair(days.find((x) => x.block === 9_734_400), days.find((x) => x.block === 9_741_600));
    if (p) {
      assert.equal(p.ok, true);
      assert.deepEqual(p.failed, [11]);
    }
  }
});

test("runtime 508: the reader asks a StorageValue's one key in the same storage call and keeps it under VALUE_NETUID", async () => {
  // a stand-in builder: one map keyed by netuid, one value (len 0), as @polkadot-api's buildStorage gives them
  const store = {
    SubnetTAO: { len: 1, keys: { enc: (n) => `0xaa${n.toString(16).padStart(4, "0")}` }, value: { dec: (h) => BigInt(parseInt(h.slice(2), 16)) }, fallback: 0n },
    PoolLiquidityTaxBps: { len: 0, keys: { enc: (...args) => (args.length ? "0xbad" : "0xbb") }, value: { dec: (h) => parseInt(h.slice(2), 16) }, fallback: 0 },
  };
  const b = { buildStorage: (pallet, item) => (pallet === "SubtensorModule" && store[item] ? store[item] : (() => { throw new Error("no such item"); })()) };
  const asked = [];
  const answer = { "0xaa0001": "0x10", "0xaa0002": null, "0xbb": "0x708" };
  const rpc = {
    batch: async () => [],
    batchSettled: async (calls) =>
      calls.map(([, [keys, hash]]) => {
        asked.push(keys);
        return { ok: true, result: [{ block: hash, changes: keys.map((k) => [k, answer[k] ?? null]) }] };
      }),
  };
  const [m] = await readSubnetMapsAt(rpc, b, [{ hash: "0x01", items: ["SubnetTAO", POOL_TAX_ITEM, "Lending.SyntheticOutstanding"] }], [1, 2]);
  assert.deepEqual(asked, [["0xaa0001", "0xaa0002", "0xbb"]], "one key for the value, in the same call; an item the metadata lacks is not asked");
  assert.deepEqual(m, { SubnetTAO: [[1, 16n], [2, 0n]], [POOL_TAX_ITEM]: [[VALUE_NETUID, 1800]] });
  // the rate in bytes these codecs cannot read: left out alone (the flows then use the schedule), the maps still stand;
  // a per-subnet value that does not decode still drops the whole hash
  const strict = (h) => {
    if (!/^0x[0-9a-f]+$/.test(h)) throw new Error("bad bytes");
    return parseInt(h.slice(2), 16);
  };
  store.PoolLiquidityTaxBps.value.dec = strict;
  answer["0xbb"] = "0xzz";
  const warned = [];
  const warn = console.warn;
  console.warn = (w) => warned.push(w);
  try {
    const [bad] = await readSubnetMapsAt(rpc, b, [{ hash: "0x03", items: ["SubnetTAO", POOL_TAX_ITEM] }], [1, 2]);
    assert.deepEqual(bad, { SubnetTAO: [[1, 16n], [2, 0n]], [POOL_TAX_ITEM]: [] });
    assert.ok(warned.some((w) => /PoolLiquidityTaxBps did not decode at 0x03; left out/.test(w)));
    store.SubnetTAO.value.dec = (h) => BigInt(strict(h));
    answer["0xaa0001"] = "0xzz";
    const [gone] = await readSubnetMapsAt(rpc, b, [{ hash: "0x04", items: ["SubnetTAO", POOL_TAX_ITEM] }], [1, 2]);
    assert.equal(gone, null);
  } finally {
    console.warn = warn;
  }
  // the real runtime 507 metadata has no such item: the maps hold none and the check takes the schedule
  const B507 = builderFromMetadata(gz("bt-shorts-9732052.json.gz").metadata);
  const keys = [];
  const rpc507 = createRpc({
    urls: ["https://archive.example"],
    gapMs: 0,
    deadline: Date.now() + 10_000,
    post: async (url, body) => {
      const calls = JSON.parse(body);
      for (const c of calls) keys.push(c.params[0].length);
      return { status: 200, text: JSON.stringify(calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: [{ block: c.params[1], changes: c.params[0].map((k) => [k, null]) }] }))) };
    },
  });
  const [m507] = await readSubnetMapsAt(rpc507, B507, [{ hash: "0x02", items: ["SubnetTAO", POOL_TAX_ITEM] }], [1, 2, 3]);
  assert.deepEqual(keys, [3]);
  assert.deepEqual(Object.keys(m507), ["SubnetTAO"]);
});
