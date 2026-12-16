// Stake flow after shorting (Dec 16, 2026; Jesus: "Stake flow is broken. No data"). Shorting went live on mainnet at
// block 9,729,691 (the Lending pallet, runtime 506 then 507). A short's lift and sale (and its close) move TAO through
// the subnet's pool and book neither SubnetTaoFlow nor SubnetProtocolFlow (spec 507), so a subnet with one in a window
// misses the pool check, and the hub, which hid a whole window on one miss, showed n/a in every tile, "No flows", no 7D
// tab, and no Flow 1D or Flow 7D in the screener. A first fix left each such subnet out on its own, which dropped the
// most traded subnets and flipped 1D's Net flow (+679 τ over 124 subnets where all 138 summed to -1,292 τ). Now the
// check guards the counters: SubnetTaoFlow is booked only by staking and unstaking, so a subnet whose pool a short moved
// still has its exact stake flow and is counted (named in How to read this); a window hides only when most subnets
// with no position open miss (the counters themselves off); a subnet off by over 1% of its flow with no position open
// is left out on its own. Shorts are never added to a flow.
//
// Fixture: bt-flows-shorts-2026-12-16.json.gz, read from Opentensor's nodes (archive, or entrypoint-finney near its
// head), netuids 0 to 160: SubtensorModule SubnetTaoFlow, SubnetProtocolFlow, SubnetTAO,
// NetworkRegisteredAt and Lending ShortLiftTotal, ShortProceedsTotal, SyntheticOutstanding, decoded with the spec 507
// codecs; rao as decimal strings. Windows: the live page's 1D (9,727,535 to 9,734,734), 1D and 7D at head
// 9,734,805, the same before shorting (head 9,727,535), and the newest 30D and 90D day pair (9,727,200 to 9,734,400).
// Lending.LongLiftTotal is not in it: longs are off on mainnet (IsLongingEnabled false, every long item 0 at 9,735,054).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { FLOW_CHECK_RAO, buildFlows, flowBetween, flowCells, flowsOn, leftOutOf } from "../lib/hub/subnetFlows.ts";
import { firstFlowWindow, layoutFlowBars, recentView, signedTao, stakeFlowTiles, stakeFlowViews, windowView } from "../lib/hub/charts/stakeFlow.ts";
import { dayPair } from "../lib/hub/supply.ts";
import { screenerItems, sortItems } from "../lib/hub/bittensorScreener.ts";
import { FLOW_DEFINITIONS, bittensorDefinitions } from "../lib/hub/definitions.ts";

const FX = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/bt-flows-shorts-2026-12-16.json.gz", import.meta.url))).toString("utf8"));
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const at = (block) => FX.blocks.find((b) => b.block === block);
const rowOf = (block, n) => at(block).rows.find((r) => r[0] === n);

/** The 14 subnets whose pool missed in the live page's 1D window (the other 124 of 138 within 0.05 τ, 111 to the rao). */
const LIVE_1D = [28, 35, 50, 51, 61, 66, 74, 77, 83, 92, 95, 107, 132, 135];
/** Today's 1D and 7D (head 9,734,805): SN51 and SN92 back within 0.05 τ, SN53 and SN64 off. */
const TODAY = [28, 35, 50, 53, 61, 64, 66, 74, 77, 83, 95, 107, 132, 135];
const SHORTS = "a short's lift and sale can move its subnet's pool on neither counter: not stake, not counted";
const sn = (list) => list.map((n) => `SN${n}`).join(", ");

/**
 * The three counters at a block as the reader's maps (bigints, as the codecs give them), with Lending's
 * SyntheticOutstanding (`books`: false, a read without the Lending books); the head's with the other items.
 */
function maps(block, head = false, books = true) {
  const m = { SubnetTaoFlow: [], SubnetProtocolFlow: [], SubnetTAO: [] };
  if (books) m["Lending.SyntheticOutstanding"] = [];
  for (const r of at(block).rows) {
    m.SubnetTaoFlow.push([r[0], BigInt(r[2])]);
    m.SubnetProtocolFlow.push([r[0], BigInt(r[3])]);
    m.SubnetTAO.push([r[0], BigInt(r[4])]);
    if (books) m["Lending.SyntheticOutstanding"].push([r[0], BigInt(r[7])]);
  }
  if (head) {
    m.NetworkRegisteredAt = at(block).rows.filter((r) => r[1] !== null).map((r) => [r[0], BigInt(r[1])]);
    // not in the fixture (Vol 24h and Root Prop have their own tests): an empty map each, every cell n/a
    for (const k of ["SubnetVolume", "RootProp", "FirstEmissionBlockNumber", "SubtokenEnabled", "NetworkRegistrationAllowed"]) m[k] = [];
  }
  return m;
}

/** buildFlows over the fixture: head, 1D start and 7D start (null: not read). */
function flowsAt(head, d1, w1, warned = [], books = true) {
  const netuids = at(head).rows.filter((r) => r[0] === 0 || r[1] !== null).map((r) => r[0]);
  const raw = { netuids, head: maps(head, true, books), anchor: d1 ? maps(d1, false, books) : null, week: w1 ? maps(w1, false, books) : null };
  const warn = console.warn;
  console.warn = (m) => warned.push(m);
  try {
    return buildFlows(raw, head, d1 ? { block: d1, ts: at(d1).ts } : null, w1 ? { block: w1, ts: at(w1).ts } : null);
  } finally {
    console.warn = warn;
  }
}

/** Pool change minus both counters' changes, rao (negative: the pool lost TAO the counters never booked). */
function residual(from, to, n) {
  const a = rowOf(from, n);
  const b = rowOf(to, n);
  return BigInt(b[4]) - BigInt(a[4]) - (BigInt(b[2]) - BigInt(a[2])) - (BigInt(b[3]) - BigInt(a[3]));
}

const books = (block, n) => {
  const r = rowOf(block, n);
  return BigInt(r[5]) > 0n || BigInt(r[7]) > 0n;
};

/** Every subnet registered at or before a window's start: its SubnetTaoFlow change summed, rao. */
function allFlow(from, to) {
  let net = 0n;
  for (const r of at(to).rows) {
    if (r[0] === 0 || r[1] === null || r[1] > from) continue;
    net += BigInt(r[2]) - BigInt(rowOf(from, r[0])[2]);
  }
  return net;
}

const subnetsAt = (block) =>
  at(block)
    .rows.filter((r) => r[0] > 0 && r[1] !== null)
    .map((r) => ({ netuid: r[0], name: `n${r[0]}`, poolTao: Number(BigInt(r[4])) / 1e9, registeredAt: r[1] }));

test("shorts: the live 1D window (9,727,535 to 9,734,734) counts all 138 subnets; the 14 whose pool a short moved are named", () => {
  const warned = [];
  const f = flowsAt(9_734_734, 9_727_535, null, warned);
  assert.equal(at(9_734_734).spec, 507);
  assert.equal(flowsOn(f, "d1"), true, "1D has flows (it was hidden for every subnet before the fix)");
  assert.deepEqual(f.leftOut.d1, []);
  assert.deepEqual(f.off.d1, LIVE_1D);
  assert.deepEqual(f.lending.d1, LIVE_1D.filter((n) => n !== 74));
  assert.deepEqual(f.check.d1, { compared: 138, within: 124 });
  const counted = f.rows.filter((r) => typeof r[3] === "number");
  assert.equal(counted.length, 138, "every subnet older than the window");
  const small = [];
  for (const r of f.rows) {
    if (rowOf(9_734_734, r[0])[1] > 9_727_535) {
      assert.equal(r[3], null, `SN${r[0]} registered inside the window: not compared`);
      continue;
    }
    // each flow is SubnetTaoFlow's change, shorted or not (staking and unstaking are its only writers)
    const d = BigInt(rowOf(9_734_734, r[0])[2]) - BigInt(rowOf(9_727_535, r[0])[2]);
    assert.equal(r[3], Number(d) / 1e9, `SN${r[0]} flow`);
    if (LIVE_1D.includes(r[0])) continue;
    const miss = residual(9_727_535, 9_734_734, r[0]);
    assert.ok((miss < 0n ? -miss : miss) <= FLOW_CHECK_RAO, `SN${r[0]} pool`);
    if (miss !== 0n) small.push(r[0]);
  }
  // 111 to the rao; 13 with a short round trip too small to matter (no books at either end), SN73's the largest at
  // 0.046709868 τ
  assert.deepEqual(small, [1, 16, 17, 27, 52, 53, 54, 60, 62, 64, 73, 78, 116]);
  assert.equal(residual(9_727_535, 9_734_734, 73), -46_709_868n);
  // the misses: every one negative (pool TAO the shorts moved, booked on neither counter); SN28's the largest
  for (const n of LIVE_1D) assert.ok(residual(9_727_535, 9_734_734, n) < -FLOW_CHECK_RAO, `SN${n}`);
  assert.equal(residual(9_727_535, 9_734_734, 28), -64_831_133_917n);
  const sn28 = flowBetween(
    { flow: BigInt(rowOf(9_727_535, 28)[2]), proto: BigInt(rowOf(9_727_535, 28)[3]), tao: BigInt(rowOf(9_727_535, 28)[4]) },
    { flow: BigInt(rowOf(9_734_734, 28)[2]), proto: BigInt(rowOf(9_734_734, 28)[3]), tao: BigInt(rowOf(9_734_734, 28)[4]) },
  );
  assert.equal(sn28.miss, 64_831_133_917n);
  // 13 of them with a short on Lending's books at the head (SyntheticOutstanding is every open short's sold alpha, so
  // it is above 0 exactly when the lift is); SN74 had one opened and closed inside the window, no books at either end,
  // and its miss is 0.09% of its flow (+189.37 τ)
  const booked = at(9_734_734).rows.filter((r) => r[0] > 0 && books(9_734_734, r[0])).map((r) => r[0]);
  assert.deepEqual(booked, LIVE_1D.filter((n) => n !== 74));
  assert.ok(at(9_734_734).rows.every((r) => BigInt(r[7]) > 0n === books(9_734_734, r[0])));
  assert.ok(!books(9_727_535, 74) && !books(9_734_734, 74));
  const flow74 = BigInt(rowOf(9_734_734, 74)[2]) - BigInt(rowOf(9_727_535, 74)[2]);
  assert.equal(residual(9_727_535, 9_734_734, 74), -177_450_008n);
  assert.equal(flow74, 189_374_913_416n);
  assert.equal(((177_450_008 / 189_374_913_416) * 100).toFixed(2), "0.09");
  assert.ok(counted.filter((r) => !LIVE_1D.includes(r[0])).every((r) => !books(9_727_535, r[0]) && !books(9_734_734, r[0])));
  // one log line for the window, every miss named with its size
  assert.equal(warned.length, 1);
  assert.match(warned[0], /^\[hub\] bt flows: 1D pool check: 124 of 138 subnets within 0\.05 TAO; the rest \(TAO\): SN28 64\.831133917 \(lending\), SN35 15\.983366679 \(lending\),/);
  assert.match(warned[0], /, SN74 0\.177450008, SN77 /);
  // the sum over the counted subnets is every subnet's: -1,188.83 τ (the first fix showed a positive sum over 124)
  assert.equal(allFlow(9_727_535, 9_734_734), -1_188_831_003_337n);
});

test("shorts: today's 1D and 7D (head 9,734,805) count every subnet; the windows before shorting have no miss", () => {
  const f = flowsAt(9_734_805, 9_727_606, 9_684_405);
  assert.deepEqual(f.leftOut, { d1: [], w1: [] });
  assert.deepEqual(f.off, { d1: TODAY, w1: TODAY });
  assert.deepEqual(f.check, { d1: { compared: 138, within: 124 }, w1: { compared: 135, within: 121 } });
  assert.ok(flowsOn(f, "d1") && flowsOn(f, "w1"), "7D shows again");
  assert.equal(f.rows.filter((r) => typeof r[3] === "number").length, 138);
  assert.equal(f.rows.filter((r) => typeof r[4] === "number").length, 135);
  // SN51 and SN92 within 0.05 τ today: their net pool miss is under it, not zero
  for (const n of [51, 92]) {
    const miss = residual(9_727_606, 9_734_805, n);
    assert.ok(miss !== 0n && (miss < 0n ? -miss : miss) <= FLOW_CHECK_RAO, `SN${n}`);
  }
  assert.equal(residual(9_684_405, 9_734_805, 28), -64_831_133_994n);
  assert.equal(allFlow(9_727_606, 9_734_805), -1_287_325_505_200n);
  assert.equal(allFlow(9_684_405, 9_734_805), -40_616_991_172_785n);
  // before shorting, every subnet's pool balances: 1D to the rao, 7D within 25,718 rao (SN9), SN28 within 77
  const pre = flowsAt(9_727_535, 9_720_335, 9_677_135);
  assert.deepEqual([pre.leftOut, pre.off, pre.lending], [{ d1: [], w1: [] }, { d1: [], w1: [] }, { d1: [], w1: [] }]);
  assert.equal(pre.rows.filter((r) => typeof r[3] === "number").length, 138);
  assert.equal(pre.rows.filter((r) => typeof r[4] === "number").length, 135);
  const worst = pre.rows.filter((r) => typeof r[4] === "number").map((r) => residual(9_677_135, 9_727_535, r[0]));
  assert.equal(worst.reduce((m, x) => (x < 0n ? -x : x) > m ? (x < 0n ? -x : x) : m, 0n), 25_718n);
  assert.equal(residual(9_677_135, 9_727_535, 28), -77n);
  assert.ok(pre.rows.every((r) => r[3] === null || residual(9_720_335, 9_727_535, r[0]) === 0n));
});

test("shorts: read without the Lending books, the guard still holds; a subnet off by over 1% of its flow is left out on its own", () => {
  const f = flowsAt(9_734_805, 9_727_606, 9_684_405, [], false);
  assert.deepEqual(f.lending, { d1: [], w1: [] });
  assert.ok(flowsOn(f, "d1") && flowsOn(f, "w1"), "14 misses against 124 within: the counters stand");
  assert.deepEqual(f.leftOut, { d1: [28, 35, 61, 64, 77, 83, 95, 132, 135], w1: [28, 35, 77, 83, 132, 135] });
  assert.deepEqual(f.off, { d1: [50, 53, 66, 74, 107], w1: [50, 53, 61, 64, 66, 74, 95, 107] });
  for (const n of f.leftOut.d1) {
    const miss = -residual(9_727_606, 9_734_805, n);
    const flow = BigInt(rowOf(9_734_805, n)[2]) - BigInt(rowOf(9_727_606, n)[2]);
    assert.ok(miss * 100n > (flow < 0n ? -flow : flow), `SN${n} over 1% of its flow`);
  }
  assert.equal(f.rows.filter((r) => typeof r[3] === "number").length, 138 - 9);
  const how = Object.fromEntries(recentView("1D", f, at(9_734_805).ts, subnetsAt(9_734_805), null, null).how.map((h) => [h.term, h.text]));
  assert.equal(how["Left out"], `${sn(f.leftOut.d1)}: pool off by over 1% of the flow, no position open`);
  assert.equal(how["Pool off, under 1% of flow"], `${sn(f.off.d1)}; counted`);
  assert.equal(how["Shorts"], SHORTS);
});

test("shorts: Stake flow on the live window, real numbers over all 138 subnets, the 14 named, never n/a", () => {
  const f = flowsAt(9_734_734, 9_727_535, null);
  const headTs = at(9_734_734).ts;
  const rootTao = Number(BigInt(rowOf(9_734_734, 0)[4])) / 1e9;
  const v = recentView("1D", f, headTs, subnetsAt(9_734_734), { rootTao, stakeTao: null }, null);
  assert.equal(v.ok, true);
  // the totals, from the fixture's own counters over every subnet older than the window
  let net = 0n;
  let proto = 0n;
  let pools = 0n;
  let shorts = 0n;
  for (const r of at(9_734_734).rows) {
    if (r[0] === 0 || r[1] === null || r[1] > 9_727_535) continue;
    net += BigInt(r[2]) - BigInt(rowOf(9_727_535, r[0])[2]);
    proto += BigInt(r[3]) - BigInt(rowOf(9_727_535, r[0])[3]);
    pools += BigInt(r[4]) - BigInt(rowOf(9_727_535, r[0])[4]);
    shorts += residual(9_727_535, 9_734_734, r[0]);
  }
  assert.equal(v.net.toFixed(6), (Number(net) / 1e9).toFixed(6));
  assert.equal(signedTao(v.net), "-1,189");
  assert.equal(v.proto, Number(proto) / 1e9);
  // Pools is the pools' own change: net flow, chain flow, and the 145.39 τ the shorts moved on neither counter
  assert.equal(v.pools, Number(pools) / 1e9);
  assert.equal(shorts, -145_389_701_368n);
  assert.ok(Math.abs(v.pools - (v.net + v.proto + Number(shorts) / 1e9)) < 1e-6);
  assert.equal(v.root, Number(BigInt(rowOf(9_734_734, 0)[4]) - BigInt(rowOf(9_727_535, 0)[4])) / 1e9);
  assert.equal(signedTao(v.root), "+19,183");
  assert.equal(v.inCount + v.outCount + f.rows.filter((r) => r[3] === 0).length, 138);
  // the tiles: all four with a number, none n/a
  const tiles = stakeFlowTiles(v, 180, 0.753);
  assert.deepEqual(tiles.map((t) => t.label), ["Net flow 1D", "In and out", "Chain flow 1D", "Root TAO 1D"]);
  assert.ok(tiles.every((t) => (t.cols ? t.cols.every((c) => typeof c.value === "string") : typeof t.value === "string")));
  assert.equal(tiles[0].value, "-1,189");
  assert.equal(tiles[3].value, "+19,183");
  // the shorted subnets are in the bars and the table with their stake flow; How names them and why, and has no n/a
  assert.ok(v.bars.some((b) => LIVE_1D.includes(b.netuid)));
  assert.equal(v.table.rows.length, 138);
  const how = Object.fromEntries(v.how.map((h) => [h.term, h.text]));
  assert.equal(how["Window"], "block 9,727,535 to 9,734,734");
  assert.equal(how["Subnets compared"], "138, 3 with no flow");
  assert.equal(how["New subnets"], "1 registered after the start, not compared");
  assert.equal(how["Pool check"], "124 of 138 within 0.05 τ");
  assert.equal(how["Pool off, position open"], `${sn(LIVE_1D.filter((n) => n !== 74))}; counted`);
  assert.equal(how["Pool off, under 1% of flow"], "SN74; counted");
  assert.ok(!("Left out" in how));
  assert.equal(how["Shorts"], SHORTS);
  const text = JSON.stringify({ v, tiles });
  assert.ok(!text.includes("n/a"));
  assert.ok(!/[\u2013\u2014]/.test(text), "no en or em dash");
  assert.ok(layoutFlowBars(v.bars, 390).nodes.every((n) => !/gold/.test(n.c)));
  // the four views: 1D first and whole; 7D is not read here, so it has no flow tile (never n/a) and is not offered
  const views = stakeFlowViews({ flows: f, headTs, subnets: subnetsAt(9_734_734), root: { rootTao, stakeTao: null }, net: null });
  assert.equal(firstFlowWindow(views), "1D");
  assert.equal(views["7D"].ok, false);
  assert.deepEqual(stakeFlowTiles(views["7D"], 180, 0.753), []);
  for (const w of ["1D", "7D", "30D", "90D"]) {
    const t = stakeFlowTiles(views[w], 180, 0.753);
    assert.ok(t.every((x) => (x.cols ? x.cols.every((c) => c.value !== null) : x.value !== null)), `${w}: no n/a tile`);
  }
});

test("shorts: on today's head both tabs show; a subnet left out of the other window has an empty cell there", () => {
  const f = flowsAt(9_734_805, 9_727_606, 9_684_405);
  const headTs = at(9_734_805).ts;
  const subnets = subnetsAt(9_734_805);
  const views = stakeFlowViews({ flows: f, headTs, subnets, root: null, net: null });
  assert.equal(views["1D"].ok, true);
  assert.equal(views["7D"].ok, true);
  assert.equal(views["7D"].net.toFixed(2), "-40616.99");
  const how7 = Object.fromEntries(views["7D"].how.map((h) => [h.term, h.text]));
  assert.equal(how7["Pool check"], "121 of 135 within 0.05 τ");
  assert.equal(how7["Pool off, position open"], `${sn(TODAY.filter((n) => n !== 74))}; counted`);
  assert.equal(how7["Shorts"], SHORTS);
  assert.deepEqual(views["1D"].table.columns.map((c) => c.label), ["Subnet", "Flow 1D τ", "Flow 7D τ", "Pool τ"]);
  // were SN51 left out of 7D, its 7D cell is empty: never n/a, never a dash
  const cut = { ...f, rows: f.rows.map((r) => (r[0] === 51 ? [r[0], r[1], r[2], r[3], null] : r)), leftOut: { ...f.leftOut, w1: [51] } };
  const v = recentView("1D", cut, headTs, subnets, null, null);
  assert.equal(v.table.rows.find((r) => r[0] === "SN51 n51")[2], "");
  assert.ok(!JSON.stringify(v.table.rows).includes("n/a"));
});

test("shorts: the screener's Flow 1D and the detail's Flow 7D show a shorted subnet's flow; a left-out subnet's cell is empty, never n/a or a dash", () => {
  const f = flowsAt(9_734_805, 9_727_606, 9_684_405);
  const reg = new Map(subnetsAt(9_734_805).map((s) => [s.netuid, s.registeredAt]));
  // flowCells: a number for every shorted subnet, its stake flow
  for (const n of TODAY) {
    const c = flowCells(f, n, 1000, reg.get(n));
    assert.equal(c.flow1d, Number(BigInt(rowOf(9_734_805, n)[2]) - BigInt(rowOf(9_727_606, n)[2])) / 1e9, `SN${n} 1D`);
    assert.equal(c.flow7d, Number(BigInt(rowOf(9_734_805, n)[2]) - BigInt(rowOf(9_684_405, n)[2])) / 1e9, `SN${n} 7D`);
  }
  // read without the books, those off by over 1% of their flow are left out: "out", sorted last with the other
  // missing values, both ways
  const nb = flowsAt(9_734_805, 9_727_606, 9_684_405, [], false);
  const OUT = nb.leftOut.d1;
  for (const n of OUT) assert.equal(flowCells(nb, n, 1000, reg.get(n)).flow1d, "out", `SN${n}`);
  assert.deepEqual([flowCells(nb, 28, 1000, reg.get(28)).flow7d, typeof flowCells(nb, 64, 1000, reg.get(64)).flow7d], ["out", "number"]);
  const rows = subnetsAt(9_734_805).map((s) => ({ netuid: s.netuid, name: s.name, priceTao: 0.01, marketCapTao: 1000, poolTao: s.poolTao, emissionShare: 0.01, emissionOn: true, started: true }));
  const recent = { head: 9_734_805, headTs: at(9_734_805).ts, specVersion: 507, prices: [], anchors: [], flows: nb };
  const items = screenerItems({ rows, registeredAt: reg, recent, ids: null, month: null });
  const by = new Map(items.map((r) => [r.netuid, r]));
  assert.deepEqual([by.get(28).flow1d, by.get(28).flow7d], ["out", "out"]);
  assert.equal(typeof by.get(51).flow1d, "number");
  assert.equal(typeof by.get(50).flow1d, "number", "SN50 off by under 1% of its flow: counted");
  assert.equal(by.get(139).flow1d, "new", "SN139 registered at 9,728,335, inside today's 1D");
  for (const dir of ["desc", "asc"]) {
    const sorted = sortItems(items, "flow1d", dir);
    const firstOut = sorted.findIndex((r) => typeof r.flow1d !== "number");
    assert.ok(sorted.slice(firstOut).every((r) => typeof r.flow1d !== "number"), `${dir}: left out after every number`);
    assert.deepEqual(sorted.slice(firstOut).map((r) => r.netuid), [...OUT, 139], `${dir}: with "new", by netuid`);
  }
  // with the books, no cell is empty
  const full = screenerItems({ rows, registeredAt: reg, recent: { ...recent, flows: f }, ids: null, month: null });
  assert.ok(full.every((r) => r.flow1d !== "out" && r.flow7d !== "out"));
  // the cell and the detail, as rendered: an empty cell (a screen reader hears "left out"), the detail's column left out
  const table = read("app/(swarm)/swarm/hub/_components/ScreenerTable.tsx");
  assert.match(table, /if \(value === "out"\) return <span className="sr-only">left out<\/span>;/);
  const detail = read("app/(swarm)/swarm/hub/_components/SubnetDetail.tsx");
  assert.match(detail, /flowOn\.d1 && !recentGone && item\.flow1d !== "out" \? \[flowCol\("Flow 1D", item\.flow1d\)\]/);
  assert.match(detail, /flowOn\.w1 && !recentGone && item\.flow7d !== "out" \? \[flowCol\("Flow 7D", item\.flow7d\)\]/);
  // the screener's How names them per window
  const how = read("app/(swarm)/swarm/hub/_components/Screener.tsx");
  assert.match(how, /term: "Flow 1D left out", text: leftOutOf\(flows, "d1"\)\.map\(\(n\) => `SN\$\{n\}`\)\.join\(", "\)/);
  assert.match(how, /term: "Flow 7D left out", text: leftOutOf\(flows, "w1"\)/);
  assert.deepEqual(leftOutOf(f, "d1"), []);
});

/** A day block as the hub keeps it (supply.ts netDayOf): root always, every other netuid while a subnet holds it. */
function netDay(block) {
  const b = at(block);
  return {
    block,
    ts: b.ts,
    issued: "1",
    stake: null,
    root: rowOf(block, 0)[4],
    beta: null,
    spec: b.spec,
    subnets: b.rows.filter((r) => r[0] === 0 || r[1] !== null).map((r) => [r[0], r[1], r[2], r[3], r[4]]),
  };
}

test("shorts: 30D and 90D's newest day pair (9,727,200 to 9,734,400): 5 shorted subnets off by under 1% of their flow counted, 8 left out; the day stays", () => {
  const p = dayPair(netDay(9_727_200), netDay(9_734_400));
  assert.equal(p.ok, true);
  // a day block holds no Lending books, so only the size of the miss decides
  assert.deepEqual(p.off, [50, 51, 66, 74, 107]);
  assert.deepEqual([...p.failed].sort((a, b) => a - b), [28, 35, 77, 83, 92, 95, 132, 135]);
  assert.deepEqual([p.within, p.compared], [125, 130]);
  for (const n of p.off) {
    const miss = -residual(9_727_200, 9_734_400, n);
    const flow = BigInt(rowOf(9_734_400, n)[2]) - BigInt(rowOf(9_727_200, n)[2]);
    assert.ok(miss > FLOW_CHECK_RAO && miss * 100n <= (flow < 0n ? -flow : flow), `SN${n}`);
  }
  // Pools: the counted subnets' own change, shorts' moves in it
  let pools = 0n;
  for (const f of p.flows) pools += BigInt(rowOf(9_734_400, f.netuid)[4]) - BigInt(rowOf(9_727_200, f.netuid)[4]);
  assert.equal(p.flows.length, 130);
  assert.equal(p.pools, pools);
  // How names each subnet with its days, and why
  const net = { head: 9_734_805, d30: [], f30: [9_727_200, 9_734_400], f90: [], monthly: [], days: [netDay(9_727_200), netDay(9_734_400)] };
  const v = windowView("30D", net, null, null);
  assert.equal(v.ok, true);
  assert.equal(v.pools, Number(p.pools) / 1e9);
  const how = Object.fromEntries(v.how.map((h) => [h.term, h.text]));
  assert.equal(how["Pool check"], "13 subnet days over 0.05 τ");
  assert.equal(how["Pool off, under 1% of flow"], "SN50 1 day, SN51 1 day, SN66 1 day, SN74 1 day, SN107 1 day; counted");
  assert.equal(how["Left out"], "SN28 1 day, SN35 1 day, SN77 1 day, SN83 1 day, SN92 1 day, SN95 1 day, SN132 1 day, SN135 1 day: pool off by over 1% of the day's flow");
  assert.equal(how["Shorts"], SHORTS);
  assert.equal(how["Subnets compared"], "130, 3 with no flow");
  assert.ok(stakeFlowTiles(v, 180, 0.75).every((t) => (t.cols ? t.cols.every((c) => c.value !== null) : t.value !== null)));
  assert.ok(!JSON.stringify(v).includes("n/a"));
  // a day before shorting has no Shorts line
  const pre = windowView("30D", { ...net, f30: [9_720_335, 9_727_535], days: [netDay(9_720_335), netDay(9_727_535)] }, null, null);
  assert.ok(!pre.how.some((h) => h.term === "Shorts"));
});

test("shorts: the footer's Stake flow line says shorts are not counted and their subnet's stake flow is", () => {
  const d = FLOW_DEFINITIONS.find((x) => x.term === "Stake flow");
  assert.match(d.text, /Shorts move a pool on neither counter and are not counted; their subnet's stake flow is\./);
  assert.match(FLOW_DEFINITIONS.find((x) => x.term === "Chain flow").text, /Pools is the same pools' change: net flow, chain flow and shorts\.$/);
  for (const x of FLOW_DEFINITIONS) assert.ok(!/[\u2013\u2014]/.test(x.text) && !/n\/a/.test(x.text), x.term);
  // the screener's Flow line names the empty cell
  assert.match(bittensorDefinitions().find((x) => x.term === "Flow").text, /Empty: left out\.$/);
});
