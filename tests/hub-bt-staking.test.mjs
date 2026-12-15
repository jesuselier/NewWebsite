// Staking (Dec 14, 2026, PLAN 3.5 and 3.6): the extended snapshot (hub-bittensor-v3) replayed through the real reader
// at block 9,722,076 (probe P1), checked against the chain's own answers in the same recording (root_share from
// get_subnet_emission_weights_v2) and against sums computed here from the raw values; then the soft items (a corrupt
// or missing new item makes only its own numbers null), the gate closed, and the branches live data never hits.
import test from "node:test";
import assert from "node:assert/strict";
import { BT_RPC, ChainError, PER_SUBNET_MAPS, SOFT_ITEMS, createRpc, readMetadata, readSnapshot, resetBuilders } from "../lib/hub/chain.ts";
import { RAO, buildBittensor } from "../lib/hub/bittensor.ts";
import { emitsTo } from "../lib/hub/subnetFlows.ts";
import { V0, gateOf, rolesOf, rootConcentration, rootShare, rootYield, splitOf } from "../lib/hub/staking.ts";
import { NAME_INSET, STAKING_INLINE_W, gateSub, layoutStaking, roleRows, stakingAnswer, stakingHow, stakingTable, stakingTiles } from "../lib/hub/charts/staking.ts";
import { textWidth } from "../lib/hub/viz/marks.ts";
import { REGISTRATION_DEFINITIONS, STAKING_DEFINITIONS } from "../lib/hub/definitions.ts";
import { SNAP_V3, replayV3 } from "./hub-bt-fixtures.mjs";

const E = SNAP_V3.expected;
const META_HEX = SNAP_V3.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
const { builder: B } = readMetadata(META_HEX);
const U64 = 2 ** 64;
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));

async function read(opts = {}) {
  resetBuilders(opts.seed);
  const log = [];
  const raw = await readSnapshot(createRpc({ urls: [BT_RPC], post: replayV3({ log, patch: opts.patch }), gapMs: 0, deadline: Date.now() + 60_000 }));
  return { raw, log };
}

/** The storage key of a plain value (what the reader asks state_getStorage for). */
const keyOf = (pallet, item, ...k) => B.buildStorage(pallet, item).keys.enc(...k);
/** Patch one state_getStorage answer by key. */
const storagePatch = (key, value) => (method, params) => (method === "state_getStorage" && params[0] === key ? value : undefined);

const base = await read();
const built = buildBittensor(base.raw);
const st = built.data.staking;

test("v3 read: 3 POSTs when warm (4 cold), POST 2 is 23 calls, POST 3 one state_queryStorageAt of nine maps", async () => {
  assert.deepEqual(base.log.map((l) => l.length), [2, 1, 23, 1]);
  assert.deepEqual(base.log[3], ["state_queryStorageAt"]);
  assert.deepEqual(PER_SUBNET_MAPS.map(([p, i]) => `${p}.${i}`), SNAP_V3.plan.post3Maps, "the recorded map order");
  assert.equal(SOFT_ITEMS.length, 11);
  assert.deepEqual(base.raw.soft, []);
  assert.equal(base.raw.block, 9_722_076);
  assert.equal(base.raw.specVersion, 502);
  const warm = [];
  await readSnapshot(createRpc({ urls: [BT_RPC], post: replayV3({ log: warm }), gapMs: 0, deadline: Date.now() + 60_000 }));
  assert.deepEqual(warm.map((l) => l.length), [2, 23, 1], "the metadata is kept per spec");
  const keys = SNAP_V3.entries.find(([m]) => m === "state_queryStorageAt")[1][0].length;
  assert.equal(keys, 9 * 139, "nine maps for every registered netuid, root included");
});

test("staking: TAO issued, staked and root, to the rao", () => {
  assert.equal(base.raw.totalIssuance, BigInt(E.issuedRao));
  assert.equal(base.raw.totalStake, BigInt(E.totalStakeRao));
  const root = base.raw.dynamicInfo.find((d) => d && d.netuid === 0);
  assert.equal(root.tao_in, BigInt(E.rootRao));
  assert.equal(st.issuedTao, Number(BigInt(E.issuedRao)) / RAO);
  assert.equal(st.stakeTao, Number(BigInt(E.totalStakeRao)) / RAO);
  assert.equal(st.rootTao, Number(BigInt(E.rootRao)) / RAO);
  assert.ok(rel(st.stakeTao / st.issuedTao, E.stakedPct) < 1e-12);
  assert.equal(st.taoWeight, E.taoWeight);
  assert.equal(base.raw.maxTake, E.maxTakeRaw);
  assert.equal(st.maxTake, 11_796 / 65_535);
  assert.equal(st.minTake, 0);
  assert.deepEqual(st.betaIndex && { block: st.betaIndex.block, ok: st.betaIndex.level > 0.5 && st.betaIndex.level < 2 }, { block: 9_721_915, ok: true });
});

test("root share r_n: equals the chain's own root_share (get_subnet_emission_weights_v2) within 1e-8, on five subnets", () => {
  const call = B.buildRuntimeCall("SubnetInfoRuntimeApi", "get_subnet_emission_weights_v2");
  const x = (Number(BigInt(E.rootRao)) / RAO) * (Number(base.raw.taoWeight) / U64);
  const checked = [];
  for (const [m, p, r] of SNAP_V3.entries) {
    if (m !== "state_call" || p[0] !== "SubnetInfoRuntimeApi_get_subnet_emission_weights_v2") continue;
    const info = call.value.dec(r);
    const n = info.netuid;
    const d = base.raw.dynamicInfo.find((q) => q && q.netuid === n);
    const maps = base.raw.perSubnet.get(n);
    const V = Number(maps.emissionWeights[3]) / U64;
    const A = (Number(d.alpha_in) + Number(d.alpha_out) + Number(maps.alphaReservoir)) / RAO;
    // by hand here, then through the module
    const mine = Math.min(V, (((1 - 11_796 / 65_535) / 2) * x) / (x + A));
    const chain = Number(info.root_share) / U64;
    assert.ok(Math.abs(mine - chain) < 1e-8, `SN${n}: ${mine} vs ${chain}`);
    assert.equal(rootShare(V, x, A), mine);
    checked.push(n);
  }
  assert.deepEqual(checked, [3, 64, 120, 119, 73]);
  assert.equal(V0, (1 - 11_796 / 65_535) / 2);
});

test("roles: they add up to every emit-to subnet's alpha_out_emission x 7,200 x spot price, within 1e-9", () => {
  const price = new Map(base.raw.prices.map((p) => [p.netuid, Number(p.price) / RAO]));
  let sum = 0;
  let n = 0;
  for (const d of base.raw.dynamicInfo) {
    if (!d || d.netuid === 0) continue;
    const m = base.raw.perSubnet.get(d.netuid);
    if (!emitsTo(m.firstEmissionBlock, m.subtokenEnabled, m.registrationAllowed)) continue;
    sum += (Number(d.alpha_out_emission) / RAO) * 7200 * price.get(d.netuid);
    n++;
  }
  const r = st.roles;
  assert.equal(n, 135);
  assert.equal(r.subnets, 135);
  assert.ok(rel(r.total, sum) < 1e-9, `${r.total} vs ${sum}`);
  const parts = r.miners + r.subnetStakers + r.owners + r.root + r.gamma + r.burned + r.recycled;
  assert.ok(rel(parts, r.total) < 1e-9, `${parts} vs ${r.total}`);
  const want = E.rolesPerDayEmitTo;
  for (const [k, w] of [["miners", "miners"], ["subnetStakers", "subnetStakers"], ["owners", "owners"], ["root", "root"], ["gamma", "gamma"], ["burned", "burnedAlpha"], ["total", "total"]]) {
    assert.ok(rel(r[k], want[w]) < 1e-9, `${k}: ${r[k]} vs ${want[w]}`);
  }
  assert.equal(r.recycled, 0);
});

test("root gate: open at 1.1488688 over 135 subnets; closed (the sum forced to 0.99) root is paid 0% and its alpha recycled", () => {
  assert.ok(Math.abs(st.gate.sum - E.gate.sumEmaEmitTo) < 1e-12);
  assert.equal(st.gate.subnets, E.gate.emitToSize);
  assert.equal(st.gate.open, true);
  // every subnet's moving price set so the 135 the chain emits to add up to 0.99
  const each = BigInt(Math.floor((0.99 / 135) * 2 ** 32));
  const raw = { ...base.raw, dynamicInfo: base.raw.dynamicInfo.map((d) => (d && d.netuid !== 0 ? { ...d, moving_price: each } : d)) };
  const closed = buildBittensor(raw).data.staking;
  assert.equal(closed.gate.open, false);
  assert.ok(Math.abs(closed.gate.sum - 0.99) < 1e-6, String(closed.gate.sum));
  assert.equal(closed.roles.root, 0);
  assert.ok(rel(closed.roles.recycled, st.roles.root) < 1e-12, "root's part is recycled");
  assert.ok(rel(closed.roles.total, st.roles.total) < 1e-12);
  const y = rootYield(closed, built.data.network.blockEmissionTao);
  assert.equal(y.gross, 0);
  assert.equal(y.net, 0);
  assert.ok(Math.abs(y.afterInflation - (1 / (1 + y.inflation) - 1)) < 1e-15);
  const t = stakingTiles(closed, built.data.network.blockEmissionTao, null);
  assert.deepEqual([t.gross, t.net, t.gate, t.gateSub], ["0.00%", "0.00%", "Closed", "EMA 0.99\u202f<\u202f1"]);
  // a gate at exactly 1 is closed (open only above 1)
  assert.equal(gateOf([{ emaTao: 1, firstEmission: 5n, subtokenEnabled: true, registrationAllowed: true }]).open, false);
});

test("yield: gross, net of the largest take, inflation and after inflation, as the formulas say", () => {
  const y = rootYield(st, built.data.network.blockEmissionTao);
  assert.ok(rel(y.gross, E.rootYieldGross) < 1e-12);
  assert.ok(rel(y.gross, (st.roles.root * 365) / st.rootTao) < 1e-15);
  assert.ok(rel(y.net, E.rootYieldNetMaxTake) < 1e-12);
  assert.ok(rel(y.net, y.gross * (1 - 11_796 / 65_535)) < 1e-15);
  assert.ok(rel(y.inflation, E.yearlyInflation) < 1e-12);
  assert.ok(rel(y.inflation, (0.5 * 7200 * 365) / st.issuedTao) < 1e-12);
  assert.ok(rel(y.afterInflation, E.afterInflation) < 1e-12);
  assert.ok(Math.abs(y.afterInflation - ((1 + y.gross) / (1 + y.inflation) - 1)) < 1e-15);
  // a hand-made case: 10% against 5% is 4.76%
  const toy = rootYield({ ...st, roles: { ...st.roles, root: 100 }, rootTao: 365_000, issuedTao: (0.5 * 7200 * 365) / 0.05 }, 0.5);
  assert.ok(Math.abs(toy.gross - 0.1) < 1e-15 && Math.abs(toy.inflation - 0.05) < 1e-15);
  assert.ok(Math.abs(toy.afterInflation - (1.1 / 1.05 - 1)) < 1e-15);
});

test("tiles, table and How lines: the panel's text at block 9,722,076", () => {
  const root = { block: 9_722_080, uids: 64, withStake: 64, permits: 48, sumTao: 5_668_690.57, top1: 0.17954, top5: 0.63356, top10: 0.78438, half: 3 };
  const t = stakingTiles(st, built.data.network.blockEmissionTao, root);
  assert.deepEqual(
    [t.gross, t.takeKey, t.net, t.afterInflation, t.afterTone, t.inflationSub, t.gate, t.gateSub, t.staked, t.stakedSub, t.half, t.halfSub],
    ["6.72%", "18% take", "5.51%", "-3.95%", "down", "gross vs 11.11%", "Open", "EMA 1.15\u202f>\u202f1", "63.83%", "7,551,050 τ", "3 of 64", "root UIDs"],
  );
  for (const s of [t.inflationSub, t.gateSub, t.stakedSub, t.halfSub, "a year, alpha at spot"]) assert.ok(s.split(" ").length <= 6, s);
  // review fixes (Dec 14, 2026): the split tile's visible keys name the root yield ("Gross" alone did not; the label
  // is for screen readers only), and the third-width tiles' subs fit one line of a 320 px phone. By this estimate
  // "7,550,105 τ" (68) and "EMA 1.15 > 1" (74) fit an 81 px tile on one line in Chrome; "EMA sum 1.147" (81) and
  // "validators on root" (111) took two
  assert.deepEqual(t.items.map((i) => i.label), ["Root yield", "After inflation", "Root gate", "Staked", "Hold half of root"]);
  assert.deepEqual(t.items[0].cols.map((c) => [c.key, c.short, c.value]), [["Root yield", "Root", "6.72%"], ["18% take", undefined, "5.51%"]]);
  assert.equal(t.items[0].sub, "a year, alpha at spot");
  assert.deepEqual(t.items.slice(1).map((i) => [i.value, i.sub]), [["-3.95%", "gross vs 11.11%"], ["Open", t.gateSub], ["63.83%", "7,551,050 τ"], ["3 of 64", "root UIDs"]]);
  for (const i of t.items.slice(2)) assert.ok(textWidth(i.sub, 11, "body") <= 76, `${i.label}: "${i.sub}" ${textWidth(i.sub, 11, "body")}`);
  assert.ok(!/validator/.test(t.halfSub), "the 64 are root UIDs, 48 of them with a validator permit");
  // the denominator is every root UID, staked or not, and one UID reads singular
  assert.equal(stakingTiles(st, built.data.network.blockEmissionTao, { ...root, withStake: 60 }).half, "3 of 64");
  const one = stakingTiles(st, built.data.network.blockEmissionTao, { ...root, uids: 1, withStake: 1, half: 1 });
  assert.deepEqual([one.half, one.halfSub], ["1 of 1", "root UID"]);
  // without the hourly root read: Hold half of root is left out (four tiles), never a visible n/a
  const none = stakingTiles(st, built.data.network.blockEmissionTao, null);
  assert.equal(none.half, null);
  assert.deepEqual(none.items.map((i) => i.label), ["Root yield", "After inflation", "Root gate", "Staked"]);
  assert.ok(none.items.every((i) => i.value !== null || i.cols), "no tile reads n/a");
  assert.deepEqual(stakingTable(st.roles), [
    ["Miners", "3,490.3", "41.8%"],
    ["Subnet stakers", "2,285.6", "27.4%"],
    ["Owners", "1,394.4", "16.7%"],
    ["Root stakers", "1,045.6", "12.5%"],
    ["Gamma", "68.6", "0.8%"],
    ["Burned alpha", "64.5", "0.8%"],
    ["Total", "8,349.2", "100.0%"],
  ]);
  const how = Object.fromEntries(stakingHow(st, built.data.network.block, built.asOf, built.data.network.blockEmissionTao, root).map((i) => [i.term, i.text]));
  assert.equal(how.Block, "9,722,076, Dec 14, 17:27 UTC");
  assert.equal(how["Root τ"], "5,677,385");
  assert.equal(how.TaoWeight, "0.18");
  assert.equal(how["Take range"], "0% to 18%");
  assert.equal(how["Minted vs alpha"], "3,600 τ vs 8,349 τ a day");
  assert.equal(how["Root UIDs"], "64, 48 with a validator permit");
  assert.equal(how["Top 1, 5, 10"], "18.0%, 63.4%, 78.4% of the 64 UIDs' root stake");
  assert.equal(how["Gate subnets"], "135 the chain emits to, EMA sum 1.149");
  assert.equal(how["Root read"], "block 9,722,080, hourly");
  assert.match(stakingAnswer(st.roles), /^Miners are paid the most: 3,490\.3 τ of 8,349\.2 τ a day; root stakers get 1,045\.6 τ \(12\.5%\)\.$/);
  for (const s of [...Object.values(how), stakingAnswer(st.roles)]) assert.ok(!/[–—]/.test(s));
});

test("chart: one bar per role, largest first, root's in the categorical token and every other neutral, never gold", () => {
  assert.deepEqual(roleRows(st.roles).map((r) => r.label), ["Miners", "Subnet stakers", "Owners", "Root stakers", "Gamma", "Burned alpha"]);
  for (const w of [1000, 760, 324]) {
    const m = layoutStaking(st.roles, w);
    const bars = m.nodes.filter((n) => n.t === "path");
    assert.equal(bars.length, 6);
    assert.deepEqual(bars.filter((b) => b.c === "m-cat1").map((b) => b.k), ["root"]);
    assert.ok(bars.every((b) => b.c === "m-cat1" || b.c === "m-other"));
    assert.equal(m.hits.length, 6);
    assert.ok(m.hits.every((h) => h.h >= 24));
    assert.ok(!JSON.stringify(m).match(/gold/i));
    // every value label inside the width
    for (const n of m.nodes.filter((x) => x.t === "text")) assert.ok(n.x >= 0 && n.x < m.w, `${w}: ${n.s} at ${n.x}`);
  }
  // recycled alpha gets a row only when there is any
  assert.equal(roleRows({ ...st.roles, recycled: 5 }).length, 7);
  // phones: each name sits over its bar 10 px right of the axis line, never on it (Dec 14, 2026 review); from 440 px
  // the names are a column left of the axis
  for (const w of [324, 360, STAKING_INLINE_W - 1]) {
    const m = layoutStaking(st.roles, w);
    const axis = m.nodes.find((n) => n.t === "line" && n.c === "viz-axis");
    const names = m.nodes.filter((n) => n.t === "text" && n.c === "t-name");
    assert.equal(names.length, 6);
    for (const n of names) {
      assert.equal(n.x, NAME_INSET, `${w}: ${n.s}`);
      assert.ok(n.x >= axis.x1 + 8, `${w}: ${n.s} clear of the axis at ${axis.x1}`);
      assert.ok(n.x + textWidth(n.s, 13, "body") <= w, `${w}: ${n.s} inside`);
    }
  }
  for (const n of layoutStaking(st.roles, STAKING_INLINE_W).nodes.filter((x) => x.t === "text" && x.c === "t-name")) assert.equal(n.x, 0);
});

test("root gate sub: the EMA sum against 1, the sign the sum's own, more decimals only next to 1", () => {
  assert.equal(gateSub(1.1488688), "EMA 1.15\u202f>\u202f1");
  assert.equal(gateSub(0.99), "EMA 0.99\u202f<\u202f1");
  assert.equal(gateSub(1.004), "EMA 1.004\u202f>\u202f1", "never 1.00 > 1");
  assert.equal(gateSub(0.9996), "EMA 0.9996\u202f<\u202f1", "never 1.00 < 1");
  assert.equal(gateSub(1), "EMA 1.00\u202f=\u202f1");
  // no break inside "1.15 > 1": the only space a line may break at is after EMA
  assert.equal(gateSub(1.2).split(" ").length, 2);
});

test("root concentration: UIDs with no stake count in the UIDs, not in withStake; half and the top shares", () => {
  const c = rootConcentration([5_000_000_000n, 3_000_000_000n, 0n]);
  assert.deepEqual([c.uids, c.withStake, c.sumTao, c.half], [3, 2, 8, 1]);
  assert.equal(c.top1, 5 / 8);
  assert.equal(c.top5, 1);
  // half is more than half: two equal stakes need both
  assert.equal(rootConcentration([1n, 1n]).half, 2);
  assert.deepEqual(rootConcentration([]), { uids: 0, withStake: 0, sumTao: 0, top1: 0, top5: 0, top10: 0, half: 0 });
});

test("emit-to wiring: each of the three maps alone takes a subnet out of the gate and the roles", async () => {
  // SN3 with registration not allowed, SN4 with its subtoken disabled (its first emission block kept), SN5 with no
  // first emission block: in the recording each holds on all three, so each patch decides on its own
  const enc = (item, n) => B.buildStorage("SubtensorModule", item).keys.enc(n).toLowerCase();
  const patched = new Map([
    [enc("NetworkRegistrationAllowed", 3), "0x00"],
    [enc("SubtokenEnabled", 4), "0x00"],
    [enc("FirstEmissionBlockNumber", 5), null],
  ]);
  for (const n of [3, 4, 5]) {
    const m = base.raw.perSubnet.get(n);
    assert.ok(emitsTo(m.firstEmissionBlock, m.subtokenEnabled, m.registrationAllowed), `SN${n} is emitted to in the recording`);
  }
  const { raw } = await read({
    patch: (m, p, r) => (m === "state_queryStorageAt" ? [{ ...r[0], changes: r[0].changes.map(([k, v]) => [k, patched.has(k.toLowerCase()) ? patched.get(k.toLowerCase()) : v]) }] : undefined),
  });
  assert.equal(raw.perSubnet.get(3).registrationAllowed, false);
  assert.equal(raw.perSubnet.get(4).subtokenEnabled, false);
  assert.ok(raw.perSubnet.get(4).firstEmissionBlock !== undefined && raw.perSubnet.get(4).firstEmissionBlock !== null);
  assert.ok(raw.perSubnet.get(5).firstEmissionBlock === undefined || raw.perSubnet.get(5).firstEmissionBlock === null);
  const out = buildBittensor(raw).data.staking;
  assert.equal(out.gate.subnets, 132);
  assert.equal(out.roles.subnets, 132);
  const ema = (n) => built.data.subnets.find((x) => x.netuid === n).emaTao;
  assert.ok(Math.abs(st.gate.sum - out.gate.sum - (ema(3) + ema(4) + ema(5))) < 1e-12, `${st.gate.sum} - ${out.gate.sum}`);
  assert.ok(out.roles.total < st.roles.total);
});

test("synthetic: the roles use the chain's TaoWeight, not a fixed 0.18", () => {
  const one = (o) => ({
    netuid: 1, alphaOutEmission: 1, priceTao: 0.01, emaTao: 2, alphaIn: 3_000_000, alphaOut: 0, reservoir: 0, gamma: 0,
    split: [0, 0, 0.18, 0.41, 0.41], firstEmission: 5n, subtokenEnabled: true, registrationAllowed: true, ...o,
  });
  const g = gateOf([one()]);
  const t18 = rolesOf([one()], 5_000_000, 0.18, g);
  const t36 = rolesOf([one()], 5_000_000, 0.36, g);
  assert.ok(Math.abs(t18.root - rootShare(0.41, 900_000, 3_000_000) * 72) < 1e-12);
  assert.ok(Math.abs(t36.root - rootShare(0.41, 1_800_000, 3_000_000) * 72) < 1e-12);
  assert.ok(t36.root > t18.root);
});

test("soft decode: a corrupt new item reads null and the snapshot still stands; an old item still fails loudly", async () => {
  const tw = keyOf("SubtensorModule", "TaoWeight");
  const { raw, log } = await read({ patch: storagePatch(tw, "0x01") });
  assert.equal(log[2].length, 23);
  assert.equal(raw.taoWeight, null);
  assert.deepEqual(raw.soft, ["taoWeight"]);
  const { data } = buildBittensor(raw);
  assert.equal(data.staking.taoWeight, null);
  assert.equal(data.staking.roles, null, "the roles need TaoWeight: n/a, never a guess");
  assert.equal(data.staking.stakeTao, st.stakeTao, "the other new items are untouched");
  assert.equal(data.staking.registration.costTao, st.registration.costTao);
  assert.equal(data.subnets.length, built.data.subnets.length, "today's panels keep their numbers");
  // one subnet's SubnetEmissionWeights corrupt in POST 3: that subnet's split is null, the map is named, nothing fails
  const ew = B.buildStorage("SubtensorModule", "SubnetEmissionWeights").keys.enc(3).toLowerCase();
  const bad = await read({
    patch: (m, p, r) => (m === "state_queryStorageAt" ? [{ ...r[0], changes: r[0].changes.map(([k, v]) => [k, k.toLowerCase() === ew ? "0x01" : v]) }] : undefined),
  });
  assert.equal(bad.raw.perSubnet.get(3).emissionWeights, null);
  assert.deepEqual(bad.raw.soft, ["SubnetEmissionWeights"]);
  assert.equal(splitOf(bad.raw.perSubnet.get(4).emissionWeights).length, 5);
  assert.equal(buildBittensor(bad.raw).data.staking.roles, null);
  // a JSON-RPC error on a new item is soft too
  const cost = await read({ patch: (m, p) => (m === "state_call" && p[0] === "SubnetRegistrationRuntimeApi_get_network_registration_cost" ? "0x" : undefined) });
  assert.equal(cost.raw.regCost, null);
  assert.equal(buildBittensor(cost.raw).data.staking.registration, null);
  // an old item is not soft
  const ti = keyOf("SubtensorModule", "TotalIssuance");
  await assert.rejects(read({ patch: storagePatch(ti, "0x01") }), ChainError);
});

test("absent storage is the metadata's default, never null: an absent MaxDelegateTake gives a take of 0.179995", async () => {
  const { raw } = await read({ patch: storagePatch(keyOf("SubtensorModule", "MaxDelegateTake"), null) });
  assert.equal(raw.maxTake, 11_796);
  assert.deepEqual(raw.soft, []);
  const take = buildBittensor(raw).data.staking.maxTake;
  assert.equal(take.toFixed(6), "0.179995");
});

test("a runtime without a new item: it is not asked for (22 calls), reads null, and the snapshot stands", async () => {
  const seed = {
    specVersion: 502,
    builder: {
      ...B,
      buildStorage: (pallet, item) => {
        if (item === "TaoWeight" || item === "FeeRate") throw new Error(`no ${item}`);
        return B.buildStorage(pallet, item);
      },
    },
  };
  const { raw, log } = await read({ seed });
  assert.deepEqual(log.map((l) => l.length), [2, 22, 1]);
  assert.deepEqual(raw.soft.sort(), ["FeeRate", "taoWeight"]);
  assert.equal(raw.perSubnet.get(3).feeRate, null);
  const { data } = buildBittensor(raw);
  assert.equal(data.subnets.find((s) => s.netuid === 3).feeRate, null);
  assert.equal(data.staking.roles, null);
  resetBuilders();
});

test("synthetic: root's share is capped by the validator slot V, and the reservoir counts in A", () => {
  const x = 1_000_000;
  // a tiny subnet: the baseline (V0 x x / (x + A)) is near V0, above a small V, so r = V
  assert.equal(rootShare(0.01, x, 1), 0.01);
  assert.ok(rootShare(0.5, x, 1) < 0.5 && Math.abs(rootShare(0.5, x, 1) - (V0 * x) / (x + 1)) < 1e-15);
  // the reservoir is alpha too: it lowers root's share the same as alpha in the pool
  assert.equal(rootShare(0.5, x, 3_000_000 + 1_000_000), rootShare(0.5, x, 4_000_000));
  assert.ok(rootShare(0.5, x, 4_000_000) < rootShare(0.5, x, 3_000_000));
  // through the roles: with V capped, the subnet's own stakers get nothing and root the whole slot
  const one = (o) => ({
    netuid: 1, alphaOutEmission: 1, priceTao: 0.01, emaTao: 2, alphaIn: 1, alphaOut: 0, reservoir: 0, gamma: 0,
    split: [0, 0, 0.18, 0.01, 0.81], firstEmission: 5n, subtokenEnabled: true, registrationAllowed: true, ...o,
  });
  const g = gateOf([one()]);
  const capped = rolesOf([one()], 5_000_000, 0.18, g);
  assert.ok(Math.abs(capped.root - 0.01 * 72) < 1e-12 && Math.abs(capped.subnetStakers) < 1e-12);
  // a non-zero reservoir on a large subnet lowers root's part and raises the stakers'
  const big = one({ alphaIn: 3_000_000, split: [0, 0, 0.18, 0.41, 0.41] });
  const without = rolesOf([big], 5_000_000, 0.18, g);
  const withRes = rolesOf([{ ...big, reservoir: 2_000_000 }], 5_000_000, 0.18, g);
  assert.ok(withRes.root < without.root && withRes.subnetStakers > without.subnetStakers);
  assert.ok(Math.abs(withRes.root - rootShare(0.41, 900_000, 5_000_000) * 72) < 1e-12);
  // the fixture's subnets have no reservoir today: the branch is only reached here
  assert.ok([...base.raw.perSubnet.values()].every((m) => m.alphaReservoir === 0n));
  // a split that does not add up to 1 with gamma is not trusted
  assert.equal(rolesOf([one({ split: [0, 0, 0.18, 0.41, 0.3] })], 5_000_000, 0.18, g), null);
  // an unknown emit-to set (a map unread) leaves the gate unknown
  assert.equal(gateOf([one({ subtokenEnabled: null })]), null);
});

test("no keys stored: the cached entry holds totals only, and the definitions are short and plain", () => {
  const entry = JSON.stringify(built.data.staking);
  assert.ok(!/hotkey|coldkey|owner_|"owner"|5[1-9A-HJ-NP-Za-km-z]{46}/.test(entry));
  assert.ok(entry.length < 1500, `${entry.length} bytes`);
  for (const d of [...STAKING_DEFINITIONS, ...REGISTRATION_DEFINITIONS]) {
    assert.ok(d.text.length <= 244, d.term);
    assert.ok(!/[–—]/.test(d.text + d.term));
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(d.text + d.term), d.term);
  }
  // the Staking panel's lines; the registration cost's line is the Deregistration watch's, last in the footer's list
  // (integration fixes, Dec 15, 2026: the footer follows the panels' order)
  assert.deepEqual(STAKING_DEFINITIONS.map((d) => d.term), ["Root yield", "After inflation", "Root gate", "Staked", "Hold half of root", "Emission by role"]);
  assert.deepEqual(REGISTRATION_DEFINITIONS.map((d) => d.term), ["Registration cost"]);
});
