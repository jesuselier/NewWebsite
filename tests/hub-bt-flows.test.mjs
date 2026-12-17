// The subnet screener's Vol (24h), Vol/Cap, Root Prop and Flow 1D, and the detail's Flow 7D (lib/hub/subnetFlows.ts),
// read with the 5-minute archive read (lib/hub/bittensorReader.ts readRecentRaw). Fixture: every answer the archive
// node gave that read on Dec 4, 2026 (head 9,649,438, 1D anchor 9,642,238), cut to 13 subnets, replayed by a small node
// stand-in, extended on Dec 14, 2026 with the TAO flow maps and the 7-day block (9,599,047) read from the same node;
// the same values read again with plain JSON-RPC (hand-built keys, decoded by hand) as `verified`; the snapshot's
// market caps.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { builderFromMetadata, createRpc } from "../lib/hub/chain.ts";
import { readRecentRaw, subnetNetuids } from "../lib/hub/bittensorReader.ts";
import { RECENT_MARGIN, buildRecent } from "../lib/hub/bittensorRecent.ts";
import { FLOW_ANCHOR_ITEMS, FLOW_CHECK_RAO, FLOW_HEAD_ITEMS, FLOW_OFF_FLOOR_RAO, FLOW_OFF_PCT, FLOW_WEEK_ITEMS, LENDING_ITEMS, SHORT_BOOK_ITEMS, buildFlows, emitsTo, flowBetween, flowCells, flowsOn, leftOutOf, lendingOf, offCounts, offOf, rootPropOf, volumeBetween } from "../lib/hub/subnetFlows.ts";
import { RECENT_COLS, SCR_COLUMNS, moneyText, screenerItems, sortItems } from "../lib/hub/bittensorScreener.ts";
import { compact, compactAmount, sharePct, signedAmount, signedCompactUsd } from "../lib/hub/format.ts";

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const FX = gz("bt-flows-2026-12-04.json.gz");
const N = FX.node;
// The Dec 2 recording's metadata (spec 497): the items read here have the same layout in spec 498.
const REC = gz("bt-rpc.json.gz");
const B = builderFromMetadata(REC.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2]);
const HEAD = 9_649_438;
const FROM = 9_642_238;
const WEEK = 9_599_038;
const TOP10 = [51, 64, 4, 8, 53, 120, 44, 9, 28, 3];

/** A node that answers from the recording; `fail(call, n)` turns the n-th call of a method into a JSON-RPC error. */
function recorded({ fail, hang } = {}) {
  const log = [];
  const seen = new Map();
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => c.method));
    if (hang && calls.some(hang)) await new Promise((r) => setTimeout(r, 150));
    const out = calls.map((c) => {
      const n = (seen.get(c.method) ?? 0) + 1;
      seen.set(c.method, n);
      const ok = (result) => ({ jsonrpc: "2.0", id: c.id, result });
      const err = (message) => ({ jsonrpc: "2.0", id: c.id, error: { code: 4001, message } });
      if (fail && fail(c, n)) return err("Cannot resolve a block range");
      const s = N.storage[c.params[c.method === "state_getStorage" || c.method === "state_queryStorageAt" ? 1 : 0]];
      switch (c.method) {
        case "chain_getFinalizedHead":
          return ok(N.finalizedHead);
        case "state_getRuntimeVersion":
          return ok(N.runtimeVersion);
        case "chain_getHeader":
          return ok(N.headers[c.params[0]] ?? null);
        case "chain_getBlockHash":
          return ok(c.params[0].map((b) => N.blockHashes[b] ?? null));
        case "state_getStorage":
          return s && c.params[0] in s ? ok(s[c.params[0]]) : err("not recorded");
        case "state_call":
          return c.params[2] in N.prices ? ok(N.prices[c.params[2]]) : err("not recorded");
        case "state_getKeysPaged": {
          const k = N.keysPaged[c.params[3]];
          return k && k.prefix === c.params[0] ? ok(k.keys) : err("not recorded");
        }
        case "state_queryStorageAt":
          return s && c.params[0].every((k) => k in s) ? ok([{ block: c.params[1], changes: c.params[0].map((k) => [k, s[k]]) }]) : err("not recorded");
      }
      return err(`unknown method ${c.method}`);
    });
    return { status: 200, text: JSON.stringify(out) };
  };
  return { post, log };
}

const all = (jobs) => Promise.all(jobs.map((j) => j()));

async function readRecorded(opts = {}, graceMs) {
  const node = recorded(opts);
  const rpc = createRpc({ urls: ["https://archive.example"], post: node.post, gapMs: 0, deadline: Date.now() + 60_000 });
  const raw = await readRecentRaw(rpc, () => Promise.resolve(B), all, RECENT_MARGIN, graceMs);
  return { raw, built: buildRecent(raw), log: node.log };
}

/** A u128 or u64 storage value as hex, decoded by hand (little-endian). */
function le(hex) {
  const h = hex.slice(2);
  let v = 0n;
  for (let i = h.length - 2; i >= 0; i -= 2) v = (v << 8n) | BigInt(parseInt(h.slice(i, i + 2), 16));
  return v;
}
/** An i64 storage value as hex, decoded by hand (little-endian, two's complement). */
const i64 = (hex) => {
  const v = le(hex);
  return v >= 1n << 63n ? v - (1n << 64n) : v;
};

const row = (flows, n) => flows.rows.find((r) => r[0] === n);

test("flows: the recorded archive read gives the head, a 24-hour window and one row per subnet, root left out", async () => {
  const { built, log } = await readRecorded();
  const f = built.data.flows;
  assert.equal(f.head, HEAD);
  assert.deepEqual(f.from, { block: FROM, ts: built.data.headTs - 86_400_000 }, "the 1D anchor, exactly 24 hours before the head");
  // the 7-day block: the guess 50,400 blocks back, taken as it is (the anchors needed no correction POST, so it gets
  // none either), 7 days and 108 seconds before the head
  assert.equal(f.week.block, WEEK);
  assert.equal(built.data.headTs - f.week.ts, 7 * 86_400_000 + 108_000);
  assert.deepEqual(f.flowOk, { d1: true, w1: true }, "both windows passed the pool check");
  assert.deepEqual(
    f.rows.map((r) => r[0]),
    [3, 4, 8, 9, 28, 44, 51, 53, 64, 109, 120, 133],
  );
  // the prices are read as before; the flows add three POSTs (the netuid list, the head's maps, and the 1D and 7D
  // maps together), and the 7-day block rides in the anchors' hash and time POSTs: 15, as before Dec 14
  const methods = log.flat();
  assert.equal(log.length, 15);
  assert.equal(methods.filter((m) => m === "state_getKeysPaged").length, 1);
  assert.equal(methods.filter((m) => m === "state_queryStorageAt").length, 3);
  assert.equal(methods.filter((m) => m === "state_call").length, 4);
  const mapPosts = log.filter((calls) => calls.includes("state_queryStorageAt"));
  assert.deepEqual(mapPosts.map((calls) => calls.length).sort(), [1, 2], "the head's maps alone, the 1D and 7D maps in one POST");
  assert.ok(mapPosts.every((calls) => calls.every((m) => m === "state_queryStorageAt")));
  assert.ok(built.data.anchors.every((a) => a.prices !== null));
});

test("flows: Vol (24h) and Root Prop match the plain JSON-RPC reads of the same blocks, to the rao", async () => {
  const { built } = await readRecorded();
  const f = built.data.flows;
  const v = FX.verified;
  assert.equal(v.head.block, HEAD);
  assert.equal(v.from.block, FROM);
  assert.equal(N.blockHashes[HEAD], v.head.hash);
  assert.equal(N.blockHashes[FROM], v.from.hash);
  for (const s of v.subnets) {
    const vol = Number(le(s.volumeAtHead) - le(s.volumeAtFrom)) / 1e9;
    const prop = Number(le(s.rootPropAtHead)) / 2 ** 32;
    assert.equal(row(f, s.netuid)[1], vol, `SN${s.netuid} 24h volume`);
    assert.equal(row(f, s.netuid)[2], prop, `SN${s.netuid} root proportion`);
  }
  // as read: SN51 5,432.59 TAO and 13.33% (taostats showed 13.33% the same day), SN28 8,272.07 TAO and 13.01%
  assert.equal(row(f, 51)[1].toFixed(2), "5432.59");
  assert.equal((row(f, 51)[2] * 100).toFixed(2), "13.33");
  assert.equal(row(f, 28)[1].toFixed(2), "8272.07");
  assert.equal((row(f, 28)[2] * 100).toFixed(2), "13.01");
  assert.equal(row(f, 64)[1].toFixed(2), "1463.15");
  assert.equal(row(f, 4)[1].toFixed(2), "7073.99");
});

test("flows: Flow 1D and 7D are SubnetTaoFlow's change, to the rao, and every pool balances against the two counters", async () => {
  const { built } = await readRecorded();
  const f = built.data.flows;
  const v = FX.verified;
  assert.equal(v.week.block, WEEK);
  assert.equal(N.blockHashes[WEEK], v.week.hash);
  for (const s of v.subnets) {
    const d1 = i64(s.taoFlowAtHead) - i64(s.taoFlowAtFrom);
    const d7 = i64(s.taoFlowAtHead) - i64(s.taoFlowAtWeek);
    assert.equal(row(f, s.netuid)[3], Number(d1) / 1e9, `SN${s.netuid} 1D flow`);
    assert.equal(row(f, s.netuid)[4], Number(d7) / 1e9, `SN${s.netuid} 7D flow`);
    // the pool's TAO moved by the user flow plus the chain's own (emission, buybacks, root claims): within 0.05 TAO
    for (const [w, d] of [["From", d1], ["Week", d7]]) {
      const pool = le(s.subnetTaoAtHead) - le(s[`subnetTaoAt${w}`]);
      const proto = i64(s.protocolFlowAtHead) - i64(s[`protocolFlowAt${w}`]);
      const miss = pool - d - proto;
      assert.ok((miss < 0n ? -miss : miss) <= FLOW_CHECK_RAO, `SN${s.netuid} ${w}`);
    }
  }
  // as read: SN51 +750.78 TAO in the day and -8,882.88 over the week, SN64 -674.18 and -4,418.21, SN4 +1,215.86 and +201.46
  assert.deepEqual([row(f, 51)[3].toFixed(2), row(f, 51)[4].toFixed(2)], ["750.78", "-8882.88"]);
  assert.deepEqual([row(f, 64)[3].toFixed(2), row(f, 64)[4].toFixed(2)], ["-674.18", "-4418.21"]);
  assert.deepEqual([row(f, 4)[3].toFixed(2), row(f, 4)[4].toFixed(2)], ["1215.86", "201.46"]);
  // printed: signed and compact, in TAO or in dollars at a TAO price
  assert.equal(signedAmount(row(f, 51)[3]), "+751");
  assert.equal(signedAmount(row(f, 51)[4]), "-8.88K");
  assert.equal(moneyText("flow1d", row(f, 64)[3], 300), "-$202K");
  // root is left out (its pool grows by root claims booked on neither counter)
  assert.equal(row(f, 0), undefined);
});

test("flows: the pool check guards the counters; a miss with a short on the books, under 1 τ or within 1% of the flow counts, any other is left out on its own", async () => {
  const { raw } = await readRecorded();
  const from = { block: FROM, ts: 1 };
  const week = { block: WEEK, ts: 1 };
  const ok = buildFlows(raw.flows, HEAD, from, week);
  assert.ok(flowsOn(ok, "d1") && flowsOn(ok, "w1"));
  assert.deepEqual(ok.leftOut, { d1: [], w1: [] });
  assert.deepEqual(ok.off, { d1: [], w1: [] });
  assert.deepEqual(ok.lending, { d1: [], w1: [] }, "spec 497 has no Lending pallet: no books, never a guess");
  assert.deepEqual(ok.check, { d1: { compared: 11, within: 11 }, w1: { compared: 11, within: 11 } });
  const bump = (maps, item, n, by) => ({ ...maps, [item]: maps[item].map(([k, x]) => [k, k === n ? x + by : x]) });
  const warn = console.warn;
  const warned = [];
  console.warn = (m) => warned.push(m);
  try {
    // SN9's pool 0.06 TAO more at the 1D anchor than its counters say, on a 1D flow of -572.07 TAO (0.01%): its flow
    // counts and it is named (a short opened and closed inside the window leaves such a miss); every flow stands
    assert.equal(row(ok, 9)[3], -572.071391365);
    const off = buildFlows({ ...raw.flows, anchor: bump(raw.flows.anchor, "SubnetTAO", 9, 60_000_000n) }, HEAD, from, week);
    assert.deepEqual([flowsOn(off, "d1"), flowsOn(off, "w1")], [true, true]);
    assert.deepEqual(off.leftOut, { d1: [], w1: [] });
    assert.deepEqual(off.off, { d1: [9], w1: [] });
    assert.deepEqual(off.check.d1, { compared: 11, within: 10 });
    for (const r of off.rows) assert.deepEqual(r, row(ok, r[0]), `SN${r[0]} keeps its flows`);
    assert.equal(warned.length, 1);
    assert.match(warned[0], /^\[hub\] bt flows: 1D pool check: 10 of 11 subnets within 0\.05 TAO; the rest \(TAO\): SN9 0\.06\d*$/);
    // 1% of the flow, to the rao (SN51's 1D pool balances to the rao; its flow is 750.776652772 TAO): 7.507766527 TAO
    // counts, 1 rao more is left out on its own (its cell empty, every other subnet's flow standing, Flow 7D untouched)
    assert.equal(row(ok, 51)[3], 750.776652772);
    const edge = buildFlows({ ...raw.flows, anchor: bump(raw.flows.anchor, "SubnetTAO", 51, -7_507_766_527n) }, HEAD, from, week);
    assert.deepEqual([edge.off.d1, edge.leftOut.d1], [[51], []]);
    const out = buildFlows({ ...raw.flows, anchor: bump(raw.flows.anchor, "SubnetTAO", 51, 7_507_766_528n) }, HEAD, from, week);
    assert.equal(flowsOn(out, "d1"), true);
    assert.deepEqual(out.leftOut, { d1: [51], w1: [] });
    assert.deepEqual(out.off, { d1: [], w1: [] });
    assert.equal(row(out, 51)[3], null);
    for (const r of out.rows) if (r[0] !== 51) assert.equal(r[3], row(ok, r[0])[3], `SN${r[0]} keeps its 1D flow`);
    assert.equal(row(out, 51)[4], row(ok, 51)[4], "SN51's 7D flow stands: the 7-day check is its own");
    assert.equal(row(out, 51)[1], row(ok, 51)[1], "Vol 24h does not need the check");
    assert.equal(flowCells(out, 51, 1000, 1).flow1d, "out", "the screener's cell: left out, never n/a");
    assert.equal(flowCells(out, 51, 1000, 1).flow7d, row(ok, 51)[4]);
    assert.equal(flowCells(out, 9, 1000, 1).flow1d, row(ok, 9)[3]);
    assert.match(warned.at(-1), /SN51 7\.507766528 \(left out\)$/);
    // the same miss with a short on the books at the window's start (Lending.SyntheticOutstanding) or a long at the
    // head (Lending.LongLiftTotal): counted, named, and listed as on the books; a subnet on the books whose pool
    // balances is listed, not named; 0 is no position
    const books = (maps, item, list) => ({ ...maps, [item]: list });
    for (const [at, item] of [["anchor", "Lending.SyntheticOutstanding"], ["head", "Lending.LongLiftTotal"]]) {
      const lent = { ...raw.flows, anchor: bump(raw.flows.anchor, "SubnetTAO", 51, 7_507_766_528n) };
      lent[at] = books(lent[at], item, [[51, 1n], [4, 7_000_000_000n], [53, 0n]]);
      const b = buildFlows(lent, HEAD, from, week);
      assert.deepEqual([b.leftOut.d1, b.off.d1, b.lending.d1], [[], [51], [4, 51]], at);
      assert.equal(row(b, 51)[3], row(ok, 51)[3]);
      assert.deepEqual(b.check.d1, { compared: 11, within: 10 });
      assert.match(warned.at(-1), /SN51 7\.507766528 \(lending\)$/);
    }
    // within 0.05 TAO, to the rao, it is not named at all (rounding moves a subnet by at most 0.011 TAO over 30 days)
    const near = buildFlows({ ...raw.flows, anchor: bump(raw.flows.anchor, "SubnetTAO", 109, FLOW_CHECK_RAO) }, HEAD, from, week);
    assert.deepEqual([near.off.d1, near.leftOut.d1, near.check.d1.within], [[], [], 11]);
    // SN109's flow is 0.0037 TAO: 1 rao past 0.05 TAO is past 1% of it, but under the 1 TAO floor, so it counts
    // (Dec 16, 2026: SN74 flipped in and out of the table on a 0.18 TAO miss); 1 rao past 1 TAO is left out
    const tiny = buildFlows({ ...raw.flows, anchor: bump(raw.flows.anchor, "SubnetTAO", 109, FLOW_CHECK_RAO + 1n) }, HEAD, from, week);
    assert.deepEqual([tiny.off.d1, tiny.leftOut.d1], [[109], []]);
    assert.equal(row(tiny, 109)[3], row(ok, 109)[3]);
    const floor = buildFlows({ ...raw.flows, anchor: bump(raw.flows.anchor, "SubnetTAO", 109, FLOW_OFF_FLOOR_RAO) }, HEAD, from, week);
    assert.deepEqual([floor.off.d1, floor.leftOut.d1], [[109], []]);
    const past = buildFlows({ ...raw.flows, anchor: bump(raw.flows.anchor, "SubnetTAO", 109, FLOW_OFF_FLOOR_RAO + 1n) }, HEAD, from, week);
    assert.deepEqual([past.off.d1, past.leftOut.d1], [[], [109]]);
    assert.equal(row(past, 109)[3], null);
    // the 7-day block's protocol counter off by 1 TAO for SN51 (flow -8,882.88 TAO): counted and named; by 100 TAO,
    // left out; Flow 1D whole either way
    const wk = buildFlows({ ...raw.flows, week: bump(raw.flows.week, "SubnetProtocolFlow", 51, 1_000_000_000n) }, HEAD, from, week);
    assert.deepEqual([flowsOn(wk, "d1"), flowsOn(wk, "w1")], [true, true]);
    assert.deepEqual([wk.off, wk.leftOut], [{ d1: [], w1: [51] }, { d1: [], w1: [] }]);
    assert.equal(row(wk, 51)[4], row(ok, 51)[4]);
    const wk100 = buildFlows({ ...raw.flows, week: bump(raw.flows.week, "SubnetProtocolFlow", 51, 100_000_000_000n) }, HEAD, from, week);
    assert.deepEqual(wk100.leftOut, { d1: [], w1: [51] });
    assert.equal(wk100.week.block, WEEK);
    assert.equal(row(wk100, 51)[4], null);
    assert.equal(row(wk100, 51)[3], row(ok, 51)[3]);
    // the guard: every subnet's pool 1 TAO off at the anchor (a runtime that resets a counter). Most of those misses
    // are under 1% of their flow, but none is within 0.05 TAO and none has books: the counters are off, so the window
    // shows no flow at all, names no subnet as left out, and still counts what it compared; 7D stands
    const all = { ...raw.flows.anchor, SubnetTAO: raw.flows.anchor.SubnetTAO.map(([k, x]) => [k, x + 1_000_000_000n]) };
    const sys = buildFlows({ ...raw.flows, anchor: all }, HEAD, from, week);
    assert.equal(flowsOn(sys, "d1"), false);
    assert.ok(sys.rows.every((r) => r[3] === null));
    assert.deepEqual([sys.leftOut.d1, sys.off.d1], [[], []]);
    assert.deepEqual(sys.check.d1, { compared: 11, within: 0 });
    assert.match(warned.at(-1), /1D pool check: 0 of 11 subnets within 0\.05 TAO, counters off, no flows shown;/);
    assert.equal(flowsOn(sys, "w1"), true);
    assert.equal(flowCells(sys, 51, 1000, 1).flow1d, null, "a hidden window: no cell, not an empty one");
    // half of them off: the guard still holds when as many balance as miss, and fails with one more miss
    const order = ok.rows.filter((r) => typeof r[3] === "number").map((r) => r[0]);
    const offBy = (list) => ({ ...raw.flows.anchor, SubnetTAO: raw.flows.anchor.SubnetTAO.map(([k, x]) => [k, list.includes(k) ? x + 1_000_000_000n : x]) });
    const half = buildFlows({ ...raw.flows, anchor: offBy(order.slice(0, 5)) }, HEAD, from, week);
    assert.equal(flowsOn(half, "d1"), true);
    assert.deepEqual(half.check.d1, { compared: 11, within: 6 });
    const most = buildFlows({ ...raw.flows, anchor: offBy(order.slice(0, 6)) }, HEAD, from, week);
    assert.equal(flowsOn(most, "d1"), false);
    // subnets with books do not vote: with the 6 off on the books, the 5 that balance carry the window
    const lentMost = buildFlows({ ...raw.flows, anchor: books(offBy(order.slice(0, 6)), "Lending.SyntheticOutstanding", order.slice(0, 6).map((n) => [n, 1n])) }, HEAD, from, week);
    assert.equal(flowsOn(lentMost, "d1"), true);
    assert.deepEqual(lentMost.off.d1, order.slice(0, 6));
  } finally {
    console.warn = warn;
  }
  // a missing map or window start: that window is off, never zeros
  assert.equal(flowsOn(buildFlows({ ...raw.flows, week: null }, HEAD, from, week), "w1"), false);
  assert.equal(flowsOn(buildFlows(raw.flows, HEAD, from, null), "w1"), false);
  assert.equal(flowsOn(buildFlows(raw.flows, HEAD, null, week), "d1"), false);
  assert.equal(flowsOn(null, "d1"), false);
  assert.equal(flowsOn({ ...ok, flowOk: undefined }, "d1"), false, "an entry made before the flows");
  // the counters' rules: signed bigints, and a missing reading is no flow
  assert.deepEqual(flowBetween({ flow: -5_000_000_000n, proto: 0n, tao: 10n }, { flow: 1_000_000_000n, proto: 2n, tao: 6_000_000_012n }), { tao: 6, rao: 6_000_000_000n, miss: 0n });
  assert.equal(flowBetween({ flow: undefined, proto: 0n, tao: 0n }, { flow: 1n, proto: 0n, tao: 1n }), null);
  // the miss rule in integers, either sign of flow
  assert.equal(FLOW_OFF_PCT, 1);
  assert.equal(FLOW_OFF_FLOOR_RAO, 1_000_000_000n);
  assert.equal(offCounts(FLOW_CHECK_RAO, 0n), true);
  assert.equal(offCounts(FLOW_CHECK_RAO + 1n, 0n), true, "under the 1 TAO floor");
  assert.equal(offCounts(FLOW_OFF_FLOOR_RAO, 0n), true);
  assert.equal(offCounts(FLOW_OFF_FLOOR_RAO + 1n, 0n), false);
  assert.equal(offCounts(1_000_000_000n, -100_000_000_000n), true);
  assert.equal(offCounts(1_000_000_001n, -100_000_000_000n), false);
  assert.equal(offCounts(2_000_000_000n, 200_000_000_000n), true, "1% of the flow above the floor");
  assert.equal(offCounts(2_000_000_001n, -200_000_000_000n), false);
  // the Lending books ride in the same maps: no new POST, read at every window end
  // (Dec 17, 2026) and the pool tax's rate, one key in the same calls at every window end (runtime 508)
  assert.deepEqual([...FLOW_WEEK_ITEMS].sort(), ["Lending.LongLiftTotal", "Lending.ShortLiftTotal", "Lending.ShortProceedsTotal", "Lending.SyntheticOutstanding", "SubnetProtocolFlow", "SubnetTAO", "SubnetTaoFlow", "SubtensorModule.PoolLiquidityTaxBps"]);
  assert.ok(FLOW_HEAD_ITEMS.includes("SubtensorModule.PoolLiquidityTaxBps") && FLOW_ANCHOR_ITEMS.includes("SubtensorModule.PoolLiquidityTaxBps"));
  assert.ok(LENDING_ITEMS.every((i) => FLOW_HEAD_ITEMS.includes(i) && FLOW_ANCHOR_ITEMS.includes(i)));
  // and the open shorts' lift and proceeds (hub-bt-recent-v8): a shorted subnet whose miss they explain votes in the guard
  assert.ok(SHORT_BOOK_ITEMS.every((i) => FLOW_HEAD_ITEMS.includes(i) && FLOW_ANCHOR_ITEMS.includes(i) && FLOW_WEEK_ITEMS.includes(i)));
  // older entries (v5) have no lists: none, never a throw
  const v5 = { ...ok, off: undefined, lending: undefined };
  assert.deepEqual([offOf(v5, "d1"), lendingOf(v5, "w1"), leftOutOf(v5, "d1")], [[], [], []]);
});

test("flows: a subnet the chain does not emit to has no Root Prop; one registered after the anchor has no volume", async () => {
  const { built } = await readRecorded();
  const f = built.data.flows;
  // SN109: no first emission block, so the stored RootProp is left over from earlier (27.84% stored, 96.95% by formula)
  assert.equal(typeof row(f, 109)[1], "number");
  assert.equal(row(f, 109)[2], null);
  // SN133: registered at block 9,648,116, after the anchor: its counter restarted at 0, and it has no flow over either
  // window (the screener shows "new"); SN109, registered before the 7-day block, has both
  assert.equal(row(f, 133)[1], null);
  assert.deepEqual([row(f, 133)[3], row(f, 133)[4]], [null, null]);
  assert.deepEqual(flowCells(f, 133, 1000, 9_648_116).flow1d, "new");
  assert.deepEqual(flowCells(f, 133, 1000, 9_648_116).flow7d, "new");
  assert.equal(typeof row(f, 109)[3], "number");
  assert.equal(typeof row(f, 109)[4], "number");
  assert.equal((row(f, 133)[2] * 100).toFixed(2), "96.86");
});

test("flows: flowCells joins the snapshot's market cap and registration block (Vol/Cap from real numbers only)", async () => {
  const { built } = await readRecorded();
  const f = built.data.flows;
  const snap = new Map(FX.snapshot.subnets.map((s) => [s.netuid, s]));
  for (const n of TOP10) {
    const s = snap.get(n);
    const c = flowCells(f, n, s.marketCapTao, s.registeredAt);
    assert.equal(c.vol24hTao, row(f, n)[1]);
    assert.equal(c.volCap, row(f, n)[1] / s.marketCapTao);
    assert.equal(c.rootProp, row(f, n)[2]);
    assert.equal(c.flow1d, row(f, n)[3]);
    assert.equal(c.flow7d, row(f, n)[4]);
  }
  assert.equal((flowCells(f, 51, snap.get(51).marketCapTao, snap.get(51).registeredAt).volCap * 100).toFixed(2), "0.75");
  assert.equal((flowCells(f, 28, snap.get(28).marketCapTao, snap.get(28).registeredAt).volCap * 100).toFixed(2), "5.65");
  const none = { vol24hTao: null, volCap: null, rootProp: null, flow1d: null, flow7d: null };
  // no market cap, or none to divide by: no Vol/Cap
  assert.equal(flowCells(f, 51, null, 0).volCap, null);
  assert.equal(flowCells(f, 51, 0, 0).volCap, null);
  assert.equal(flowCells(f, 51, Number.NaN, 0).volCap, null);
  // the snapshot shows a registration after the archive head: the netuid's flows belong to the subnet before it
  assert.deepEqual(flowCells(f, 51, 1, HEAD + 1), none);
  // registered between the anchor and the head (by the snapshot): Root Prop stays, no 24h volume
  const mid = flowCells(f, 51, 1000, FROM + 1);
  assert.equal(mid.vol24hTao, null);
  assert.equal(mid.volCap, null);
  assert.equal(mid.rootProp, row(f, 51)[2]);
  assert.deepEqual([mid.flow1d, mid.flow7d], ["new", "new"]);
  // registered between the 7-day block and the 1D anchor: a 1D flow, "new" over 7D
  const wk = flowCells(f, 51, 1000, WEEK + 1);
  assert.deepEqual([wk.flow1d, wk.flow7d], [row(f, 51)[3], "new"]);
  // unknown registration (no snapshot): the archive's own check stands
  assert.equal(flowCells(f, 51, null, null).vol24hTao, row(f, 51)[1]);
  assert.deepEqual(flowCells(f, 999, 1, 0), none, "a netuid the archive does not list");
  assert.deepEqual(flowCells(null, 51, 1, 0), none);
  assert.deepEqual(flowCells(undefined, 51, 1, 0), none, "a cache entry made before the flows");
});

test("flows: a failed map read is tried once more; one that fails twice leaves only its columns n/a", async () => {
  // the head's map read fails once (a node that does not know the block yet): the second try answers
  const once = await readRecorded({ fail: (c, n) => c.method === "state_queryStorageAt" && n === 1 });
  assert.ok(once.built.data.flows, "flows after one retry");
  // the 1D map fails in the POST it shares with the 7D map: it alone is asked again, in one more POST
  const anchorHash = N.blockHashes[FROM];
  let failed = false;
  const oneD = await readRecorded({ fail: (c) => c.method === "state_queryStorageAt" && c.params[1] === anchorHash && !failed && (failed = true) });
  assert.ok(flowsOn(oneD.built.data.flows, "d1") && flowsOn(oneD.built.data.flows, "w1"));
  const maps = oneD.log.filter((calls) => calls.includes("state_queryStorageAt")).map((calls) => calls.length);
  assert.deepEqual(maps.sort(), [1, 1, 2]);
  // the anchor's read fails every time: Root Prop and the 7D flow are there, every volume and 1D flow is n/a
  const noAnchor = await readRecorded({ fail: (c) => c.method === "state_queryStorageAt" && c.params[1] === anchorHash });
  assert.ok(noAnchor.built.data.flows.rows.every((r) => r[1] === null && r[3] === null));
  assert.equal(flowsOn(noAnchor.built.data.flows, "d1"), false);
  assert.equal(row(noAnchor.built.data.flows, 51)[2], row(once.built.data.flows, 51)[2]);
  assert.equal(row(noAnchor.built.data.flows, 51)[4], row(once.built.data.flows, 51)[4]);
  // the head's read fails every time: no flows at all, and the prices are read as before
  const headHash = N.blockHashes[HEAD];
  const noHead = await readRecorded({ fail: (c) => c.method === "state_queryStorageAt" && c.params[1] === headHash });
  assert.equal(noHead.built.data.flows, null);
  assert.ok(noHead.built.data.anchors.every((a) => a.prices !== null));
  // no netuid list: no flows, prices as before
  const noKeys = await readRecorded({ fail: (c) => c.method === "state_getKeysPaged" });
  assert.equal(noKeys.built.data.flows, null);
  assert.equal(noKeys.built.data.prices.length > 100, true);
});

test("E1: a price call that fails is made once more on its own; one that fails twice leaves only its anchor empty", async () => {
  const h1Hash = N.blockHashes[9_649_138];
  const calls = (log) => log.flat().filter((m) => m === "state_call").length;
  // the 1H anchor's call fails once: asked again alone, every anchor priced
  let failed = false;
  const once = await readRecorded({ fail: (c) => c.method === "state_call" && c.params[2] === h1Hash && !failed && (failed = true) });
  assert.ok(once.built.data.anchors.every((a) => a.prices !== null));
  assert.equal(calls(once.log), 5);
  assert.deepEqual(once.built.data.anchors[0].prices, (await readRecorded()).built.data.anchors[0].prices);
  // it fails every time: one retry only, 1H empty, 4H and 1D priced, the read stands
  const twice = await readRecorded({ fail: (c) => c.method === "state_call" && c.params[2] === h1Hash });
  assert.equal(calls(twice.log), 5);
  assert.deepEqual(twice.built.data.anchors.map((a) => a.prices !== null), [false, true, true]);
  // the head's call fails once: asked again, the read stands
  const headHash = N.blockHashes[HEAD];
  let headFailed = false;
  const head = await readRecorded({ fail: (c) => c.method === "state_call" && c.params[2] === headHash && !headFailed && (headFailed = true) });
  assert.ok(head.built.data.prices.length > 0);
  // the 1H block's hash missing from the guesses' answer: its hash, time and prices are read again (two POSTs)
  const node = recorded();
  let dropped = false;
  const post = async (url, body) => {
    const res = await node.post(url, body);
    const c = JSON.parse(body);
    if (dropped || c[0].method !== "chain_getBlockHash" || c[0].params[0].length < 2) return res;
    dropped = true;
    const out = JSON.parse(res.text);
    out[0].result[c[0].params[0].indexOf(9_649_138)] = null;
    return { ...res, text: JSON.stringify(out) };
  };
  const rpc = createRpc({ urls: ["https://archive.example"], post, gapMs: 0, deadline: Date.now() + 60_000 });
  const raw = await readRecentRaw(rpc, () => Promise.resolve(B), all, RECENT_MARGIN);
  const built = buildRecent(raw);
  assert.ok(dropped);
  assert.deepEqual(built.data.anchors.map((a) => a.prices !== null), [true, true, true]);
  assert.equal(built.data.headTs - built.data.anchors[0].ts, 3_600_000, "its own time, read again");
});

test("flows: they may finish at most graceMs after the prices; later, they are left out", async () => {
  const slow = await readRecorded({ hang: (c) => c.method === "state_queryStorageAt" }, 20);
  assert.equal(slow.raw.flows, null);
  assert.equal(slow.built.data.flows, null);
  assert.ok(slow.built.data.prices.length > 100);
});

test("flows: the 24-hour window needs a 1D anchor whose time passed buildRecent's check", async () => {
  const { raw } = await readRecorded();
  const off = buildRecent({ ...raw, anchors: raw.anchors.map((a) => (a.key === "d1" ? { ...a, ts: BigInt(Number(raw.headTs) - 3 * 86_400_000) } : a)) });
  assert.equal(off.data.flows.from, null);
  assert.ok(off.data.flows.rows.every((r) => r[1] === null && r[3] === null), "no window, no volume and no 1D flow");
  assert.equal(flowsOn(off.data.flows, "d1"), false);
  // the 7-day block's time off by a day and more: no 7D flow
  const offWeek = buildRecent({ ...raw, week: { ...raw.week, ts: BigInt(Number(raw.headTs) - 11 * 86_400_000) } });
  assert.equal(offWeek.data.flows.week, null);
  assert.equal(flowsOn(offWeek.data.flows, "w1"), false);
  assert.equal(flowsOn(offWeek.data.flows, "d1"), true);
  assert.equal(buildRecent({ ...raw, week: null }).data.flows.week, null);
  assert.equal(row(off.data.flows, 51)[2] > 0, true, "Root Prop does not need the window");
  // flows that do not look right are left out, never a failed read
  const dup = buildRecent({ ...raw, flows: { ...raw.flows, netuids: [...raw.flows.netuids, 51] } });
  assert.equal(dup.data.flows, null);
  assert.ok(dup.data.prices.length > 100);
  const noFlows = buildRecent({ ...raw, flows: undefined });
  assert.equal(noFlows.data.flows, null);
});

test("flows: the counter's rules (bigint difference, restart at registration, never negative)", () => {
  // u128 rao: the difference is taken before converting, so a large counter loses nothing
  assert.equal(volumeBetween(7_074_050_777_991_237n, 7_082_322_849_276_487n, 0, 100), 8272.07128525);
  assert.equal(volumeBetween(10n ** 30n, 10n ** 30n + 5_000_000_000n, 0, 100), 5);
  assert.equal(volumeBetween(5n, 4n, 0, 100), null, "a counter that went down");
  assert.equal(volumeBetween(0n, 4n, 101, 100), null, "registered after the window started");
  assert.equal(volumeBetween(0n, 4_000_000_000n, 100, 100), 4, "registered at the anchor block: the counter at the anchor is the new subnet's");
  assert.equal(volumeBetween(0n, 4n, null, 100), null, "unknown registration");
  assert.equal(volumeBetween(undefined, 4n, 0, 100), null);
  assert.equal(volumeBetween(1.5, 4n, 0, 100), null);
  assert.equal(volumeBetween(-1, 4n, 0, 100), null);
  // RootProp is U96F32: 32 fraction bits
  assert.equal(rootPropOf(2n ** 31n), 0.5);
  assert.equal(rootPropOf(0x22204033n), 572538931 / 2 ** 32);
  assert.equal(rootPropOf(2n ** 33n), null, "above 1");
  assert.equal(rootPropOf("0x01"), null);
  // get_subnets_to_emit_to: a first emission block, SubtokenEnabled and NetworkRegistrationAllowed
  assert.equal(emitsTo(7_000_000n, true, true), true);
  assert.equal(emitsTo(undefined, true, true), false);
  assert.equal(emitsTo(7_000_000n, false, true), false);
  assert.equal(emitsTo(7_000_000n, true, false), false);
});

test("flows: buildFlows needs the head's netuids and maps; the anchor is optional", async () => {
  const { raw } = await readRecorded();
  const from = { block: FROM, ts: 1 };
  assert.equal(buildFlows(null, HEAD, from), null);
  assert.equal(buildFlows({ ...raw.flows, head: null }, HEAD, from), null);
  assert.equal(buildFlows({ ...raw.flows, netuids: null }, HEAD, from), null);
  assert.throws(() => buildFlows({ ...raw.flows, head: { SubnetVolume: [] } }, HEAD, from), /incomplete/);
  assert.throws(() => buildFlows({ ...raw.flows, netuids: [0] }, HEAD, from), /no subnets/);
  const noAnchor = buildFlows({ ...raw.flows, anchor: null }, HEAD, from);
  assert.ok(noAnchor.rows.every((r) => r[1] === null));
  // a subnet missing from the anchor's answer is n/a, never "the whole counter"
  const cut = { ...raw.flows, anchor: { SubnetVolume: raw.flows.anchor.SubnetVolume.filter(([n]) => n !== 51) } };
  assert.equal(row(buildFlows(cut, HEAD, from), 51)[1], null);
  assert.deepEqual([...FLOW_HEAD_ITEMS].sort(), [
    "FirstEmissionBlockNumber",
    "Lending.LongLiftTotal",
    "Lending.ShortLiftTotal",
    "Lending.ShortProceedsTotal",
    "Lending.SyntheticOutstanding",
    "NetworkRegisteredAt",
    "NetworkRegistrationAllowed",
    "RootProp",
    "SubnetProtocolFlow",
    "SubnetTAO",
    "SubnetTaoFlow",
    "SubnetVolume",
    "SubtensorModule.PoolLiquidityTaxBps",
    "SubtokenEnabled",
  ]);
  // the entry stays small: under 80 bytes a subnet with both flows, plus the two windows' sums (v4, about 120 bytes;
  // v6 adds the pools, about 180) and the v6 lists and counts (about 100 bytes with none named; 4 bytes a netuid named)
  const built = buildFlows(raw.flows, HEAD, from, { block: WEEK, ts: 1 });
  const len = (x) => JSON.stringify(x).length;
  assert.ok(len(built) - len(built.sums) - len(built.off) - len(built.lending) - len(built.check) < 80 * raw.flows.netuids.length);
  assert.ok(len(built.sums) < 240);
  assert.ok(len(built.off) + len(built.lending) + len(built.check) < 120);
});

test("flows: the netuid list is NetworksAdded's keys at the head, sorted", async () => {
  const node = recorded();
  const rpc = createRpc({ urls: ["https://archive.example"], post: node.post, gapMs: 0, deadline: Date.now() + 60_000 });
  const list = await subnetNetuids(rpc, B, N.blockHashes[HEAD]);
  assert.deepEqual(list, [0, 3, 4, 8, 9, 28, 44, 51, 53, 64, 109, 120, 133]);
});

test("screener: Vol 24h, Vol/Cap and Root Prop reach the rows through flowCells, sort with n/a last and go with 1H to 1D", async () => {
  const { built } = await readRecorded();
  const f = built.data.flows;
  const rows = FX.snapshot.subnets.map((s) => ({ ...s, priceTao: 0.1, poolTao: 1000, emissionShare: 0.01, emissionOn: true, started: true }));
  const registeredAt = new Map(FX.snapshot.subnets.map((s) => [s.netuid, s.registeredAt]));
  const items = screenerItems({ rows, registeredAt, recent: built.data, ids: null, month: null });
  const by = new Map(items.map((r) => [r.netuid, r]));
  for (const s of FX.snapshot.subnets) {
    const c = flowCells(f, s.netuid, s.marketCapTao, s.registeredAt);
    const r = by.get(s.netuid);
    // to six significant digits (smaller client props), and every cell prints the same as from the full value
    const s6 = (x) => (x === null ? null : Number(x.toPrecision(6)));
    assert.deepEqual([r.vol24h, r.volCap, r.rootProp], [s6(c.vol24hTao), s6(c.volCap), s6(c.rootProp)], `SN${s.netuid}`);
    assert.deepEqual(
      [compactAmount(r.vol24h), sharePct(r.volCap), sharePct(r.rootProp)],
      [compactAmount(c.vol24hTao), sharePct(c.volCap), sharePct(c.rootProp)],
      `SN${s.netuid} printed`,
    );
  }
  // SN109's few thousandths of a TAO read "<0.01", not "0.00" (Vol/Cap beside it reads "<0.01%")
  assert.ok(by.get(109).vol24h > 0 && by.get(109).vol24h < 0.005);
  assert.equal(compactAmount(by.get(109).vol24h), "<0.01");
  // the cells as printed: Vol 24h compact TAO (the market cap's convention), Vol/Cap and Root Prop as shares
  assert.equal(compact(by.get(51).vol24h), "5.43K");
  assert.equal(sharePct(by.get(51).volCap), "0.75%");
  assert.equal(sharePct(by.get(51).rootProp), "13.33%");
  assert.equal(compact(by.get(28).vol24h), "8.27K");
  assert.equal(sharePct(by.get(28).volCap), "5.65%");
  // SN109 (not emitted to): no Root Prop; SN133 (registered after the 1D block): no volume, a Root Prop
  assert.equal(by.get(109).rootProp, null);
  assert.deepEqual([by.get(133).vol24h, by.get(133).volCap], [null, null]);
  assert.equal(sharePct(by.get(133).rootProp), "96.86%");
  // the columns sit between market cap and Last 7 days in the reference's order
  const keys = SCR_COLUMNS.map((c) => c.key);
  assert.deepEqual(keys.slice(keys.indexOf("m1")), ["m1", "marketCapTao", "vol24h", "flow1d", "volCap", "poolTao", "rootProp"]);
  // Flow 1D and the detail's Flow 7D, to six significant digits; SN133 (registered after the 1D block) reads "new"
  assert.equal(by.get(51).flow1d, Number(row(f, 51)[3].toPrecision(6)));
  assert.equal(by.get(51).flow7d, Number(row(f, 51)[4].toPrecision(6)));
  assert.deepEqual([by.get(133).flow1d, by.get(133).flow7d], ["new", "new"]);
  assert.deepEqual(
    sortItems(items, "flow1d", "desc").map((r) => r.netuid),
    [53, 4, 51, 28, 109, 120, 3, 44, 9, 64, 8, 133],
    "inflow first, the largest outflow last, new after it",
  );
  // numeric sort both ways, n/a last both ways
  for (const key of ["vol24h", "volCap", "rootProp"]) {
    for (const dir of ["asc", "desc"]) {
      const out = sortItems(items, key, dir);
      const vals = out.map((r) => r[key]);
      const firstNull = vals.indexOf(null);
      const known = firstNull === -1 ? vals : vals.slice(0, firstNull);
      assert.ok(firstNull === -1 || vals.slice(firstNull).every((v) => v === null), `${key} ${dir}: n/a last`);
      assert.deepEqual(known, [...known].sort((a, b) => (dir === "asc" ? a - b : b - a)), `${key} ${dir}`);
    }
  }
  assert.equal(sortItems(items, "vol24h", "desc")[0].netuid, 28, "SN28 swapped the most TAO in this read");
  assert.equal(sortItems(items, "rootProp", "desc").at(-1).netuid, 109);
  // they come with the 1H to 1D archive read: n/a together when it is gone, and without its flows (an old v1 entry)
  for (const k of ["h1", "h4", "d1", "vol24h", "flow1d", "volCap", "rootProp"]) assert.ok(RECENT_COLS.includes(k), k);
  assert.deepEqual(sortItems(items, "vol24h", "desc", RECENT_COLS).map((r) => r.netuid), [...items.map((r) => r.netuid)].sort((a, b) => a - b));
  const old = screenerItems({ rows, registeredAt, recent: { ...built.data, flows: undefined }, ids: null, month: null });
  assert.ok(old.every((r) => r.vol24h === null && r.volCap === null && r.rootProp === null && r.flow1d === null && r.flow7d === null));
  const none = screenerItems({ rows, registeredAt, recent: null, ids: null, month: null });
  assert.ok(none.every((r) => r.vol24h === null && r.volCap === null && r.rootProp === null && r.flow1d === null));
});

// ---------- chain track, B3 (Dec 14, 2026): hub-bt-recent-v4, each window's chain flow and root change for Stake flow
// (lib/hub/subnetFlows.ts WindowSums), from the reads the screener already makes: 0 new POSTs.
test("stake flow: root's SubnetTAO is in the reader's key list; each window's root change and chain flow, to the rao", async () => {
  const { raw, built, log } = await readRecorded();
  assert.ok(raw.flows.netuids.includes(0), "NetworksAdded lists root, so every map is read for netuid 0");
  const map = (maps, item) => new Map(maps[item]);
  for (const at of ["head", "anchor", "week"]) assert.ok(map(raw.flows[at], "SubnetTAO").has(0), `root's pool at the ${at}`);
  const f = built.data.flows;
  // root: SubnetTAO[0] at the head minus at the window's start, as the node answered it
  const rootAt = (at) => map(raw.flows[at], "SubnetTAO").get(0);
  assert.equal(typeof rootAt("head"), "bigint");
  assert.equal(f.sums.d1.rootDeltaTao, Number(rootAt("head") - rootAt("anchor")) / 1e9);
  assert.equal(f.sums.w1.rootDeltaTao, Number(rootAt("head") - rootAt("week")) / 1e9);
  // chain flow: SubnetProtocolFlow's change over the same subnets as the window's flows (hand-decoded for the ten
  // verified subnets, the codecs' values for the rest)
  const verified = new Map(FX.verified.subnets.map((s) => [s.netuid, s]));
  for (const [win, at, key] of [["d1", "anchor", "From"], ["w1", "week", "Week"]]) {
    let proto = 0n;
    for (const r of f.rows) {
      if (r[win === "d1" ? 3 : 4] === null) continue;
      const v = verified.get(r[0]);
      proto += v ? i64(v.protocolFlowAtHead) - i64(v[`protocolFlowAt${key}`]) : map(raw.flows.head, "SubnetProtocolFlow").get(r[0]) - map(raw.flows[at], "SubnetProtocolFlow").get(r[0]);
    }
    assert.equal(f.sums[win].protoTao, Number(proto) / 1e9, `${win} chain flow`);
  }
  // still 15 POSTs: the sums come from the maps already read
  assert.equal(log.length, 15);
  // the pools: SubnetTAO's change over the same subnets (v6), here equal to flow plus chain flow within the base misses
  for (const [win, at] of [["d1", "anchor"], ["w1", "week"]]) {
    let pool = 0n;
    for (const r of f.rows) if (r[win === "d1" ? 3 : 4] !== null) pool += map(raw.flows.head, "SubnetTAO").get(r[0]) - map(raw.flows[at], "SubnetTAO").get(r[0]);
    assert.equal(f.sums[win].poolTao, Number(pool) / 1e9, `${win} pools`);
  }
  // a subnet left out by its pool check is out of the chain flow and the pools too; root's change does not need the
  // subnets' check
  const from = { block: FROM, ts: 1 };
  const week = { block: WEEK, ts: 1 };
  const warn = console.warn;
  console.warn = () => {};
  try {
    // SN9 60 TAO off on a 572 TAO flow: left out
    const off = buildFlows({ ...raw.flows, anchor: { ...raw.flows.anchor, SubnetTAO: raw.flows.anchor.SubnetTAO.map(([k, x]) => [k, k === 9 ? x + 60_000_000_000n : x]) } }, HEAD, from, week);
    assert.deepEqual(off.leftOut.d1, [9]);
    const p9 = map(raw.flows.head, "SubnetProtocolFlow").get(9) - map(raw.flows.anchor, "SubnetProtocolFlow").get(9);
    assert.ok(Math.abs(off.sums.d1.protoTao - (f.sums.d1.protoTao - Number(p9) / 1e9)) < 1e-6);
    const t9 = map(raw.flows.head, "SubnetTAO").get(9) - map(raw.flows.anchor, "SubnetTAO").get(9);
    assert.ok(Math.abs(off.sums.d1.poolTao - (f.sums.d1.poolTao - Number(t9) / 1e9)) < 1e-6);
    assert.equal(off.sums.d1.rootDeltaTao, f.sums.d1.rootDeltaTao);
    assert.deepEqual(off.sums.w1, f.sums.w1);
    // one counted although its pool missed (0.06 TAO) stays in every sum, its pool as the chain has it
    const near = buildFlows({ ...raw.flows, anchor: { ...raw.flows.anchor, SubnetTAO: raw.flows.anchor.SubnetTAO.map(([k, x]) => [k, k === 9 ? x + 60_000_000n : x]) } }, HEAD, from, week);
    assert.deepEqual(near.off.d1, [9]);
    assert.equal(near.sums.d1.protoTao, f.sums.d1.protoTao);
    assert.ok(Math.abs(near.sums.d1.poolTao - (f.sums.d1.poolTao - 0.06)) < 1e-6);
    // no window start: no sums for that window
    assert.equal(buildFlows(raw.flows, HEAD, null, week).sums.d1, null);
  } finally {
    console.warn = warn;
  }
});

test("stake flow panel: 1D and 7D net, in and out, top 8 each way, from the same rows; a window with no flows has no flow tile", async () => {
  const { recentView, stakeFlowTiles, stakeFlowAnswer, signedTao, topBars, layoutFlowBars, FLOW_TOP } = await import("../lib/hub/charts/stakeFlow.ts");
  const { built } = await readRecorded();
  const f = built.data.flows;
  const subnets = f.rows.map((r) => ({ netuid: r[0], name: `n${r[0]}`, poolTao: 1000 + r[0], registeredAt: 1 }));
  const root = { rootTao: 4_000_000, stakeTao: 5_000_000 };
  for (const [win, col, sums] of [["1D", 3, f.sums.d1], ["7D", 4, f.sums.w1]]) {
    const v = recentView(win, f, built.data.headTs, subnets, root, null);
    const vals = f.rows.map((r) => r[col]).filter((x) => typeof x === "number");
    assert.equal(v.ok, true);
    assert.equal(v.net, vals.reduce((s, x) => s + x, 0));
    assert.equal(v.inflow, vals.filter((x) => x > 0).reduce((s, x) => s + x, 0));
    assert.equal(v.outflow, vals.filter((x) => x < 0).reduce((s, x) => s + x, 0));
    assert.equal(v.inCount + v.outCount, vals.filter((x) => x !== 0).length);
    assert.equal(v.proto, sums.protoTao);
    assert.equal(v.root, sums.rootDeltaTao);
    assert.equal(v.pools, sums.poolTao, "pools: the pools' own change");
    assert.ok(Math.abs(v.pools - (v.net + v.proto)) < 0.01, "here every pool balances: net plus chain flow, within 0.01 τ");
    // an entry made before v6 (no poolTao): net plus chain flow
    const v5 = recentView(win, { ...f, sums: { d1: { ...f.sums.d1, poolTao: undefined }, w1: { ...f.sums.w1, poolTao: undefined } } }, built.data.headTs, subnets, root, null);
    assert.ok(Math.abs(v5.pools - (v5.net + v5.proto)) < 1e-9);
    // the bars: the largest inflows then the largest outflows, at most 8 each
    const ins = v.bars.filter((b) => b.tao > 0);
    const outs = v.bars.filter((b) => b.tao < 0);
    assert.ok(ins.length <= FLOW_TOP && outs.length <= FLOW_TOP);
    assert.deepEqual(ins.map((b) => b.tao), vals.filter((x) => x > 0).sort((a, b) => b - a).slice(0, FLOW_TOP));
    assert.deepEqual(outs.map((b) => b.tao), vals.filter((x) => x < 0).sort((a, b) => a - b).slice(0, FLOW_TOP));
    assert.equal(v.table.rows.length, vals.length, "every compared subnet in the table");
    const tiles = stakeFlowTiles(v, 300, 0.8);
    assert.equal(tiles.length, 4);
    assert.equal(tiles[0].label, `Net flow ${win}`);
    assert.equal(tiles[3].sub, "80.0% of stake");
    const m = layoutFlowBars(v.bars, 900);
    assert.equal(m.hits.length, v.bars.length);
    assert.ok(m.nodes.every((n) => !/gold/.test(n.c)));
    assert.ok(m.nodes.filter((n) => n.t === "path").every((n) => n.c === "m-long" || n.c === "m-short"));
    // phones: each name over its own bar, nearer to it than to the bar above
    const p = layoutFlowBars(v.bars, 320);
    const name1 = p.nodes.filter((n) => n.c === "t-name")[1];
    const bar0Bottom = p.hits[0].cy + 6;
    assert.equal(p.hits[0].h, 40);
    assert.equal(p.hits[0].cy - 11, p.nodes.filter((n) => n.c === "t-name")[0].y, "name 11 px over its bar's middle");
    assert.ok(name1.y - 10 - bar0Bottom >= 12, "the next name sits well clear of the bar above");
  }
  // eight of each at most, from more than eight
  const many = Array.from({ length: 30 }, (_, i) => ({ netuid: i + 1, tao: i % 2 ? i : -i }));
  const bars = topBars(many, new Map());
  assert.equal(bars.length, 16);
  assert.deepEqual(bars.slice(0, 3).map((b) => b.tao), [29, 27, 25]);
  assert.deepEqual(bars.slice(8, 11).map((b) => b.tao), [-28, -26, -24]);
  // a window whose guard did not hold (every pool 1 TAO off at the anchor: the counters are off): no flow tile and no
  // bars, never an n/a tile, no subnet named; root's change stays (it does not need the subnets' check); the other
  // window stays
  const { raw } = await readRecorded();
  const warn = console.warn;
  console.warn = () => {};
  let off;
  try {
    off = buildFlows({ ...raw.flows, anchor: { ...raw.flows.anchor, SubnetTAO: raw.flows.anchor.SubnetTAO.map(([k, x]) => [k, k ? x + 1_000_000_000n : x]) } }, HEAD, f.from, f.week);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(off.flowOk, { d1: false, w1: true });
  const v1 = recentView("1D", off, built.data.headTs, subnets, root, null);
  const t1 = stakeFlowTiles(v1, 300, 0.8);
  assert.equal(v1.bars, null);
  assert.deepEqual(t1.map((t) => t.label), ["Root TAO 1D"]);
  assert.equal(t1[0].value, signedTao(f.sums.d1.rootDeltaTao));
  assert.equal(v1.how.find((h) => h.term === "Pool check").text, "0 of 11 within 0.05 τ, counters off, no flows shown");
  assert.ok(!v1.how.some((h) => ["Left out", "Pool off, position open", "Pool off, under 1 τ or 1% of flow", "Shorts", "Subnets compared"].includes(h.term)), "a hidden window names no subnet");
  assert.equal(recentView("1D", { ...off, check: { d1: { compared: 0, within: 0 }, w1: null } }, built.data.headTs, subnets, root, null).how.find((h) => h.term === "Pool check").text, "no subnet to compare, no flows shown");
  assert.equal(recentView("7D", off, built.data.headTs, subnets, root, null).ok, true);
  assert.equal(layoutFlowBars([], 320).nodes[0].s, "No flows");
  // no read at all: no tile, How says the check did not run
  const none = recentView("1D", null, null, null, root, null);
  assert.equal(none.net, null);
  assert.deepEqual(stakeFlowTiles(none, 300, 0.8), []);
  assert.equal(none.how.find((h) => h.term === "Pool check").text, "not run, the window's blocks did not load");
  assert.ok(!none.how.some((h) => h.term === "Subnets compared"), "no count for a read that did not run");
  assert.equal(stakeFlowAnswer(none), "No stake flow shown over 1D.");
});

test("stake flow panel fix round: 1D's tiles and How to the letter, the other window's column, never n/a in the table", async () => {
  const { recentView, stakeFlowTiles } = await import("../lib/hub/charts/stakeFlow.ts");
  const { built } = await readRecorded();
  const f = built.data.flows;
  const subnets = f.rows.map((r) => ({ netuid: r[0], name: `n${r[0]}`, poolTao: 1000 + r[0], registeredAt: 1 }));
  const v = recentView("1D", f, built.data.headTs, subnets, { rootTao: 4_000_000, stakeTao: 5_000_000 }, null);
  const vals = f.rows.map((r) => r[3]).filter((x) => typeof x === "number");
  const [net, io, chain] = stakeFlowTiles(v, 300, 0.8);
  // the Net flow's dollars at the TAO price, the counts under In and Out, Pools under Chain flow, each with its unit
  assert.equal(net.sub, signedCompactUsd(v.net * 300));
  assert.equal(io.cols[0].sub, `${vals.filter((x) => x > 0).length} subnets`);
  assert.equal(io.cols[1].sub, `${vals.filter((x) => x < 0).length} subnets`);
  assert.deepEqual(io.cols.map((c) => c.unit), ["τ", "τ"], "In and out carry τ like every other TAO tile");
  assert.equal(chain.sub, `Pools ${v.pools > 0 ? "+" : ""}${Math.round(v.pools).toLocaleString("en-US")} τ`);
  // the chain flow tile has its tone like the others (it was the text colour)
  assert.equal(chain.tone, v.proto > 0 ? "up" : "down");
  // How: the counts add up (in plus out plus zero is compared), the new subnets counted from the snapshot's list
  const how = Object.fromEntries(v.how.map((h) => [h.term, h.text]));
  const flat = vals.filter((x) => x === 0).length;
  assert.equal(how["Subnets compared"], flat ? `${vals.length}, ${flat} with no flow` : String(vals.length));
  const zeroed = { ...f, rows: f.rows.map((r, i) => (i === 0 ? [r[0], r[1], r[2], 0, ...r.slice(4)] : r)) };
  const zv = recentView("1D", zeroed, built.data.headTs, subnets, null, null);
  assert.equal(Object.fromEntries(zv.how.map((h) => [h.term, h.text]))["Subnets compared"], `${zv.inCount + zv.outCount + 1}, 1 with no flow`);
  assert.equal(v.inCount + v.outCount + vals.filter((x) => x === 0).length, vals.length);
  assert.equal(how["New subnets"], "0 registered after the start, not compared");
  const later = subnets.map((s, i) => (i < 2 ? { ...s, registeredAt: f.from.block + 1 } : s));
  assert.equal(Object.fromEntries(recentView("1D", f, built.data.headTs, later, null, null).how.map((h) => [h.term, h.text]))["New subnets"], "2 registered after the start, not compared");
  assert.equal(how["Pool check"], "every compared subnet within 0.05 τ");
  assert.ok(!Object.keys(how).some((t) => /^(Left out|Pool off|Shorts)/.test(t)));
  // SN9 0.06 TAO off (counted), SN51 1 rao past 1% of its flow (left out): both named, the count says so; no Shorts
  // line for a window before shorting went live (block 9,729,691)
  const { raw } = await readRecorded();
  const warn = console.warn;
  console.warn = () => {};
  let mixed;
  try {
    const anchor = { ...raw.flows.anchor, SubnetTAO: raw.flows.anchor.SubnetTAO.map(([k, x]) => [k, k === 9 ? x + 60_000_000n : k === 51 ? x + 7_507_766_528n : x]) };
    mixed = buildFlows({ ...raw.flows, anchor }, HEAD, f.from, f.week);
  } finally {
    console.warn = warn;
  }
  const mh = Object.fromEntries(recentView("1D", mixed, built.data.headTs, subnets, null, null).how.map((h) => [h.term, h.text]));
  assert.equal(mh["Pool check"], "9 of 11 within 0.05 τ");
  assert.equal(mh["Pool off, under 1 τ or 1% of flow"], "SN9; counted");
  assert.equal(mh["Left out"], "SN51: pool off by over 1 τ and 1% of the flow, no position open");
  assert.ok(!("Pool off, position open" in mh));
  assert.equal(mh["Subnets compared"], "10");
  assert.ok(!("Shorts" in mh), "the fixture's head is before shorting");
  // the table: both windows' columns while both passed; a subnet registered after the 7D start reads "new" there,
  // a value the read did not have an empty cell, never n/a
  assert.deepEqual(v.table.columns.map((c) => c.label), ["Subnet", "Flow 1D τ", "Flow 7D τ", "Pool τ"]);
  const young = f.rows.find((r) => typeof r[3] === "number");
  const holed = { ...f, rows: f.rows.map((r) => (r === young ? [...r.slice(0, 4), null, ...r.slice(5)] : r)) };
  const reg = subnets.map((s) => (s.netuid === young[0] ? { ...s, registeredAt: f.week.block + 1 } : s));
  const row = (view, n) => view.table.rows.find((r) => r[0] === `SN${n} n${n}`);
  assert.equal(row(recentView("1D", holed, built.data.headTs, reg, null, null), young[0])[2], "new");
  assert.equal(row(recentView("1D", holed, built.data.headTs, subnets, null, null), young[0])[2], "");
  for (const view of [v, recentView("7D", f, built.data.headTs, subnets, null, null), recentView("1D", holed, built.data.headTs, reg, null, null)]) {
    assert.ok(!view.table.rows.some((r) => r.includes("n/a")), `${view.win}: no n/a cell`);
  }
  // the other window's column is left out when that window did not pass its check
  const off = recentView("1D", { ...f, flowOk: { d1: true, w1: false } }, built.data.headTs, subnets, null, null);
  assert.deepEqual(off.table.columns.map((c) => c.label), ["Subnet", "Flow 1D τ", "Pool τ"]);
  assert.ok(off.table.rows.every((r) => r.length === 3));
});
