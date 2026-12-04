// The subnet screener's Vol (24h), Vol/Cap and Root Prop (lib/hub/subnetFlows.ts), read with the 5-minute archive read
// (lib/hub/bittensorReader.ts readRecentRaw). Fixture: every answer the archive node gave that read on Dec 4, 2026
// (head 9,649,438, 1D anchor 9,642,238), cut to 13 subnets, replayed by a small node stand-in; the same values read
// again with plain JSON-RPC (hand-built keys, decoded by hand) as `verified`; the snapshot's market caps.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { builderFromMetadata, createRpc } from "../lib/hub/chain.ts";
import { readRecentRaw, subnetNetuids } from "../lib/hub/bittensorReader.ts";
import { RECENT_MARGIN, buildRecent } from "../lib/hub/bittensorRecent.ts";
import { FLOW_HEAD_ITEMS, buildFlows, emitsTo, flowCells, rootPropOf, volumeBetween } from "../lib/hub/subnetFlows.ts";
import { RECENT_COLS, SCR_COLUMNS, screenerItems, sortItems } from "../lib/hub/bittensorScreener.ts";
import { compact, compactAmount, sharePct } from "../lib/hub/format.ts";

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const FX = gz("bt-flows-2026-12-04.json.gz");
const N = FX.node;
// The Dec 2 recording's metadata (spec 497): the items read here have the same layout in spec 498.
const REC = gz("bt-rpc.json.gz");
const B = builderFromMetadata(REC.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2]);
const HEAD = 9_649_438;
const FROM = 9_642_238;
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

const row = (flows, n) => flows.rows.find((r) => r[0] === n);

test("flows: the recorded archive read gives the head, a 24-hour window and one row per subnet, root left out", async () => {
  const { built, log } = await readRecorded();
  const f = built.data.flows;
  assert.equal(f.head, HEAD);
  assert.deepEqual(f.from, { block: FROM, ts: built.data.headTs - 86_400_000 }, "the 1D anchor, exactly 24 hours before the head");
  assert.deepEqual(
    f.rows.map((r) => r[0]),
    [3, 4, 8, 9, 28, 44, 51, 53, 64, 109, 120, 133],
  );
  // the prices are read as before; the flows add three POSTs (the netuid list and the two per-subnet map reads)
  const methods = log.flat();
  assert.equal(methods.filter((m) => m === "state_getKeysPaged").length, 1);
  assert.equal(methods.filter((m) => m === "state_queryStorageAt").length, 2);
  assert.equal(methods.filter((m) => m === "state_call").length, 4);
  assert.ok(log.every((calls) => !calls.includes("state_queryStorageAt") || calls.length === 1), "each map read is its own POST");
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

test("flows: a subnet the chain does not emit to has no Root Prop; one registered after the anchor has no volume", async () => {
  const { built } = await readRecorded();
  const f = built.data.flows;
  // SN109: no first emission block, so the stored RootProp is left over from earlier (27.84% stored, 96.95% by formula)
  assert.equal(typeof row(f, 109)[1], "number");
  assert.equal(row(f, 109)[2], null);
  // SN133: registered at block 9,648,116, after the anchor: its counter restarted at 0
  assert.equal(row(f, 133)[1], null);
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
  }
  assert.equal((flowCells(f, 51, snap.get(51).marketCapTao, snap.get(51).registeredAt).volCap * 100).toFixed(2), "0.75");
  assert.equal((flowCells(f, 28, snap.get(28).marketCapTao, snap.get(28).registeredAt).volCap * 100).toFixed(2), "5.65");
  const none = { vol24hTao: null, volCap: null, rootProp: null };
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
  // the anchor's read fails every time: Root Prop is there, every volume is n/a
  const anchorHash = N.blockHashes[FROM];
  const noAnchor = await readRecorded({ fail: (c) => c.method === "state_queryStorageAt" && c.params[1] === anchorHash });
  assert.ok(noAnchor.built.data.flows.rows.every((r) => r[1] === null));
  assert.equal(row(noAnchor.built.data.flows, 51)[2], row(once.built.data.flows, 51)[2]);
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
  assert.ok(off.data.flows.rows.every((r) => r[1] === null), "no window, no volume");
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
  assert.deepEqual([...FLOW_HEAD_ITEMS].sort(), ["FirstEmissionBlockNumber", "NetworkRegisteredAt", "NetworkRegistrationAllowed", "RootProp", "SubnetVolume", "SubtokenEnabled"]);
  // the entry stays small: about 30 bytes a subnet
  assert.ok(JSON.stringify(buildFlows(raw.flows, HEAD, from)).length < 40 * raw.flows.netuids.length);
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
  assert.deepEqual(keys.slice(keys.indexOf("m1")), ["m1", "marketCapTao", "vol24h", "volCap", "poolTao", "rootProp"]);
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
  for (const k of ["h1", "h4", "d1", "vol24h", "volCap", "rootProp"]) assert.ok(RECENT_COLS.includes(k), k);
  assert.deepEqual(sortItems(items, "vol24h", "desc", RECENT_COLS).map((r) => r.netuid), [...items.map((r) => r.netuid)].sort((a, b) => a - b));
  const old = screenerItems({ rows, registeredAt, recent: { ...built.data, flows: undefined }, ids: null, month: null });
  assert.ok(old.every((r) => r.vol24h === null && r.volCap === null && r.rootProp === null));
  const none = screenerItems({ rows, registeredAt, recent: null, ids: null, month: null });
  assert.ok(none.every((r) => r.vol24h === null && r.volCap === null && r.rootProp === null));
});
