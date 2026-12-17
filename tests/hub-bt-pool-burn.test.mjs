// The pool tax burn (Dec 17, 2026; Jesus: "can u calculate burn from this new tax?"). Runtime 508's pool liquidity tax
// burns 18% a year of every non-root pool's TAO, a share every block from block 9,737,501; the chain keeps no total of
// it, so Supply and halving models it (lib/hub/poolBurn.ts, lib/hub/subnetFlows.ts windowBurn) from pools the page
// already reads. design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Pool tax burn".
//
// Fixture: bt-pool-burn-2026-12-17.json.gz, read from archive.chain.opentensor.ai with plain JSON-RPC and the spec 508
// codecs on Dec 17, 2026: every netuid's SubnetTAO, registration and SubnetAlphaIn at block 9,737,500 (the rate's
// block) with TotalTaoBurned, RemovalMode, PoolLiquidityTaxBps and both issuances; at three blocks N (9,738,500,
// 9,739,550, 9,742,475) every pool and SubnetAlphaIn at N - 1, block N's PoolLiquidityTaxed events, RemovalMode, the
// rate and TotalTaoBurned at N - 1 and N; and every pool at the head then (9,743,364) with TotalTaoBurned.
// bt-flows-tax-2026-12-17.json.gz is Stake flow's fixture (tests/hub-bt-flows-tax.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { POOL_TAX_FLOOR_RAO, POOL_TAX_ITEM, POOL_TAX_RATES, VALUE_NETUID, buildFlows, poolTaxFractionQ64, poolTaxRao, scheduleTax, windowBurn, windowFlows } from "../lib/hub/subnetFlows.ts";
import { burnSince, pointOfDay, pointOfRows, pointOfSnapshot, poolBurnView, spanBurn, taxedBlocks } from "../lib/hub/poolBurn.ts";
import { POOL_TAX_START_META, POOL_TAX_START_POOLS } from "../lib/hub/poolTaxStart.ts";
import { burnHow, burnKey, supplyHow, supplyUsdHow, supplyView } from "../lib/hub/charts/supply.ts";
import { netPlan, parseNetDaySeed } from "../lib/hub/supply.ts";
import { NET_DAY_SEED } from "../lib/hub/netDaySeed.ts";

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const FX = gz("bt-pool-burn-2026-12-17.json.gz");
const TX = gz("bt-flows-tax-2026-12-17.json.gz");
const F1800 = 1_392_988_409_289n;
const Q64 = 64n;
const RAO = 1_000_000_000n;
const START = 9_737_500;
const SEED_DAY = 9_741_600;
const abs = (x) => (x < 0n ? -x : x);
const tao = (x) => Number(x) / 1e9;
const sum = (xs) => xs.reduce((a, b) => a + b, 0n);
const DASHES = /[\u2013\u2014]/;

const startPoint = () => pointOfRows(POOL_TAX_START_META.block, POOL_TAX_START_META.ts, POOL_TAX_START_POOLS);
const headPoint = () => pointOfRows(FX.head.block, FX.head.ts, FX.head.rows);
const seedDays = () => parseNetDaySeed(NET_DAY_SEED).days;
const seedDay = () => seedDays().find((d) => d.block === SEED_DAY);

/**
 * pool_liquidity_tax.rs as the runtime runs it on one pool for one block (v508: the TAO and alpha shares, each capped
 * so neither side falls under the floor, then matched_burns so the price stays): the TAO it burns, rao.
 */
function runtimeBurn(t, a) {
  const floor = POOL_TAX_FLOOR_RAO;
  if (t <= floor || a <= floor) return 0n;
  const share = (x) => (x * F1800) >> Q64;
  const wt = share(t) < t - floor ? share(t) : t - floor;
  const wa = share(a) < a - floor ? share(a) : a - floor;
  if (wt === 0n || wa === 0n) return 0n;
  if (wt * a <= wa * t) return wt;
  const mt = (t * wa) / a;
  return mt < t - floor ? mt : t - floor;
}

/** The model's pool at block x: linear between the path's points (start, the seed's day block, the head), rao. */
function pathAt(points, n, x) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (x > b.block) continue;
    const ta = a.pools.get(n)?.tao ?? 0n;
    const tb = b.pools.get(n)?.tao ?? 0n;
    return ta + ((tb - ta) * BigInt(x - a.block)) / BigInt(b.block - a.block);
  }
  return points[points.length - 1].pools.get(n)?.tao ?? 0n;
}

test("the committed start: block 9,737,500's pools as read, equal row for row to Stake flow's independent read", () => {
  const meta = POOL_TAX_START_META;
  assert.equal(meta.block, START);
  assert.equal(meta.hash, FX.start.hash);
  assert.equal(meta.ts, FX.start.ts);
  assert.equal(new Date(meta.ts).toISOString(), "2026-12-16T20:52:48.000Z");
  assert.equal(meta.codecRuntime, 508);
  const rows = FX.start.rows.filter((r) => r[0] !== 0);
  assert.equal(rows.length, 139);
  assert.deepEqual(POOL_TAX_START_POOLS.map((r) => [...r]), rows);
  // Stake flow's fixture read the same block on its own: the same netuids, registrations and pools
  const other = TX.blocks.find((b) => b.block === START).rows.filter((r) => r[0] !== 0 && r[1] !== null).map((r) => [r[0], r[1], r[4]]);
  assert.deepEqual(POOL_TAX_START_POOLS.map((r) => [...r]), other);
  assert.equal(BigInt(meta.poolsRao), sum(rows.map((r) => BigInt(r[2]))));
  assert.equal(meta.poolsRao, "1859268023030407");
  // read in the same call: the rate root had just set, the removal mode, and every burn the chain had counted by then
  assert.equal(FX.start.bps, 1800);
  assert.deepEqual(FX.start.removalMode, { type: meta.removalMode });
  assert.equal(meta.totalTaoBurned, FX.start.totalTaoBurned);
  // Burn mode: TotalIssuance keeps burned TAO, the balances' issuance does not (v508 lib.rs: the two differ by
  // TotalTaoBurned, with no accounting gap)
  assert.equal(BigInt(FX.start.totalIssuance) - BigInt(FX.start.balancesIssuance), BigInt(FX.start.totalTaoBurned));
  // no pool sat at the floor on either side, so the floor held none of them back
  for (const [n, a] of FX.start.alphaIn) if (n !== 0 && a !== null) assert.ok(BigInt(a) > POOL_TAX_FLOOR_RAO, `SN${n} alpha`);
  for (const r of rows) assert.ok(BigInt(r[2]) > POOL_TAX_FLOOR_RAO, `SN${r[0]} TAO`);
  // the rate's first taxed block is the next one
  assert.equal(scheduleTax(START, START + 1).from, START + 1);
  assert.equal(scheduleTax(START - 10, START).k, 0n);
});

test("the formula against the chain: a block's PoolLiquidityTaxed events, from the pools before it, to 5 rao a subnet", () => {
  for (const s of FX.samples) {
    assert.deepEqual(s.mode, { type: "Burn" }, `${s.block}: RemovalMode`);
    assert.equal(s.bps, 1800);
    assert.equal(s.taxed.length, 139, `${s.block}: one event per non-root subnet`);
    assert.ok(!s.taxed.some((e) => e[0] === 0), "root is never taxed");
    const ev = new Map(s.taxed.map(([n, t]) => [n, BigInt(t)]));
    let exact = 0;
    for (const [n, t, a] of s.pools) {
      if (n === 0) continue;
      const pool = BigInt(t);
      const runtime = runtimeBurn(pool, BigInt(a));
      // the hub's model for one pool over one block: poolTaxRao with one block's factor
      const model = poolTaxRao(pool, pool, F1800).tax;
      assert.equal(model, (pool * F1800) >> Q64);
      assert.ok(abs(runtime - ev.get(n)) <= 5n, `${s.block} SN${n}: runtime ${runtime}, event ${ev.get(n)}`);
      assert.ok(abs(model - ev.get(n)) <= 5n, `${s.block} SN${n}: model ${model}, event ${ev.get(n)}`);
      if (model === ev.get(n)) exact++;
    }
    assert.ok(exact >= 100, `${s.block}: ${exact} exact`);
    // TotalTaoBurned rose by the tax plus other burns in the same block: it is no clean count of the tax
    const events = sum([...ev.values()]);
    const counter = BigInt(s.burnedAt) - BigInt(s.burnedPrev);
    assert.ok(counter >= events, `${s.block}: TotalTaoBurned rose ${counter}, events ${events}`);
    assert.ok(tao(events) > 0.138 && tao(events) < 0.142, `${s.block}: ${tao(events)} TAO a block`);
  }
});

test("the path model against the chain: each sampled block's burn within 0.4% of its events", () => {
  const day = pointOfDay(seedDay());
  assert.ok(day, "the seed holds day block 9,741,600 with its rows");
  const points = [startPoint(), day, headPoint()];
  const want = { 9_738_500: -0.127, 9_739_550: -0.386, 9_742_475: -0.0145 };
  for (const s of FX.samples) {
    const events = sum(s.taxed.map((e) => BigInt(e[1])));
    // the model's pools at N - 1 and N on the path, then spanBurn over that one block
    const at = (x) => ({ block: x, ts: 0, pools: new Map([...points[2].pools].map(([n, p]) => [n, { reg: p.reg, tao: pathAt(points, n, x) }])) });
    const model = spanBurn(at(s.block - 1), at(s.block));
    const err = (Number(model) / Number(events) - 1) * 100;
    assert.ok(Math.abs(err) < 0.4, `${s.block}: model ${tao(model)} TAO, events ${tao(events)}, ${err.toFixed(4)}%`);
    assert.ok(Math.abs(err - want[s.block]) < 0.01, `${s.block}: ${err.toFixed(4)}%`);
  }
});

test("burn since the start: the committed start, the seed's day block and the head, 818.31 TAO to block 9,743,364", () => {
  const start = startPoint();
  const head = headPoint();
  const days = seedDays();
  const since = burnSince(start, days, head);
  assert.equal(since.dayBlocks, 1, "the only day block in between is 9,741,600");
  assert.equal(since.spans, 2);
  assert.deepEqual(since.from, { block: START, ts: POOL_TAX_START_META.ts });
  assert.deepEqual(since.to, { block: FX.head.block, ts: FX.head.ts });
  const day = pointOfDay(seedDay());
  const a = spanBurn(start, day);
  const b = spanBurn(day, head);
  assert.equal(since.rao, a + b);
  assert.ok(Math.abs(tao(a) - 573.0675) < 0.001, `first span ${tao(a)}`);
  assert.ok(Math.abs(tao(b) - 245.2463) < 0.001, `last span ${tao(b)}`);
  assert.ok(Math.abs(tao(since.rao) - 818.3138) < 0.001, `${tao(since.rao)}`);
  // by hand: every subnet in both, so each span is the trapezoid on its two ends
  for (const [x, y] of [[start, day], [day, head]]) {
    const k = F1800 * BigInt(y.block - x.block);
    let want = 0n;
    for (const [n, p] of y.pools) want += ((x.pools.get(n).tao + p.tao) * k) >> 65n;
    assert.equal(spanBurn(x, y), want);
  }
  // the counter rose more over the same blocks (other burns too): the model is below it, not equal to it
  const counter = tao(BigInt(FX.head.burned) - BigInt(POOL_TAX_START_META.totalTaoBurned));
  assert.ok(counter > tao(since.rao) && counter < tao(since.rao) * 1.1, `TotalTaoBurned rose ${counter}`);
  // the head as the snapshot gives it (TAO, as a number) burns the same to the rao
  const snap = FX.head.rows.map(([netuid, registeredAt, t]) => ({ netuid, registeredAt: registeredAt ?? 0, poolTao: Number(BigInt(t)) / 1e9 }));
  assert.equal(burnSince(start, days, pointOfSnapshot(FX.head.block, FX.head.ts, snap)).rao, since.rao);
  // without the day block the path is one span, a little off; the day blocks outside (start, head) are ignored
  const one = burnSince(start, [], head);
  assert.equal(one.dayBlocks, 0);
  assert.ok(Math.abs(tao(one.rao) / tao(since.rao) - 1) < 0.002);
  assert.equal(burnSince(start, days.filter((d) => d.block < START || d.block === SEED_DAY), head).rao, since.rao);
  assert.equal(burnSince(head, days, start), null);
});

test("a rate change: each part of a span at its own rate, the view at the rate at the head; a zero rate burns nothing", () => {
  const start = startPoint();
  const day = pointOfDay(seedDay());
  const rates = [{ setAt: START, bps: 1800 }, { setAt: 9_740_000, bps: 900 }];
  const k = F1800 * 2_500n + poolTaxFractionQ64(900) * 1_600n;
  assert.equal(scheduleTax(START, SEED_DAY, rates).k, k);
  let want = 0n;
  for (const [n, p] of day.pools) want += ((start.pools.get(n).tao + p.tao) * k) >> 65n;
  const got = spanBurn(start, day, rates);
  assert.equal(got, want);
  assert.ok(got < spanBurn(start, day) && got > spanBurn(start, day) / 2n);
  const view = poolBurnView(start, [], day, null, 0.5, rates);
  assert.equal(view.bps, 900);
  assert.equal(view.first, START + 1);
  // the rate now burns from its own row's next block; How says so, and when the tax began, apart
  assert.equal(view.rateFrom, 9_740_001);
  assert.equal(view.since.tao, tao(got));
  const now = { block: day.block, ts: day.ts, issuedTao: 11_840_000 };
  const pool = (v) => Object.fromEntries(burnHow(supplyView(null, now, 0.5, v)).map((h) => [h.term, h.text]))["Pool tax"];
  assert.equal(pool(view), "9% a year of each subnet pool's TAO, root's excluded, every block from block 9,740,001; first burned in block 9,737,501, Dec 16, 2026");
  assert.equal(pool(poolBurnView(start, [], day, null, 0.5)), "18% a year of each subnet pool's TAO, root's excluded, burned every block from block 9,737,501, Dec 16, 2026");
  // root set it to 0: what came before still counts, nothing after; the view stays, at 0%, with what was burned
  const stop = [{ setAt: START, bps: 1800 }, { setAt: 9_740_000, bps: 0 }];
  assert.equal(spanBurn(start, day, stop), spanBurn(start, { ...day, block: 9_740_000 }));
  const stopped = poolBurnView(start, [], day, null, 0.5, stop);
  assert.equal(stopped.bps, 0);
  assert.equal(stopped.since.tao, tao(spanBurn(start, day, stop)));
  assert.ok(stopped.since.tao > 0);
  assert.deepEqual(burnKey(supplyView(null, now, 0.5, stopped)).items.map((i) => [i.label, i.value]), [
    ["Since Dec 16", `${Math.round(stopped.since.tao)} τ`],
    ["Rate", "0% a year"],
  ]);
  // the window's taxed blocks: only those at a positive rate
  assert.equal(taxedBlocks(START - 100, 9_741_000, stop), 2_500);
  assert.equal(taxedBlocks(START - 100, 9_741_000, rates), 3_500);
  assert.equal(taxedBlocks(START - 100, START, rates), 0);
  // a schedule that never burned up to the head: no view
  assert.equal(poolBurnView(start, [], day, null, 0.5, [{ setAt: 9_800_000, bps: 1800 }]), null);
  // before the first rate, nothing
  assert.equal(spanBurn({ ...start, block: 9_700_000 }, { ...start, block: START }), 0n);
});

test("the floor: a pool at or under 1,000,000 rao at both ends burns nothing", () => {
  const k = F1800 * 7_200n;
  assert.equal(poolTaxRao(POOL_TAX_FLOOR_RAO, POOL_TAX_FLOOR_RAO, k).tax, 0n);
  assert.equal(poolTaxRao(0n, POOL_TAX_FLOOR_RAO, k).tax, 0n);
  assert.ok(poolTaxRao(10n ** 15n, 10n ** 15n, k).tax > 0n);
  assert.equal(runtimeBurn(POOL_TAX_FLOOR_RAO, 10n ** 15n), 0n);
  const a = { block: START, ts: 0, pools: new Map([[7, { reg: 1, tao: 1_000_000n }], [8, { reg: 1, tao: 10n ** 15n }]]) };
  const b = { block: START + 7_200, ts: 0, pools: new Map([[7, { reg: 1, tao: 900_000n }], [8, { reg: 1, tao: 10n ** 15n }]]) };
  assert.equal(spanBurn(a, b), poolTaxRao(10n ** 15n, 10n ** 15n, k).tax);
  // a pool above the floor at one end still burns (its mean pool), as a block above the floor does
  assert.equal(poolTaxRao(2_000_000n, 900_000n, k).tax, (2_900_000n * k) >> 65n);
  assert.ok(poolTaxRao(2_000_000n, 900_000n, k).tax > 0n);
  assert.equal(poolTaxRao(900_000n, 2_000_000n, k).tax, (2_900_000n * k) >> 65n);
});

test("root is excluded: the points drop netuid 0, and neither the span nor the window counts its pool", () => {
  const rows = [[0, null, "5678303535995147"], [1, 100, "20000000000000"]];
  assert.deepEqual([...pointOfRows(START, 0, rows).pools.keys()], [1]);
  assert.deepEqual([...pointOfSnapshot(START, 0, [{ netuid: 0, poolTao: 5.6e6, registeredAt: 0 }, { netuid: 1, poolTao: 2e4, registeredAt: 100 }]).pools.keys()], [1]);
  const day = seedDay();
  assert.ok(day.subnets.some((r) => r[0] === 0));
  assert.ok(!pointOfDay(day).pools.has(0));
  assert.equal(pointOfDay({ ...day, subnets: undefined }), null);
  const a = startPoint();
  const b = headPoint();
  const withRoot = (p) => ({ ...p, pools: new Map([...p.pools, [0, { reg: null, tao: 5_000_000n * RAO }]]) });
  assert.equal(spanBurn(withRoot(a), withRoot(b)), spanBurn(a, b));
  // the start constant holds no root row, and the fixture's root pool is nowhere in the burn
  assert.ok(!POOL_TAX_START_POOLS.some((r) => r[0] === 0));
});

test("a subnet registered inside a span: its later pool from registration, the netuid's earlier subnet until then", () => {
  const k = (x, y) => scheduleTax(x, y).k;
  const a = { block: START, ts: 0, pools: new Map([[5, { reg: 1, tao: 400n * RAO }], [6, { reg: 2, tao: 300n * RAO }]]) };
  const b = { block: START + 4_000, ts: 0, pools: new Map([[5, { reg: START + 1_000, tao: 50n * RAO }], [6, { reg: 2, tao: 300n * RAO }], [9, { reg: 77, tao: 10n * RAO }]]) };
  const want =
    poolTaxRao(50n * RAO, 50n * RAO, k(START + 1_000, START + 4_000)).tax +
    poolTaxRao(400n * RAO, 400n * RAO, k(START, START + 1_000)).tax +
    poolTaxRao(300n * RAO, 300n * RAO, k(START, START + 4_000)).tax +
    // SN9 is at the later end only, registered before the span: held at its later pool
    poolTaxRao(10n * RAO, 10n * RAO, k(START, START + 4_000)).tax;
  assert.equal(spanBurn(a, b), want);
  // a netuid at the earlier end only (dissolved, none in its place) is left out
  const gone = { ...a, pools: new Map([...a.pools, [44, { reg: 3, tao: 999n * RAO }]]) };
  assert.equal(spanBurn(gone, b), want);
  // registered at the span's end block: that block's tax ran on the earlier subnet, the new pool burned nothing yet
  const atEnd = { ...b, pools: new Map([[5, { reg: START + 4_000, tao: 50n * RAO }]]) };
  assert.equal(spanBurn({ ...a, pools: new Map([[5, a.pools.get(5)]]) }, atEnd), poolTaxRao(400n * RAO, 400n * RAO, k(START, START + 4_000)).tax);
});

// ---------- 1D: the stake flow's own window, the same reads, the same maths

const txAt = (block) => TX.blocks.find((b) => b.block === block);
const TX_HEAD = 9_741_752;
const TX_D1 = 9_734_452;
const TX_W1 = 9_691_352;

/** Stake flow's fixture block as the reader's maps (tests/hub-bt-flows-tax.test.mjs maps). */
function maps(block, head = false) {
  const m = { SubnetTaoFlow: [], SubnetProtocolFlow: [], SubnetTAO: [] };
  const books = ["Lending.ShortLiftTotal", "Lending.ShortProceedsTotal", "Lending.SyntheticOutstanding", "Lending.LongLiftTotal"];
  for (const k of books) m[k] = [];
  for (const r of txAt(block).rows) {
    m.SubnetTaoFlow.push([r[0], BigInt(r[2])]);
    m.SubnetProtocolFlow.push([r[0], BigInt(r[3])]);
    m.SubnetTAO.push([r[0], BigInt(r[4])]);
    books.forEach((k, i) => m[k].push([r[0], BigInt(r[5 + i])]));
  }
  if (txAt(block).bps !== null) m[POOL_TAX_ITEM] = [[VALUE_NETUID, txAt(block).bps]];
  if (head) {
    m.NetworkRegisteredAt = txAt(block).rows.filter((r) => r[1] !== null).map((r) => [r[0], BigInt(r[1])]);
    for (const k of ["SubnetVolume", "RootProp", "FirstEmissionBlockNumber", "SubtokenEnabled", "NetworkRegistrationAllowed"]) m[k] = [];
  }
  return m;
}

function quiet(f) {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return f();
  } finally {
    console.warn = warn;
  }
}

test("1D: the stake flow's window over every pool; its Pool tax over the pools it counted, to the rao", () => {
  const raw = { netuids: txAt(TX_HEAD).rows.map((r) => r[0]), head: maps(TX_HEAD, true), anchor: maps(TX_D1), week: maps(TX_W1) };
  const reg = new Map(raw.head.NetworkRegisteredAt);
  const start = { block: TX_D1 };
  const check = quiet(() => windowFlows("1D", raw.head, raw.anchor, start, raw.netuids, reg, TX_HEAD));
  const burn = windowBurn(raw.head, raw.anchor, start, raw.netuids, reg, TX_HEAD);
  assert.ok(check && check.tax && burn);
  // what Stake flow's check counted burns exactly its Pool tax; the rest is the pools it left out
  const k = scheduleTax(TX_D1, TX_HEAD).k;
  assert.equal(check.tax.from, START + 1);
  const t = (n, b) => BigInt(txAt(b).rows.find((r) => r[0] === n)[4]);
  const counted = [...check.flows.keys()];
  assert.equal(sum(counted.map((n) => poolTaxRao(t(n, TX_D1), t(n, TX_HEAD), k).tax)), check.tax.rao);
  const rest = raw.netuids.filter((n) => n !== 0 && !check.flows.has(n));
  assert.deepEqual(rest, check.leftOut, "every subnet not counted was left out by the check (none registered inside 1D)");
  assert.ok(rest.length >= 1);
  assert.equal(burn.rao, check.tax.rao + sum(rest.map((n) => poolTaxRao(t(n, TX_D1), t(n, TX_HEAD), k).tax)));
  assert.equal(burn.pools, 139);
  // the cached entry carries both (WindowSums.tax and .burn), from the same reads
  const flows = quiet(() => buildFlows(raw, TX_HEAD, { block: TX_D1, ts: txAt(TX_D1).ts }, { block: TX_W1, ts: txAt(TX_W1).ts }));
  assert.equal(flows.sums.d1.burn.tao, Number(burn.rao) / 1e9);
  assert.equal(flows.sums.d1.tax.tao, Number(check.tax.rao) / 1e9);
  assert.equal(flows.sums.d1.burn.pools, 139);
  assert.ok(flows.sums.w1.burn.tao >= flows.sums.w1.tax.tao);
  // with nothing left out, the two are the same figure
  const drop = (m) => Object.fromEntries(Object.entries(m).map(([key, v]) => [key, Array.isArray(v) ? v.filter((e) => !rest.includes(e[0])) : v]));
  const kept = { netuids: raw.netuids.filter((n) => !rest.includes(n)), head: drop(raw.head), anchor: drop(raw.anchor), week: drop(raw.week) };
  const same = quiet(() => buildFlows(kept, TX_HEAD, { block: TX_D1, ts: txAt(TX_D1).ts }, null));
  assert.deepEqual(same.leftOut.d1, []);
  assert.equal(same.sums.d1.burn.tao, same.sums.d1.tax.tao);
  // root is not in it: its pool can move as it likes, even with a registration on the books (the explicit check)
  const rooted = { ...raw, head: { ...raw.head, SubnetTAO: raw.head.SubnetTAO.map(([n, v]) => [n, n === 0 ? v * 2n : v]) } };
  assert.equal(windowBurn(rooted.head, rooted.anchor, start, raw.netuids, reg, TX_HEAD).rao, burn.rao);
  assert.ok(raw.head.SubnetTAO.some(([n, v]) => n === 0 && v > 0n));
  assert.equal(windowBurn(rooted.head, rooted.anchor, start, raw.netuids, new Map([...reg, [0, 0n]]), TX_HEAD).rao, burn.rao);
  // a subnet registered inside the window, before the tax began (the window holds the rate's change from 0 to 1,800
  // bps): its pool burns from the tax's first block, not from its registration
  const inside = 9_736_000;
  const sn = counted.find((n) => t(n, TX_D1) > 0n);
  const reg2 = new Map([...reg, [sn, BigInt(inside)]]);
  const moved = windowBurn(raw.head, raw.anchor, start, raw.netuids, reg2, TX_HEAD);
  const z = t(sn, TX_HEAD);
  assert.equal(moved.rao, burn.rao - poolTaxRao(t(sn, TX_D1), z, k).tax + poolTaxRao(z, z, F1800 * BigInt(TX_HEAD - START)).tax);
  assert.equal(scheduleTax(TX_D1, inside).k, 0n);
  // no start, no SubnetTAO, or a rate the window cannot place: no burn
  assert.equal(windowBurn(raw.head, null, start, raw.netuids, reg, TX_HEAD), null);
  assert.equal(windowBurn(raw.head, { ...raw.anchor, SubnetTAO: undefined }, start, raw.netuids, reg, TX_HEAD), null);
  assert.equal(windowBurn(raw.head, { ...raw.anchor, [POOL_TAX_ITEM]: [[VALUE_NETUID, 900]] }, start, raw.netuids, reg, TX_HEAD), null);
  // a window with no taxed block has no burn field, as it has no tax field
  const before = quiet(() => buildFlows({ ...raw, head: maps(9_734_400, true) }, 9_734_400, null, null));
  assert.equal(before.sums.d1, null);
});

test("the view and the key: 1D, since the start, its share of the TAO minted, the rate; How in both units, no dashes", () => {
  const start = startPoint();
  const head = headPoint();
  const d1 = { from: 9_736_104, to: FX.head.block, burn: { tao: 812.6, pools: 139 }, tax: { tao: 804.1, bps: 1800, from: START + 1 } };
  const view = poolBurnView(start, seedDays(), head, d1, 0.5);
  assert.equal(view.ratesOk, true);
  assert.equal(view.bps, 1800);
  assert.equal(view.rateFrom, START + 1);
  assert.equal(view.readAt, null);
  assert.equal(view.first, START + 1);
  assert.equal(view.start, START);
  assert.ok(Math.abs(view.since.tao - 818.3138) < 0.001);
  assert.equal(view.since.dayBlocks, 1);
  // the TAO minted over the window's taxed blocks only (9,737,501 to the head)
  assert.equal(view.d1.minted, 0.5 * (FX.head.block - START));
  assert.equal(view.d1.flowTax, 804.1);
  assert.equal(poolBurnView(start, [], head, null, 0.5).d1, null);
  assert.equal(poolBurnView(start, [], head, d1, 0).d1.minted, null);
  const now = { block: FX.head.block, ts: FX.head.ts, issuedTao: 11_840_604.5 };
  const v = supplyView(null, now, 0.5, view);
  const key = burnKey(v);
  assert.equal(key.lead, "Pool tax burned");
  assert.deepEqual(key.items, [
    { label: "1D", value: "813 τ" },
    { label: "Since Dec 16", value: "818 τ" },
    { label: "Of TAO minted 1D", value: `${((812.6 / (0.5 * 5_864)) * 100).toFixed(1)}%` },
    { label: "Rate", value: "18% a year" },
  ]);
  const usd = burnKey(v, 250);
  assert.deepEqual(usd.items.map((i) => i.label), ["1D", "Since Dec 16", "Of TAO minted 1D", "Rate"]);
  assert.match(usd.items[0].value, /^\$203(\.\d)?K$/);
  const how = Object.fromEntries(burnHow(v).map((h) => [h.term, h.text]));
  assert.equal(how["Pool tax"], "18% a year of each subnet pool's TAO, root's excluded, burned every block from block 9,737,501, Dec 16, 2026");
  assert.match(how["Burned 1D"], /^813 τ from 139 pools, block 9,736,104 to 9,743,364, 27\.7% of the 2,932 τ minted in its taxed blocks$/);
  assert.equal(how["In Stake flow 1D"], "804 τ of it, on the subnets it compared");
  assert.equal(how["Burned since the start"], "818 τ, block 9,737,500 to 9,743,364, through 1 day block");
  assert.match(how["Burn figures"], /^modelled, not read: .*; the chain keeps no total of the tax$/);
  assert.match(how["Burn and TAO issued"], /removal mode is Burn/);
  assert.match(Object.fromEntries(burnHow(v, 250).map((h) => [h.term, h.text]))["Burned 1D"], /^\$203(\.\d)?K, 813 τ/);
  // the panel's How carries them in both units; the key and How hold no dash, no n/a
  const all = [...supplyHow(v), ...burnHow(v, 250), key, usd].map((x) => JSON.stringify(x)).join(" ");
  assert.ok(!DASHES.test(all));
  assert.ok(!/\bn\/a\b/.test(all));
  assert.ok(supplyHow(v).some((h) => h.term === "Burned since the start"));
  // without the burn: no key line, no How lines
  const none = supplyView(null, now, 0.5);
  assert.equal(none.burn, null);
  assert.equal(burnKey(none), null);
  assert.deepEqual(burnHow(none), []);
  assert.ok(!supplyHow(none).some((h) => /burn/i.test(h.term)));
  assert.equal(typeof supplyUsdHow, "function");
});

test("the rate read on chain checks the table: a rate the table does not hold keeps 1D and hides since the start", () => {
  const start = startPoint();
  const head = headPoint();
  const win = (tax, burn = { tao: 812.6, pools: 139 }) => ({ from: 9_736_104, to: FX.head.block, burn, tax });
  const now = { block: FX.head.block, ts: FX.head.ts, issuedTao: 11_840_604.5 };
  const how = (v) => Object.fromEntries(burnHow(supplyView(null, now, 0.5, v)).map((h) => [h.term, h.text]));
  const labels = (v) => burnKey(supplyView(null, now, 0.5, v)).items.map((i) => i.label);
  // root set 900 bps and the table has no row: the window read 900 at both ends (Stake flow used it, read: true)
  const read = poolBurnView(start, seedDays(), head, win({ tao: 402, bps: 900, from: 9_736_105 }), 0.5);
  assert.equal(read.ratesOk, false);
  assert.equal(read.since, null);
  assert.equal(read.bps, 900);
  assert.equal(read.rateFrom, null);
  assert.equal(read.readAt, FX.head.block);
  assert.equal(read.d1.tao, 812.6);
  // the read rate burned every block of the window
  assert.equal(read.d1.minted, 0.5 * (FX.head.block - 9_736_104));
  assert.deepEqual(labels(read), ["1D", "Of TAO minted 1D", "Rate"]);
  assert.equal(how(read)["Pool tax"], "9% a year of each subnet pool's TAO, root's excluded, as read at block 9,743,364; first burned in block 9,737,501, Dec 16, 2026");
  assert.equal(how(read)["Burned since the start"], "not shown while the rate read on chain is not one this burn follows yet");
  // the window's rate is not known (its ends read different rates): no 1D burn either, and no rate; nothing to show
  assert.equal(poolBurnView(start, seedDays(), head, win(null, null), 0.5), null);
  // the chain reads 0 where the table says 1,800 (no taxed block read): since the start hides, the rate reads 0%
  const zero = poolBurnView(start, seedDays(), head, win(undefined, { tao: 0, pools: 139 }), 0.5);
  assert.equal(zero.since, null);
  assert.equal(zero.bps, 0);
  // a window that agrees: since the start shows; a window with no tax read at all (an older entry) checks nothing
  assert.ok(poolBurnView(start, seedDays(), head, win({ tao: 804.1, bps: 1800, from: START + 1 }), 0.5).since);
  assert.ok(poolBurnView(start, seedDays(), head, null, 0.5).since);
  // an entry without the burn field still checks the rate (its tax is there) and shows since the start
  const noBurn = poolBurnView(start, seedDays(), head, { ...win({ tao: 804.1, bps: 1800, from: START + 1 }), burn: undefined }, 0.5);
  assert.equal(noBurn.d1, null);
  assert.ok(noBurn.since && noBurn.ratesOk);
  for (const v of [read, zero, noBurn]) assert.ok(!DASHES.test(JSON.stringify([...burnHow(supplyView(null, now, 0.5, v)), burnKey(supplyView(null, now, 0.5, v))])));
});

test("the start's pools stay on the render's path: the first day block after the start is still planned", () => {
  // burnSince runs start, the day blocks the render has, head; once the first day block after 9,737,500 leaves the
  // plan (about Mar 19, 2027 at 12 s a block) the first span would run to the next planned block, a month or more, so
  // the start constant must be rolled forward to a later day block (its pools and the burn up to it, read once) before
  // then. Two weeks of warning: the head a block every 12 s from the start's time (blocks are not faster than that)
  const first = Math.ceil((START + 1) / 7_200) * 7_200;
  assert.equal(first, SEED_DAY);
  const head = START + Math.floor((Date.now() - POOL_TAX_START_META.ts) / 12_000) + 14 * 7_200;
  const plan = netPlan(head);
  assert.ok(
    plan.order.includes(first),
    `day block ${first} leaves the render's plan within two weeks (head about ${head}): roll lib/hub/poolTaxStart.ts forward to a later day block (HUB-NOTES "Pool tax burn")`,
  );
});

test("the rate table still starts at the block the start constant was read at", () => {
  assert.equal(POOL_TAX_RATES[0].setAt, POOL_TAX_START_META.block);
  assert.equal(POOL_TAX_RATES[0].bps, 1800);
});
