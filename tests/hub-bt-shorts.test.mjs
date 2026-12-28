// Subnet shorts (Dec 16, 2026, Jesus: "see if it can find shorting on Bittensor & the current active trades for
// shorting"): the Lending pallet read (lib/hub/shorts.ts), the panel's layout (lib/hub/charts/shorts.ts) and the panel
// (ShortsPanel.tsx, charts/ShortsTable.tsx).
// Fixtures: bt-shorts-9732052.json.gz, every answer the public node gave the hub's own readShortsRaw at block 9,732,052
// (Dec 16, 2026: 3 POSTs, 35 calls, 10 shorts on 9 subnets) with the spec 507 metadata; and the values an independent
// read verified at block 9,731,928 (11 shorts; plain JSON-RPC and its own SCALE decoding), written out below.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
import ts from "typescript";
import { AccountId } from "@polkadot-api/substrate-bindings";
import { ARCHIVE_BATCH_MAX, builderFromMetadata, createRpc } from "../lib/hub/chain.ts";
import { BLOCK_MS, MAX_CALLS, SHORTS_ROWS, VIEW_MAX, buildShorts, estUtc, readShortsRaw, shortOwner, valueRao } from "../lib/hub/shorts.ts";
import * as shortsLayout from "../lib/hub/charts/shorts.ts";
import { END_WINDOW_BLOCKS, SHORTS_FIRST, capUsed, fullestCap, limitText, nameSn, nameSnText, shortsHow, shortsLimits, shortsMoreWords, shortsRows, shortsSubnetRows, shortsTiles, signedTao, taoTile } from "../lib/hub/charts/shorts.ts";
import * as format from "../lib/hub/format.ts";
import * as shortsLib from "../lib/hub/shorts.ts";
import * as shorters from "../lib/hub/shorters.ts";
import { SHORTS_DEFINITIONS, bittensorDefinitions } from "../lib/hub/definitions.ts";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));

const FX = gz("bt-shorts-9732052.json.gz");
const B507 = builderFromMetadata(FX.metadata);

const FILES = {
  reader: "lib/hub/shorts.ts",
  layout: "lib/hub/charts/shorts.ts",
  panel: "app/(swarm)/swarm/hub/_components/ShortsPanel.tsx",
  table: "app/(swarm)/swarm/hub/_components/charts/ShortsTable.tsx",
};

/** What both public nodes answer a batch of more than 50 calls (probed Dec 16, 2026): one error object, not a list. */
const TOO_LARGE = { jsonrpc: "2.0", error: { code: -32010, message: "The batch request was too large", data: "Exceeded max limit of 50" }, id: null };

/**
 * A node that answers from the recording (by method and params); `edit(call, result)` may change an answer, `extra(call)`
 * may answer a call the recording does not hold. Like the public nodes, it refuses any batch of more than 50 calls.
 */
function recorded({ edit, fail, extra } = {}) {
  const answers = new Map(FX.entries.map(([m, p, r]) => [`${m} ${JSON.stringify(p)}`, r]));
  const log = [];
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => (c.method === "state_call" ? `state_call:${c.params[0]}` : c.method)));
    if (calls.length > 50) return { status: 200, text: JSON.stringify(TOO_LARGE) };
    const out = calls.map((c) => {
      const x = extra ? extra(c) : undefined;
      if (x !== undefined) return { jsonrpc: "2.0", id: c.id, result: x };
      const k = `${c.method} ${JSON.stringify(c.params)}`;
      if (fail && fail(c)) return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: "Client error: Execution failed" } };
      if (!answers.has(k)) return { jsonrpc: "2.0", id: c.id, error: { code: 4001, message: `not recorded: ${k.slice(0, 80)}` } };
      const r = answers.get(k);
      return { jsonrpc: "2.0", id: c.id, result: edit ? edit(c, r) : r };
    });
    return { status: 200, text: JSON.stringify(out) };
  };
  return { post, log };
}

const rpcOf = (node) => createRpc({ urls: [FX.node], post: node.post, gapMs: 0, deadline: Date.now() + 60_000 });
const at507 = async (spec) => {
  assert.equal(spec, 507);
  return B507;
};

// ---------- 1. Decode: VERIFY's SN16 short (opened at block 9,731,875), key and value as the node gave them at 9,731,928

const SN16_KEY =
  "0xdd16f7b10cde22d7f3f35de6fcd954eb9a4ea0593d7f97323d947a42bc6c26391000a945b2a699a9cdf27861b926ef4effbbe252135b387b83ffb400c97eaa58915938c3c8c38de20ea0f53338e559798c18";
const SN16_RAW =
  "0xd3fa35fe6f000000ebe0cf11000000003893573e00000000237f9400000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000ff889400000098a1e1110000000001ebe0cf1100000000";

test("1 decode: a Positions key and value with the spec 507 metadata", () => {
  const s = B507.buildStorage("Lending", "Positions");
  assert.deepEqual(s.keys.dec(SN16_KEY), [16, "5HBT4UHjgUuu5sHaXuW8kAFyhKUP43szcNQ7bSHBwiC1xeoZ"]);
  const p = s.value.dec(SN16_RAW);
  assert.equal(p.q, 481006320339n);
  assert.equal(p.proceeds, 298836203n);
  assert.equal(p.collateral, 1045926712n);
  assert.equal(p.opened_at, 9731875);
  assert.equal(p.kind.type, "Lift");
  assert.equal(p.lifted_tao, 299999640n);
  assert.equal(p.interest_base, 298836203n);
  assert.equal(p.overdue, false);
});

// ---------- 2. The reader against the recorded node

test("2 reader: 3 POSTs, 6 + S + 2N calls, and the chain's own views agree with the stored shorts", async () => {
  const node = recorded();
  const raw = await readShortsRaw(rpcOf(node), at507);
  const N = raw.positions.length;
  const S = new Set(raw.positions.map((x) => x.netuid)).size;
  assert.equal(N, 10);
  assert.equal(S, 9);
  assert.equal(node.log.length, 3, "three POSTs");
  assert.equal(node.log.flat().length, 6 + S + 2 * N);
  assert.equal(node.log.flat().length, 35);
  assert.ok(node.log.every((p) => p.length <= MAX_CALLS));
  assert.deepEqual(node.log[0], ["chain_getFinalizedHead", "state_getRuntimeVersion"]);
  assert.deepEqual(node.log[1], ["chain_getHeader", "state_queryStorageAt", "state_getKeysPaged"]);
  // head state only: every call after the first is pinned to the finalized hash, and nothing asks for an older block
  const hash = FX.entries[0][2];
  for (const [m, p] of FX.entries.slice(2)) assert.ok(JSON.stringify(p).includes(hash), `${m} is pinned to the head`);
  assert.ok(!node.log.flat().some((m) => m === "chain_getBlockHash" || m === "state_getStorage"), "no archive reads");
  // the shorter wallets' head read is pinned to the same hash (hub-bt-shorts-v2 keeps it: tests/hub-bt-shorters.test.mjs)
  assert.equal(raw.hash, hash);
  assert.equal(buildShorts(raw).hash, hash);
  assert.throws(() => buildShorts({ ...raw, hash: "0x12" }), /has no hash/);
  assert.equal(raw.block, 9732052);
  assert.equal(raw.spec, 507);
  assert.equal(raw.enabled, true);
  assert.equal(raw.funding, "Lift");
  const keys = FX.entries.find(([m]) => m === "state_getKeysPaged")[2];
  assert.equal(raw.positions.length, keys.length, "every Positions key is a short");

  const data = buildShorts(raw);
  assert.equal(data.total, keys.length);
  assert.equal(data.quotedAll, true);
  for (let i = 0; i < N; i++) {
    const { netuid, p } = raw.positions[i];
    const v = raw.views[i];
    const m = raw.markets[netuid];
    // value now: floor(q x spot) is PositionView.notional, to the rao
    assert.equal(valueRao(p.q, m.spotBits), v.notional, `SN${netuid} value`);
    // the end window starts max_short_duration_blocks after the open
    assert.equal(v.endsFrom, p.openedAt + raw.short.durationBlocks, `SN${netuid} ends_from`);
    assert.ok(v.endsBy >= v.endsFrom);
    // the close quote: refund = collateral + proceeds - cost - interest
    const q = raw.quotes[i];
    assert.equal(q.ok, true);
    assert.equal(q.refund, p.collateral + p.proceeds - q.cost - q.interest, `SN${netuid} refund`);
  }
  for (const s of data.shorts) {
    const i = raw.positions.findIndex((x) => x.netuid === s.netuid && x.owner === s.owner);
    assert.equal(s.valueTao, Number(raw.views[i].notional) / 1e9);
    assert.equal(s.pnlTao, Number(raw.quotes[i].refund - raw.positions[i].p.collateral) / 1e9);
  }
  // cap room: (share x pool TAO - 10,000 x counted) / (legs x (10,000 + share)), legs 2 for Lift, is market_v2's cap_room
  const legs = raw.funding === "Mint" ? 1n : 2n;
  const share = BigInt(raw.short.shareBps);
  for (const n of Object.keys(raw.markets).map(Number)) {
    const m = raw.markets[n];
    const b = raw.books[n];
    const counted = b.principal + b.lift + b.closed;
    const num = share * m.poolTao - 10000n * counted;
    assert.equal(num < 0n ? 0n : num / (legs * (10000n + share)), m.capRoom, `SN${n} cap room`);
  }
  // what the cap counts: principal, lift and shorts closed this block, over share x pool TAO; the Fullest cap tile and
  // the table view's Cap used both follow from it
  for (const s of data.subnets) {
    const b = raw.books[s.netuid];
    assert.equal(s.countedTao, Number(b.principal + b.lift + b.closed) / 1e9, `SN${s.netuid} counted`);
    assert.equal(s.capTao, (raw.short.shareBps * (Number(raw.markets[s.netuid].poolTao) / 1e9)) / 10000);
  }
  assert.ok(Object.values(raw.books).some((b) => b.lift > 0n && b.principal > 0n), "a subnet counts both legs");
  const top = data.subnets.map((s) => ({ n: s.netuid, used: s.countedTao / s.capTao })).sort((a, b) => b.used - a.used)[0];
  assert.deepEqual(fullestCap(data), { netuid: top.n, used: top.used });
  assert.equal(shortsTiles(data, new Map()).at(-1).sub, `${capUsed(top.used)} of cap used`);
  assert.equal(shortsSubnetRows(data, new Map())[0][5], capUsed(top.used));
  // the order: value now, largest first
  for (let i = 1; i < data.shorts.length; i++) assert.ok(data.shorts[i - 1].valueTao >= data.shorts[i].valueTao);
  assert.equal(data.subnets.length, 9);
  for (const s of data.subnets) assert.ok(s.capTao > 0 && s.countedTao > 0 && s.price > 0, `SN${s.netuid}`);
  // the cached entry is plain JSON (no bigint)
  assert.deepEqual(JSON.parse(JSON.stringify(data)), data);
});

test("2b reader: a refused close quote is kept as such; a failed call or a stored short without a view throws", async () => {
  // the first quote answered Err(Other) (DispatchError): that short has no P&L, the P&L tile is left out
  let first = true;
  const errNode = recorded({
    edit: (c, r) => {
      if (c.method === "state_call" && c.params[0] === "LendingRuntimeApi_quote_close_short" && first) {
        first = false;
        return "0x0100";
      }
      return r;
    },
  });
  const raw = await readShortsRaw(rpcOf(errNode), at507);
  assert.equal(raw.quotes.filter((q) => !q.ok).length, 1);
  const data = buildShorts(raw);
  assert.equal(data.quotedAll, false);
  const refused = data.shorts.find((s) => s.quoteErr);
  assert.equal(refused.pnlTao, null);
  const names = new Map();
  assert.ok(!shortsTiles(data, names).some((t) => t.label === "P&L if closed"), "no P&L tile without every quote");
  const row = shortsRows(data, names).find((r) => r.owner === shortOwner(refused.owner) && r.subnet.sn === `SN${refused.netuid}`);
  assert.deepEqual(row.pnl, { text: "No quote", muted: true });

  // any JSON-RPC error rejects the read (the cached entry keeps its last good answer)
  await assert.rejects(readShortsRaw(rpcOf(recorded({ fail: (c) => c.params[0] === "LendingRuntimeApi_market_v2" })), at507));
  // a stored short the runtime has no view for (Option None) is a broken read, not a row with gaps
  let once = true;
  const noView = recorded({
    edit: (c, r) => {
      if (c.method === "state_call" && c.params[0] === "LendingRuntimeApi_position" && once) {
        once = false;
        return "0x00";
      }
      return r;
    },
  });
  await assert.rejects(readShortsRaw(rpcOf(noView), at507), /no position view/);
});

// ---------- 2c. The node's batch limit, more shorts, pagination, none

/**
 * The recording with `extra` more shorts in its Positions map: owners from fixed bytes, spread over the recorded subnets
 * (so every market_v2 answer is recorded), each a recorded short with its alpha scaled (so values differ), its view and
 * quote a recorded short's on the same subnet. Keys go `count` a page, after the start key, as the node pages them.
 * `closed` puts an amount in ShortClosedCountedThisBlock for a subnet; `keys: []` empties the map.
 */
function grown(extra, { closed, empty } = {}) {
  const P = B507.buildStorage("Lending", "Positions");
  const viewCall = B507.buildRuntimeCall("LendingRuntimeApi", "position");
  const hex = (u8) => `0x${Buffer.from(u8).toString("hex")}`;
  const stored = new Map();
  for (const [m, , r] of FX.entries) if (m === "state_queryStorageAt") for (const set of r) for (const [k, v] of set.changes) stored.set(k, v);
  const recKeys = FX.entries.find(([m]) => m === "state_getKeysPaged")[2];
  const rec = recKeys.map((k) => ({ netuid: P.keys.dec(k)[0], v: P.value.dec(stored.get(k)) }));
  const keys = empty ? [] : [...recKeys];
  for (let i = 0; i < extra; i++) {
    const src = rec[i % rec.length];
    const bytes = new Uint8Array(32);
    bytes.set([0xee, i >> 8, i & 255]);
    const k = P.keys.enc(src.netuid, AccountId(42).dec(bytes));
    stored.set(k, hex(P.value.enc({ ...src.v, q: (src.v.q * BigInt(997 - (i % 991))) / 1000n })));
    keys.push(k);
  }
  for (const [n, rao] of Object.entries(closed ?? {})) {
    const c = B507.buildStorage("Lending", "ShortClosedCountedThisBlock");
    stored.set(c.keys.enc(Number(n)), hex(c.value.enc(rao)));
  }
  // a recorded view and quote per subnet, for the added owners
  const byNetuid = new Map();
  for (const [m, p, r] of FX.entries) {
    if (m !== "state_call" || !/_(position|quote_close_short)$/.test(p[0])) continue;
    const [, netuid] = viewCall.args.dec(p[1]);
    if (!byNetuid.has(`${p[0]} ${netuid}`)) byNetuid.set(`${p[0]} ${netuid}`, r);
  }
  return recorded({
    extra: (c) => {
      if (c.method === "state_getKeysPaged") {
        const [, count, start] = c.params;
        const from = start === null ? 0 : keys.indexOf(start) + 1;
        return keys.slice(from, from + count);
      }
      if (c.method === "state_queryStorageAt") return [{ block: c.params[1], changes: c.params[0].map((k) => [k, stored.get(k) ?? null]) }];
      if (c.method === "state_call" && /_(position|quote_close_short)$/.test(c.params[0])) {
        const [, netuid] = viewCall.args.dec(c.params[1]);
        return byNetuid.get(`${c.params[0]} ${netuid}`);
      }
      return undefined;
    },
  });
}

test("2c reader: no POST over the nodes' 50 calls; more shorts, the VIEW_MAX largest viewed, a second key page, none", async () => {
  // both public nodes refuse 51 calls or more: the reader never sends more than MAX_CALLS, the archive's limit too
  assert.ok(MAX_CALLS <= 50);
  assert.equal(MAX_CALLS, ARCHIVE_BATCH_MAX);
  // the refusal a bigger batch gets is not a list, so the read throws (what MAX_CALLS = 120 did at about 20 shorts)
  const refused = recorded();
  await assert.rejects(rpcOf(refused).batch(Array.from({ length: 51 }, () => ["chain_getFinalizedHead", []])), /did not answer the batch with a list/);

  // 30 shorts on 9 subnets: POST C is 1 + 9 + 60 = 70 calls, so 2 POSTs; all viewed and quoted; a short closed this
  // block on SN28 counts toward its cap
  const n30 = grown(20, { closed: { 28: 2_000_000_000n } });
  const raw30 = await readShortsRaw(rpcOf(n30), at507);
  assert.equal(raw30.positions.length, 30);
  assert.ok(n30.log.every((p) => p.length <= MAX_CALLS), `POST sizes ${n30.log.map((p) => p.length)}`);
  assert.deepEqual(n30.log.map((p) => p.length), [2, 3, 50, 20]);
  assert.equal(n30.log.flat().length, 6 + 9 + 2 * 30);
  assert.ok(raw30.views.every(Boolean) && raw30.quotes.every((q) => q && q.ok));
  assert.equal(raw30.books[28].closed, 2_000_000_000n);
  const d30 = buildShorts(raw30);
  assert.equal(d30.total, 30);
  assert.equal(d30.quotedAll, true);
  const sn28 = d30.subnets.find((s) => s.netuid === 28);
  const b28 = raw30.books[28];
  assert.equal(sn28.countedTao, Number(b28.principal + b28.lift + b28.closed) / 1e9);
  assert.ok(b28.lift > 0n && b28.principal > 0n);
  const full = fullestCap(d30);
  assert.equal(full.used, Math.max(...d30.subnets.map((s) => s.countedTao / s.capTao)));

  // 70 shorts, above VIEW_MAX: POST C asks no view (1 + 9 calls), POST D the VIEW_MAX largest by value in 2 POSTs
  const n70 = grown(60);
  const raw70 = await readShortsRaw(rpcOf(n70), at507);
  assert.equal(raw70.positions.length, 70);
  assert.ok(n70.log.every((p) => p.length <= MAX_CALLS), `POST sizes ${n70.log.map((p) => p.length)}`);
  assert.deepEqual(n70.log.map((p) => p.length), [2, 3, 10, 50, 50]);
  assert.ok(n70.log.slice(3).flat().every((m) => /_(position|quote_close_short)$/.test(m)));
  const viewed = raw70.views.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  assert.equal(viewed.length, VIEW_MAX);
  const val = (i) => valueRao(raw70.positions[i].p.q, raw70.markets[raw70.positions[i].netuid].spotBits);
  const least = viewed.reduce((m, i) => (val(i) < m ? val(i) : m), val(viewed[0]));
  raw70.views.forEach((v, i) => v || assert.ok(val(i) <= least, "an unviewed short is no larger than a viewed one"));
  const d70 = buildShorts(raw70);
  assert.equal(d70.quotedAll, false);
  assert.ok(!shortsTiles(d70, new Map()).some((t) => t.label === "P&L if closed"));
  const rows70 = shortsRows(d70, new Map());
  assert.equal(rows70.length, SHORTS_ROWS);
  assert.ok(d70.shorts.slice(0, SHORTS_ROWS).every((s) => s.rateBps !== null && s.pnlTao !== null), "every row shown was viewed and quoted");

  // 1,005 shorts: a full first page of 1,000 keys, then a second page from its last key
  const n1005 = grown(995);
  const raw1005 = await readShortsRaw(rpcOf(n1005), at507);
  assert.equal(raw1005.positions.length, 1005);
  assert.ok(n1005.log.every((p) => p.length <= MAX_CALLS));
  assert.deepEqual(n1005.log.map((p) => p.length), [2, 3, 1, 10, 50, 50]);
  assert.deepEqual(n1005.log[2], ["state_getKeysPaged"]);
  assert.equal(raw1005.views.filter(Boolean).length, VIEW_MAX);

  // no shorts: 2 POSTs, no market or view asked, three tiles
  const none = grown(0, { empty: true });
  const raw0 = await readShortsRaw(rpcOf(none), at507);
  assert.equal(none.log.length, 2);
  assert.deepEqual(raw0.positions, []);
  const d0 = buildShorts(raw0);
  assert.equal(d0.total, 0);
  assert.deepEqual(shortsTiles(d0, new Map()).map((t) => t.label), ["Open shorts", "Shorted value", "Collateral"]);
});

// ---------- 3. Values pinned from VERIFY (block 9,731,928)

// [netuid, owner, alpha, value, proceeds, collateral, lifted, openedAt, rateBps, endsFrom, endsBy, pnl]
const V928_SHORTS = [
  [28, "5CrWPqpG9WKHEj1un6Y85aBW3fDsD9qosaTZse3DFv7fXjYg", 1600, 31.048760554, 32.376818278, 105.476527567, 32.437264596, 9729849, 2611, 9780249, 9787199, 1.264210136],
  [95, "5GsoQqzdFFLu62rbhGzspF4psmShV6qyt6qHDPWB9oyWA96L", 1556.743791617, 19.951720817, 19.999951348, 62.149553359, 20.036643545, 9731388, 3870, 9781788, 9788399, 0.010021562],
  [77, "5FvWc8z9xqS9eKD9xDwAQ72CAWT9YKeDPd5YMdb8wcc74dL9", 2551, 10.428494769, 10.460540097, 34.032715325, 10.475983697, 9729764, 2808, 9780164, 9787199, 0.014220474],
  [77, "5GsoQqzdFFLu62rbhGzspF4psmShV6qyt6qHDPWB9oyWA96L", 2444.94869417, 9.994956749, 9.999986663, 31.059256182, 10.014341792, 9731367, 2808, 9781767, 9788399, -0.009932613],
  [35, "5HEc4ykvmvBSPJCf1G76XDYcoRrHoSdLYE19J6p9xuGdmcRd", 172.892885794, 4.927266897, 4.984511868, 17.510137511, 4.999996837, 9729955, 15239, 9780355, 9787199, 0.040078806],
  [66, "5FqZi2qGFt6Sw5TarqGhWxi5fkofxGWejVAez1AwC2facvqM", 1120.550438038, 2.872534997, 2.997084147, 10.5027, 3, 9731674, 2741, 9782074, 9788999, 0.121699672],
  [83, "5FBmoc2S8EYx4YfRd9or67qYLqGn9oHn4eXDeEU7R3Ctazxd", 210, 1.190295961, 1.191245783, 3.75, 1.192037328, 9730414, 3691, 9780814, 9787799, -0.00009577],
  [132, "5FBmoc2S8EYx4YfRd9or67qYLqGn9oHn4eXDeEU7R3Ctazxd", 179, 1.180836024, 1.187355563, 3.75, 1.192809932, 9730661, 17531, 9781061, 9787799, 0.000143371],
  [16, "5HBT4UHjgUuu5sHaXuW8kAFyhKUP43szcNQ7bSHBwiC1xeoZ", 481.006320339, 0.349149655, 0.298836203, 1.045926712, 0.29999964, 9731875, 14794, 9782275, 9788999, -0.05178109],
  [107, "5EcfbEyR24f65ineb6rAwED8mijTvUnEZeegKA4U4wE9UDtj", 13.036488548, 0.254801627, 0.254868587, 0.772784034, 0.255000374, 9730317, 5242, 9780717, 9787799, -0.000147212],
  [28, "5DceuTr7XPqw67PNHW9ewzzo2cZ7Cm8HgfjwUqEpd8Mh8QNg", 13.1, 0.254211727, 0.25200223, 0.7566, 0.252131896, 9731642, 2611, 9782042, 9788999, -0.002347765],
];
// [netuid, name, price, pool, counted, cap, room, baseRateBps, shorts, alpha, value]
const V928_SUBNETS = [
  [16, "bitads", 0.0007258733215715253, 95.452275826, 0.598835843, 0.954522758, 0.176082631, 14794, 1, 481.006320339, 0.349149655],
  [28, "SayGM", 0.019405475346462288, 23283.523926307, 65.370621596, 232.835239263, 82.903276072, 2611, 2, 1613.1, 31.302972281],
  [35, "TTedu", 0.028498956880900025, 1906.507845081, 10.000000496, 19.06507845, 4.487662353, 15239, 1, 172.892885794, 4.927266897],
  [66, "conjectures", 0.002563503524662105, 6256.975195941, 5.997084147, 62.569751959, 28.006271194, 2741, 1, 1120.550438038, 2.872534997],
  [77, "Liquidity", 0.004088002653473045, 10737.730637713, 40.967318522, 107.377306377, 32.876231611, 2808, 2, 4995.94869417, 20.423451518],
  [83, "CliqueAI", 0.005668076006579504, 7412.027533687, 2.384070385, 74.120275336, 35.512972748, 3691, 1, 210, 1.190295961],
  [95, "Actual", 0.012816316290934974, 15024.000570752, 40.073258566, 150.240005707, 54.537993634, 3870, 1, 1556.743791617, 19.951720817],
  [107, "Minos", 0.019545265295071612, 17980.336828824, 0.509995885, 179.803368288, 88.759095249, 5242, 1, 13.036488548, 0.254801627],
  [132, "kitani", 0.006596849301545987, 293.650048399, 2.386975255, 2.936500483, 0.272042192, 17531, 1, 179, 1.180836024],
];
const V928_NAMES = new Map(V928_SUBNETS.map(([n, name]) => [n, name]));
const V928_PARAMS = { coverBps: 40000, shareBps: 100, durationBlocks: 50400, minNotionalTao: 0.25, aprBps: 1800, rateCapBps: 20000, chargeBlocks: 1800 };

/** The footnote with its no-break spaces read as spaces (a τ is kept with its number by U+00A0; test 14 checks that). */
function limSp(data, names) {
  const sp = (t) => t.replace(/\u00a0/g, " ");
  const l = shortsLimits(data, names);
  return { ...l, items: l.items.map((h) => ({ ...h, lead: sp(h.lead), text: sp(h.text) })) };
}

function v928(over = {}) {
  return {
    block: 9731928,
    ts: Date.UTC(2026, 11, 16, 2, 17, 48),
    spec: 507,
    enabled: true,
    funding: "Lift",
    params: { ...V928_PARAMS },
    total: V928_SHORTS.length,
    quotedAll: true,
    shorts: V928_SHORTS.map(([netuid, owner, alpha, valueTao, proceedsTao, collateralTao, liftedTao, openedAt, rateBps, endsFrom, endsBy, pnlTao]) => ({
      netuid, owner, kind: "Lift", overdue: false, alpha, valueTao, proceedsTao, collateralTao, liftedTao, openedAt, rateBps, endsFrom, endsBy, pnlTao, quoteErr: false,
    })),
    subnets: V928_SUBNETS.map(([netuid, , price, poolTao, countedTao, capTao, roomTao, baseRateBps, shorts, alpha, valueTao]) => ({
      netuid, price, poolTao, countedTao, capTao, roomTao, baseRateBps, shorts, alpha, valueTao,
    })),
    ...over,
  };
}

/** `n` synthetic shorts on SN28, VERIFY's first one scaled down; beyond VIEW_MAX none has a view or a quote. */
function many(n) {
  const base = v928();
  const s0 = base.shorts[0];
  const shorts = Array.from({ length: n }, (_, i) => {
    const viewed = i < VIEW_MAX;
    const k = 1 - i / (n + 1);
    return {
      ...s0,
      owner: `5Syn${String(i).padStart(4, "0")}${"x".repeat(36)}${String(i).padStart(4, "0")}`,
      alpha: s0.alpha * k,
      valueTao: s0.valueTao * k,
      proceedsTao: s0.proceedsTao * k,
      collateralTao: s0.collateralTao * k,
      rateBps: viewed ? s0.rateBps : null,
      endsFrom: viewed ? s0.endsFrom : null,
      endsBy: viewed ? s0.endsBy : null,
      pnlTao: viewed ? s0.pnlTao * k : null,
    };
  });
  return { ...base, total: n, quotedAll: false, shorts };
}

test("3 values pinned from VERIFY: row 1 and the tiles at block 9,731,928", () => {
  const data = v928();
  const rows = shortsRows(data, V928_NAMES);
  assert.equal(rows.length, 11);
  const r = rows[0];
  assert.deepEqual(r.subnet, { name: "SayGM", sn: "SN28" });
  assert.equal(r.owner, "5CrWP…fXjYg");
  assert.equal(r.value, "31.0");
  assert.deepEqual(r.pnl, { text: "+1.26", tone: "up" });
  assert.equal(r.collateral, "105");
  assert.equal(r.rate, "26.1%");
  assert.equal(r.entry, "0.02024");
  assert.equal(r.price, "0.01941");
  assert.equal(r.opened, "Dec 15 19:22");
  assert.deepEqual(r.ends, { text: "Dec 22, 2026" });
  // a loss in the down tone, its sign kept: Liquidity SN77's second short
  assert.deepEqual(rows[3].pnl, { text: "-0.01", tone: "down" });
  // bitads SN16: 147.94% a year (its staker yield)
  assert.equal(rows.find((x) => x.subnet.sn === "SN16").rate, "147.9%");

  const tiles = shortsTiles(data, V928_NAMES);
  assert.deepEqual(
    tiles.map((t) => [t.label, t.value, t.unit, t.sub, t.tone]),
    [
      ["Open shorts", "11", undefined, "9\u00a0subnets, 9\u00a0holders", undefined],
      ["Shorted value", "82.45", "τ", "Sold for 84.00\u00a0τ", undefined],
      ["Collateral", "270.81", "τ", undefined, undefined],
      ["P&L if closed", "+1.39", "τ", undefined, "up"],
      ["Fullest cap", "kitani SN132", undefined, "81.3% of cap used", undefined],
    ],
  );
  assert.deepEqual(tiles[4].subnet, { name: "kitani", sn: "SN132" });
  assert.deepEqual(fullestCap(data).netuid, 132);

  // the table view: fullest cap first, text cells only
  const sub = shortsSubnetRows(data, V928_NAMES);
  assert.equal(sub.length, 9);
  assert.deepEqual(sub[0], ["kitani SN132", "1", "179", "1.18", "294", "81.3%", "0.27", "175.3%"]);
  assert.ok(sub.every((row) => row.every((c) => typeof c === "string" && c.length > 0)));
  // the tile and the table view show the same cap share; never 100% while the count is under the cap
  assert.equal(capUsed(0.995), "99.5%");
  assert.equal(capUsed(0.99962), "99.9%");
  assert.equal(capUsed(1), "100.0%");
  assert.equal(capUsed(1.0213), "102.1%");
  const nearly = v928({ subnets: v928().subnets.map((s) => (s.netuid === 132 ? { ...s, countedTao: s.capTao * 0.99962 } : s)) });
  assert.equal(shortsTiles(nearly, V928_NAMES).at(-1).sub, "99.9% of cap used");
  assert.equal(shortsSubnetRows(nearly, V928_NAMES)[0][5], "99.9%");
  // a τ amount in a tile: no decimals from 1,000 τ, so it keeps to one line in a phone's tile
  assert.equal(taoTile(91.44), "91.44");
  assert.equal(taoTile(999.99), "999.99");
  assert.equal(taoTile(1234.56), "1,235");
  const bigger = v928({ shorts: v928().shorts.map((s, i) => (i === 0 ? { ...s, collateralTao: 2105.476527567, proceedsTao: 1032.376818278 } : s)) });
  assert.deepEqual(shortsTiles(bigger, V928_NAMES).slice(1, 3).map((t) => [t.value, t.sub]), [["82.45", "Sold for 1,084\u00a0τ"], ["2,271", undefined]]);

  // the VIEW_MAX rule: 60 shorts, the P&L tile left out, 25 rows, and How to read this says so
  const big = many(60);
  assert.ok(!shortsTiles(big, V928_NAMES).some((t) => t.label === "P&L if closed"));
  assert.equal(shortsTiles(big, V928_NAMES)[0].value, "60");
  assert.equal(shortsRows(big, V928_NAMES).length, SHORTS_ROWS);
  const rowsItem = shortsHow(big).find((h) => h.term === "Rows");
  assert.equal(rowsItem.text, "The 25 largest of 60 shorts by value; the tiles count all 60.");
  assert.equal(shortsHow(data).find((h) => h.term === "Rows"), undefined);
});

// ---------- 4. Zero shorts

test("4 zero shorts: three tiles, no table, the muted line", () => {
  const zero = v928({ total: 0, shorts: [], subnets: [], quotedAll: true });
  const tiles = shortsTiles(zero, V928_NAMES);
  assert.deepEqual(
    tiles.map((t) => [t.label, t.value, t.unit, t.sub]),
    [
      ["Open shorts", "0", undefined, undefined],
      ["Shorted value", "0", "τ", undefined],
      ["Collateral", "0", "τ", undefined],
    ],
  );
  assert.deepEqual(shortsRows(zero, V928_NAMES), []);
  assert.deepEqual(shortsSubnetRows(zero, V928_NAMES), []);
  assert.equal(shortsTiles(v928({ total: 0, shorts: [], subnets: [], enabled: false }), V928_NAMES)[0].sub, "Opening off");
  assert.equal(shortsTiles(v928({ enabled: false }), V928_NAMES)[0].sub, "Opening off");
  const panel = read(FILES.panel);
  // a div, not a <p>: panels hold no paragraphs (hub-shell.test.mjs)
  assert.match(panel, /<div className="sh-none">No open shorts<\/div>/);
  // the table view only with a subnet row, so none with zero shorts
  assert.match(panel, /const subnetRows = data && any \? shortsSubnetRows\(data, names\) : \[\];/);
  assert.match(panel, /data && subnetRows\.length \? \(\s*<TableView/);
});

// ---------- 5 and 6. No n/a, at most five tiles, short words

test("5 and 6 no n/a or empty cell in any state; five tiles at most, labels and subs short", async () => {
  const raw = await readShortsRaw(rpcOf(recorded()), at507);
  const states = {
    fixture: buildShorts(raw),
    verify: v928(),
    zero: v928({ total: 0, shorts: [], subnets: [] }),
    sixty: many(60),
    refused: v928({ quotedAll: false, shorts: v928().shorts.map((s, i) => (i === 2 ? { ...s, pnlTao: null, quoteErr: true } : s)) }),
    overdue: v928({ shorts: v928().shorts.map((s, i) => (i === 0 ? { ...s, overdue: true } : s)) }),
    noName: v928(),
  };
  const words = (s) => s.trim().split(/\s+/).length;
  for (const [name, data] of Object.entries(states)) {
    const names = name === "noName" ? new Map() : V928_NAMES;
    const tiles = shortsTiles(data, names);
    assert.ok(tiles.length >= 3 && tiles.length <= 5, `${name}: ${tiles.length} tiles`);
    for (const t of tiles) {
      assert.ok(typeof t.value === "string" && t.value.length > 0 && !/n\/a/i.test(t.value), `${name}: ${t.label} ${t.value}`);
      assert.ok(words(t.label) <= 4, t.label);
      if (t.short) assert.ok(words(t.short) <= 2, t.short);
      if (t.sub) assert.ok(words(t.sub) <= 6, t.sub);
    }
    for (const r of shortsRows(data, names)) {
      const cells = [r.subnet.sn, r.owner, r.value, r.pnl.text, r.collateral, r.rate, r.entry, r.price, r.opened, r.ends.text];
      for (const c of cells) assert.ok(typeof c === "string" && c.length > 0 && !/n\/a/i.test(c), `${name}: a row cell reads ${JSON.stringify(c)}`);
    }
    for (const row of shortsSubnetRows(data, names)) for (const c of row) assert.ok(c.length > 0 && !/n\/a/i.test(c), `${name}: ${c}`);
    for (const h of shortsHow(data)) assert.ok(!/n\/a/i.test(h.text), h.term);
  }
  assert.deepEqual(shortsRows(states.refused, V928_NAMES)[2].pnl, { text: "No quote", muted: true });
  assert.deepEqual(shortsRows(states.overdue, V928_NAMES)[0].ends, { text: "Overdue", overdue: true });
  // inside the end window: Ending
  assert.equal(shortsRows(v928({ block: 9780300 }), V928_NAMES)[0].ends.text, "Ending");
  assert.equal(signedTao(0), "0.00");
  assert.equal(signedTao(0.001), "+<0.01");
  assert.equal(signedTao(-1.391), "-1.39");
});

// ---------- 7 and 8. Owners and names

test("7 owners: first 5, an ellipsis, last 5; never a link", () => {
  assert.equal(shortOwner("5CrWPqpG9WKHEj1un6Y85aBW3fDsD9qosaTZse3DFv7fXjYg"), "5CrWP…fXjYg");
  assert.equal(shortOwner("5HBT4UHjgUuu5sHaXuW8kAFyhKUP43szcNQ7bSHBwiC1xeoZ"), "5HBT4…1xeoZ");
  for (const f of [FILES.panel, FILES.table]) assert.ok(!/href|<a\b|Link\b/.test(read(f)), `${f} links nothing`);
  // the rows are plain strings
  for (const r of shortsRows(v928(), V928_NAMES)) assert.match(r.owner, /^[1-9A-HJ-NP-Za-km-z]{5}…[1-9A-HJ-NP-Za-km-z]{5}$/);
});

test("8 subnets read name then number, the number alone without a name", () => {
  assert.deepEqual(nameSn(28, V928_NAMES), { name: "SayGM", sn: "SN28" });
  assert.equal(nameSnText(nameSn(132, V928_NAMES)), "kitani SN132");
  // the snapshot names a subnet without an identity SN<n>: never "SN16 SN16"
  assert.equal(nameSnText(nameSn(16, new Map([[16, "SN16"]]))), "SN16");
  assert.equal(nameSnText(nameSn(16, new Map([[16, "  "]]))), "SN16");
  assert.equal(nameSnText(nameSn(16, new Map())), "SN16");
  const t = shortsTiles(v928(), new Map()).at(-1);
  assert.equal(t.value, "SN132");
  assert.deepEqual(t.subnet, { name: null, sn: "SN132" });
  // the table and the tile put the name first, the number after it, muted
  assert.match(read(FILES.table), /\{s\.name\} <span className="sh-sn">\{s\.sn\}<\/span>/);
  assert.match(read(FILES.panel), /\{t\.subnet\.name\} <span className="tile-u">\{t\.subnet\.sn\}<\/span>/);
});

// ---------- 9. Every limit from the read's own parameters: the Subnet limits footnote; How to read this the meanings

test("9 Subnet limits states the read's parameters, never the launch's figures; How to read this keeps the meanings", async () => {
  const synth = v928({ params: { coverBps: 30000, shareBps: 200, durationBlocks: 36000, minNotionalTao: 1, aprBps: 2000, rateCapBps: 15000, chargeBlocks: 900 } });
  const lim = limSp(synth, V928_NAMES);
  const text = [lim.label, ...lim.facts, ...lim.items.map(limitText)].join("\n");
  for (const want of [
    "300% at open", "at least 300% of", "2% of pool TAO", "36,000 blocks (about 5 days)", "5 to 6 days", "1 τ minimum", "1 τ. The alpha shorted", "20% to 150% a year",
    "overdue, it pays 150%", "900-block window, about 3 hours at 12 s blocks",
  ]) {
    assert.ok(text.includes(want), want);
  }
  for (const not of ["400%", "50,400", "0.25", "18%", "200%", "1,800", "7 days", "7 to 8", "6 hours"]) assert.ok(!text.includes(not), not);
  // the live parameters read on Dec 16, 2026 come out as the chain has them
  const live = limSp(v928(), V928_NAMES);
  assert.equal(live.label, "Subnet limits");
  assert.deepEqual(live.facts, ["1% of pool TAO", "0.25 τ minimum", "7 to 8 days"]);
  assert.deepEqual(live.items.map((h) => h.term), ["Cap", "Fullest cap", "Minimum", "Per holder", "Collateral", "Length", "Interest", "Shorting"]);
  const L = Object.fromEntries(live.items.map((h) => [h.term, limitText(h)]));
  // every item leads with its number (or its fact), in a few words
  for (const h of live.items) assert.ok(h.lead.length <= 40 && /\.$/.test(h.lead) && /\.$/.test(h.text), `${h.term}: "${h.lead}"`);
  // the cap: checked at each open (a pool that shrinks later can leave a subnet over it), refused whole
  assert.equal(
    L.Cap,
    "1% of pool TAO per subnet. For all of a subnet's shorts together, checked at each open: an open that would pass it is refused, never partly filled. A short counts its principal plus the TAO lifted with it, about twice its size.",
  );
  assert.equal(L.Minimum, "0.25 τ. The alpha shorted must be worth at least that at open, at the pool's price at the start of the block.");
  assert.equal(L["Per holder"], "One short on each subnet. A second open there is refused until the first one ends, and a short is closed whole, never in part.");
  // Collateral states the chain's cover rule: collateral plus proceeds against the larger of proceeds and the alpha's
  // worth at the cover price (math.rs short_cover), never collateral alone against the value
  assert.equal(
    L.Collateral,
    "400% at open, and only at open. Collateral plus the TAO from the sale must be at least 400% of the larger of that TAO and the alpha's worth at the higher of the pool's price and its slow average price. No liquidation price. Interest comes out of the collateral; if that runs out at a charge with interest still owed, the short is closed as a default.",
  );
  assert.ok(!/at least 400% of the short's value/.test(L.Collateral));
  // the length: the end window starts at opened_at + duration and runs up to a day (schedule.rs), so 7 to 8 days;
  // never "ends 50,400 blocks after it opens"
  assert.equal(
    L.Length,
    "7 to 8 days. The chain closes a short at a random block in its end window, which starts 50,400 blocks (about 7 days) after it opens and lasts up to a day; the holder can close it sooner. If that close fails, the short is Overdue and the close is retried at each charge.",
  );
  assert.ok(!/ends 50,400 blocks/.test(L.Length) && !/about 7 days/.test(live.facts.join()));
  // the rate: the floor, the stretched branch (math.rs rate_bps: base x q x slow / (C + P) when that is larger), the cap
  assert.equal(
    L.Interest,
    "18% to 200% a year. Each subnet's base rate follows its root proportion, within that range. A short pays more, in proportion, when the alpha it shorted, at its slow average price, is worth more than its collateral plus the TAO from the sale; overdue, it pays 200%. Charged once in each 1,800-block window, about 6 hours at 12 s blocks.",
  );
  assert.equal(L.Shorting, "On. A short can open on any trading subnet except root, and not on one being dissolved.");
  assert.equal(limitText(limSp(v928({ enabled: false }), V928_NAMES).items.at(-1)), "Off. No new short can open; open shorts can still be closed, and end as above.");
  // a minted funding counts the principal alone; a lifted short still counts its lift
  assert.match(limSp(v928({ funding: "Mint" }), V928_NAMES).items[0].text, /A minted short counts its principal; a lifted one counts that plus the TAO lifted with it\.$/);
  // one day and the hours round sensibly
  const short = limSp(v928({ params: { ...V928_PARAMS, durationBlocks: 7200, chargeBlocks: 150 } }), V928_NAMES);
  assert.deepEqual(short.facts.slice(2), ["1 to 2 days"]);
  assert.match(short.items.find((h) => h.term === "Length").text, /, which starts 7,200 blocks \(about 1 day\) after it opens and lasts up to a day;/);
  assert.match(short.items.find((h) => h.term === "Interest").text, /150-block window, about 0\.5 hours at 12 s blocks\.$/);
  // the end window: one day (schedule.rs END_WINDOW_BLOCKS), as every short's own ends_from and ends_by in the
  // recording have it: ends_by is the last block of the day of its 600-block set, after ends_from by under a day
  assert.equal(END_WINDOW_BLOCKS * BLOCK_MS, 86_400_000);

  // How to read this: what each figure means, a pointer to the footnote, none of the rules it now holds
  const how = shortsHow(v928());
  assert.deepEqual(how.map((h) => h.term), ["Short", "Value", "P&L", "Collateral", "Rate", "Cap used and Room", "Ends", "Limits", "Entry and Price", "Owner", "Times"]);
  const H = Object.fromEntries(how.map((h) => [h.term, h.text]));
  assert.equal(H.Collateral, "TAO the holder posted, less the interest charged from it so far.");
  assert.equal(H["Cap used and Room"], "Cap used is what a subnet's shorts count, over its cap. Room is how much new short, in TAO, still fits.");
  assert.equal(H.Limits, "See Subnet limits, just above this list.");
  const howText = how.map((h) => h.text).join("\n");
  for (const moved of [
    "400%", "1%", "18%", "200%", "50,400", "1,800", "0.25", "about 7 days", "random block", "liquidation", "default", "slow average price",
    "root proportion", "refused", "principal", "lifted with it", "Opening is", "Minimum size", "cover", "at least", "at most",
  ]) {
    assert.ok(!howText.includes(moved), `How to read this still says "${moved}"`);
  }
  // the params never reach How: a changed parameter changes none of its text but the block line
  const howSynth = shortsHow(synth).map((h) => h.text).join("\n");
  assert.equal(howSynth, howText);
  for (const live of ["12 s a block", "block 9,731,928", "Funding now: Lift"]) assert.ok(howText.includes(live), live);
  assert.ok(shortsHow(v928({ funding: "Mint" }))[0].text.includes("Mint, the alpha minted"));

  // and the recording agrees with the cover rule: every short has C + P of at least the cover times P, while its
  // collateral alone is under the cover times its value (what the old wording claimed)
  const rawRec = await readShortsRaw(rpcOf(recorded()), at507);
  for (const [i, x] of rawRec.positions.entries()) {
    assert.ok(x.p.collateral + x.p.proceeds >= (BigInt(rawRec.short.coverBps) * x.p.proceeds) / 10000n, `SN${x.netuid} C + P`);
    assert.ok(x.p.collateral < (BigInt(rawRec.short.coverBps) * rawRec.views[i].notional) / 10000n, `SN${x.netuid} C alone`);
  }
  for (const [i, x] of rawRec.positions.entries()) {
    const v = rawRec.views[i];
    assert.equal(v.endsFrom, x.p.openedAt + rawRec.short.durationBlocks, `SN${x.netuid} ends_from`);
    assert.equal(v.endsBy, Math.floor(x.p.openedAt / 600) * 600 + rawRec.short.durationBlocks + END_WINDOW_BLOCKS - 1, `SN${x.netuid} ends_by`);
    assert.ok(v.endsBy - v.endsFrom < END_WINDOW_BLOCKS, `SN${x.netuid} window`);
  }
  // and one short per coldkey and subnet: the recording's keys never repeat a (netuid, coldkey) pair
  const pairs = rawRec.positions.map((x) => `${x.netuid} ${x.owner}`);
  assert.equal(new Set(pairs).size, pairs.length);
  for (const f of Object.values(FILES)) {
    const src = read(f);
    for (const lit of ["40000", "40_000", "50400", "50_400", "250000000", "250_000_000", "1800", "1_800", "20000", "20_000"]) {
      assert.ok(!new RegExp(`(?<![\\d_])${lit}(?![\\d_])`).test(src), `${f} writes ${lit}: limits come from the read`);
    }
  }
  assert.equal(BLOCK_MS, 12_000);
  assert.equal(estUtc(9731929, 9731928, 1000), 13_000);
});

// ---------- 10. Words: no dashes, no banned phrases, no gold, no cadence

const CADENCE = [
  /\b(?:10|ten)[\s-]*min(?:ute)?s?\b/i,
  /\bevery\s+(?:\d+\s+|few\s+|couple\s+(?:of\s+)?|other\s+|several\s+)?min(?:ute)?s?\b/i,
  /\b(?:each|once a|per|about a|roughly a|around a)\s+minute\b/i,
  /\b\d+[\s-]*min(?:ute)?s?\s+(?:[a-z]+\s+)?(?:snapshot|read|refresh|update|re-save)s?\b/i,
  /\bminute(?:'|&#x27;)s\s+(?:refresh|read|marks|mid|snapshot)\b/i,
  /\b600\s*s(?:ec(?:ond)?s?)?\b/i,
];

test("10 the panel's words: no en or em dash, no banned phrase, no gold, no cadence", () => {
  const texts = [
    ...Object.values(FILES).map((f) => [f, read(f)]),
    ...shortsHow(v928()).map((h) => [`How ${h.term}`, `${h.term} ${h.text}`]),
    ...shortsHow(many(60)).map((h) => [`How ${h.term}`, `${h.term} ${h.text}`]),
    ...[
      v928(),
      v928({ total: 0, shorts: [], subnets: [] }),
      v928({ enabled: false, funding: "Mint" }),
      many(60),
      v928({ subnets: v928().subnets.map((x) => (x.netuid === 132 ? { ...x, roomTao: 0.0685 } : x)) }),
      v928({ subnets: v928().subnets.map((x) => (x.netuid === 132 ? { ...x, roomTao: 0 } : x)) }),
    ].flatMap((d, k) => {
      const l = shortsLimits(d, V928_NAMES);
      return [[`limits ${k} closed`, `${l.label}: ${l.facts.join(", ")}`], ...l.items.map((h) => [`limits ${k} ${h.term}`, `${h.term} ${limitText(h)}`])];
    }),
    ...SHORTS_DEFINITIONS.map((d) => [`definition ${d.term}`, `${d.term} ${d.text}`]),
    ...shortsTiles(v928(), V928_NAMES).map((t) => [`tile ${t.label}`, `${t.label} ${t.short ?? ""} ${t.value} ${t.sub ?? ""}`]),
  ];
  for (const [what, t] of texts) {
    assert.ok(!/[–—]/.test(t), `${what}: an en or em dash`);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(t), `${what}: a banned phrase`);
    assert.ok(!/--swarm-gold|#F5C542|#D99A1E/i.test(t), `${what}: gold`);
    const c = CADENCE.find((re) => re.test(t));
    assert.equal(c, undefined, `${what}: cadence text ${c}`);
  }
  // the CSS for the panel: no gold either (hub-guards scans the whole file too)
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const mine = css.slice(css.indexOf("/* ---------- Subnet shorts (Dec 16, 2026)"));
  assert.ok(mine.length > 200 && !/--swarm-gold|#F5C542|#D99A1E|var\(--[a-z-]*gold/i.test(mine));
  // review fixes: the table view's names on one line; the Owner column under the name below an 800 px body (1,024 px
  // windows then fit every column); a long name wraps by words within 150 px; the pinned edge rule while it scrolls
  assert.ok(mine.includes(".bt-shorts .tv tbody th { white-space: nowrap; overflow-wrap: normal; }"));
  assert.match(mine, /@container \(max-width: 799px\) \{\n  \.sh-x \.sh-o \{ display: none; \}/);
  assert.ok(mine.includes(".sh-x tbody .sh-nm { display: block; max-width: 150px; white-space: normal; overflow-wrap: normal; }"));
  assert.ok(mine.includes("animation-timeline: scroll(self inline), scroll(self inline);"));
  assert.ok(!/max-width: 640px\) \{\n  \.sh-x \.sh-o/.test(mine));
  // the footer's two lines: no numbers, each short enough for its line
  for (const d of SHORTS_DEFINITIONS) {
    assert.ok(!/\d/.test(d.text), d.term);
    assert.ok(d.text.length <= 244, `${d.term}: ${d.text.length}`);
  }
  const terms = bittensorDefinitions().map((d) => d.term);
  assert.equal(terms.indexOf("Subnet shorts"), terms.indexOf("Root TAO") + 1, "after Stake flow's lines");
  // Jesus's order (Dec 16, 2026): Supply and halving under Subnet shorts, then Staking under Supply and halving
  assert.equal(terms.indexOf("TAO issued"), terms.indexOf("Shorted value") + 1, "before Supply's lines");
  assert.equal(terms.indexOf("Root yield"), terms.indexOf("Minted value") + 1, "Staking's lines after Supply's");
});

// ---------- 11. Placement

test("11 after Stake flow, before Supply and halving and Staking (Jesus's order, Dec 16, 2026); no jump chip of its own", () => {
  const sec = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  const flow = sec.indexOf("<StakeFlowPanel ");
  const shorts = sec.indexOf("<ShortsPanel ");
  const supply = sec.indexOf("<SupplyPanel ");
  const staking = sec.indexOf("<StakingPanel ");
  assert.ok(flow > 0 && shorts > flow && supply > shorts && staking > supply, "Stake flow, Subnet shorts, Supply and halving, Staking");
  // the screener's rows and history time too (Dec 17, 2026): the shorts heatmap's 1D colour and logos, the Subnet
  // heatmap's own cached computation
  assert.match(sec, /<ShortsPanel d=\{d\} rows=\{rows\} histAsOf=\{histAsOf\} renderedAt=\{renderedAt\} \/>/);
  assert.match(sec, /const BT_CHIPS = \["tao", "subnet-heatmap", "supply", "dca"\];/);
  assert.ok(!read("app/(swarm)/swarm/hub/_components/BtJump.tsx").includes('"shorts"'), "no Subnet shorts chip");
  const panel = read(FILES.panel);
  assert.match(panel, /id="shorts"/);
  assert.match(panel, /title="Subnet shorts"/);
  assert.match(panel, /source="bittensor"/);
  assert.match(panel, /className="bt-shorts"/);
  // the shorts heatmap's lines after the panel's own (Dec 17, 2026), only while it is drawn
  assert.match(panel, /<HowTo items=\{\[\.\.\.shortsHow\(data\), \.\.\.\(mapOn \? shortsMapHow\(mapItems, longs\) : \[\]\)\]\} \/>/);
  // a slow or failed read shows this instance's last good one, as Stake flow
  // (with the screener's items alongside since Dec 17, 2026: the same cached computation as the Subnet heatmap's)
  assert.match(panel, /const \[read, scr\] = await Promise\.all\(\[\n    capped\(getShorts\(\), WAIT_MS\)\.then\(\(r\) => r \?\? lastGood<BtShorts>\("bt-shorts"\)\),\n    rows \? screenerData\(rows, histAsOf\) : Promise\.resolve\(null\),\n  \]\);/);
  assert.match(panel, /const ok = read && read\.ok \? read : null;/);
  assert.match(read(FILES.table), /<div className="scr-wrap sh-wrap" role="region" aria-label="Subnet shorts, scrolls sideways" tabIndex=\{0\}>/);
  assert.ok(!/"use client"/.test(read(FILES.panel)) && !/"use client"/.test(read(FILES.table)), "server components");
});

// ---------- 12. Static ISR

test("12 the page stays static ISR at 1800 s; the new files use no request-time API", () => {
  const page = read("app/(swarm)/swarm/hub/HubPage.tsx");
  assert.match(read("app/(swarm)/swarm/m/[pass]/hub/page.tsx"), /^export const revalidate = 1800;$/m);
  assert.match(page, /preloadShorts\(\);/);
  const banned = /no-store|\bheaders\(|\bcookies\(|\bconnection\(|\bdraftMode\(|searchParams/;
  for (const f of [...Object.values(FILES), "app/(swarm)/swarm/hub/HubPage.tsx", "lib/hub/sources-subnets.ts"]) {
    assert.ok(!banned.test(read(f)), `${f}: a request-time API`);
  }
  const src = read("lib/hub/sources-subnets.ts");
  assert.match(src, /\["hub-bt-shorts-v2"\],\s*\{ revalidate: 1800, tags: \["hub-bt-shorts"\] \}/);
});

// ---------- 13. Isolation

test("13 isolation: a spec without the Lending pallet rejects; its own memo; no shared cache entry", async () => {
  const REC = gz("bt-rpc.json.gz");
  const meta = REC.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
  const B497 = builderFromMetadata(meta);
  const rpc = {
    batch: async (calls) =>
      calls.map(([m]) => (m === "chain_getFinalizedHead" ? `0x${"ab".repeat(32)}` : m === "state_getRuntimeVersion" ? { specVersion: 497 } : null)),
    batchSettled: async () => [],
  };
  await assert.rejects(readShortsRaw(rpc, async () => B497), /spec 497 has no Lending\.IsShortingEnabled/);
  // a later runtime that drops or renames one call says which
  const rpc508 = { ...rpc, batch: async (calls) => (await rpc.batch(calls)).map((x, i) => (calls[i][0] === "state_getRuntimeVersion" ? { specVersion: 508 } : x)) };
  const renamed = { ...B507, buildRuntimeCall: (api, m) => (m === "market_v2" ? B507.buildRuntimeCall(api, "market_v3") : B507.buildRuntimeCall(api, m)) };
  await assert.rejects(readShortsRaw(rpc508, async () => renamed), /spec 508 has no LendingRuntimeApi\.market_v2/);
  const src = read("lib/hub/sources-subnets.ts");
  const block = src.slice(src.indexOf("const shortsCached"), src.indexOf("export function preloadShorts"));
  assert.ok(block.length > 100);
  assert.match(block, /"bittensor", "Bittensor chain", \(\) => shortsCached\(\), "bt-shorts"/);
  assert.ok(!/bittensorCached/.test(block), "its own cache entry, not the snapshot's");
  for (const f of Object.values(FILES)) assert.ok(!/bittensorCached/.test(read(f)), f);
  // the hosts: the hub's own chain RPC constants, no new host
  assert.match(block, /createRpc\(\{ urls: \[BT_RPC, BT_RPC_FALLBACK\]/);
  assert.ok(!/https?:\/\//.test(read(FILES.reader)) && !/https?:\/\//.test(read(FILES.layout)), "no URL in the shorts modules");
});

// ---------- 14. The Subnet limits footnote (Dec 16, 2026, Jesus: "can u have a little footnote on the shorting panel I
// can click and it explains the subnet limits etc.")

test("14 Subnet limits: a closed details under the table; its worked example is the Fullest cap tile's subnet in the table view's figures", () => {
  const data = v928();
  const lim = limSp(data, V928_NAMES);
  // the worked example: the subnet the Fullest cap tile names, its Cap used and Room as the table view shows them
  const full = fullestCap(data);
  const tile = shortsTiles(data, V928_NAMES).find((t) => t.label === "Fullest cap");
  const row = shortsSubnetRows(data, V928_NAMES).find((r) => r[0] === tile.value);
  assert.equal(full.netuid, 132);
  assert.ok(row, "the table view has the tile's subnet");
  const item = lim.items.find((h) => h.term === "Fullest cap");
  assert.equal(item.lead, "kitani SN132, 81.3% of cap used.");
  assert.equal(item.text, "Pool 294 τ, cap 2.94 τ, its shorts count 2.39 τ. As a new short counts about twice its size, that leaves room for a new short of about 0.27 τ.");
  assert.equal(item.lead, `${tile.value}, ${tile.sub}.`, "the tile's subnet and its Cap used");
  assert.ok(item.lead.includes(`, ${row[5]} of cap used`), "Cap used as the table view");
  assert.ok(item.text.startsWith(`Pool ${row[4]} τ, `), "Pool τ as the table view");
  assert.ok(item.text.endsWith(`about ${row[6]} τ.`), "Room τ as the table view");
  // the example follows the read: another subnet fullest, a full cap (over 100% once its pool shrank), a tiny room
  const other = v928({ subnets: data.subnets.map((x) => (x.netuid === 16 ? { ...x, countedTao: x.capTao * 0.9 } : x)) });
  assert.equal(fullestCap(other).netuid, 16);
  const otherEx = limSp(other, V928_NAMES).items[1];
  assert.equal(otherEx.lead, "bitads SN16, 90.0% of cap used.");
  assert.match(otherEx.text, /^Pool 95\.5 τ, cap 0\.95 τ, its shorts count 0\.86 τ\. /);
  const fullCap = v928({ subnets: data.subnets.map((x) => (x.netuid === 132 ? { ...x, countedTao: x.capTao * 1.0213, roomTao: 0 } : x)) });
  const fullEx = limSp(fullCap, V928_NAMES).items[1];
  assert.equal(fullEx.lead, "kitani SN132, 102.1% of cap used.");
  assert.match(fullEx.text, /, its shorts count 3\.00 τ\. No new short fits there now\.$/);
  // room under the minimum (the usual case for the fullest subnet): the chain refuses any such short
  // (positions.rs fund_and_check: BelowMinNotional before the cap check), so the example never offers it
  const under = v928({ subnets: data.subnets.map((x) => (x.netuid === 132 ? { ...x, roomTao: 0.0685 } : x)) });
  const underEx = limSp(under, V928_NAMES).items[1].text;
  assert.match(underEx, /As a new short counts about twice its size, that leaves room for about 0\.07 τ: under the 0\.25 τ minimum, so no new short fits there now\.$/);
  assert.equal(shortsSubnetRows(under, V928_NAMES)[0][6], "0.07", "the same room as the table view");
  assert.ok(!/room for a new short of/.test(underEx));
  const tiny = v928({ subnets: data.subnets.map((x) => (x.netuid === 132 ? { ...x, roomTao: 0.003 } : x)) });
  assert.match(limSp(tiny, V928_NAMES).items[1].text, /room for less than 0\.01 τ: under the 0\.25 τ minimum, so no new short fits there now\.$/);
  // the minimum is the read's: room of 0.27 τ is under a 0.3 τ minimum, and exactly the minimum still fits one
  const higher = v928({ params: { ...V928_PARAMS, minNotionalTao: 0.3 } });
  assert.match(limSp(higher, V928_NAMES).items[1].text, /room for about 0\.27 τ: under the 0\.3 τ minimum, so no new short fits there now\.$/);
  const atMin = v928({ subnets: data.subnets.map((x) => (x.netuid === 132 ? { ...x, roomTao: 0.25 } : x)) });
  assert.match(limSp(atMin, V928_NAMES).items[1].text, /that leaves room for a new short of about 0\.25 τ\.$/);
  // a minted funding counts the principal alone, so no halving is said
  assert.match(limSp(v928({ funding: "Mint" }), V928_NAMES).items[1].text, / 2\.39 τ\. That leaves room for a new short of about 0\.27 τ\.$/);
  assert.match(limSp(data, new Map()).items[1].lead, /^SN132, /, "no name: the number alone");
  // a τ never starts a line: every amount in the open list is joined to its τ by a no-break space
  for (const d of [data, under, tiny, v928({ funding: "Mint" })]) {
    for (const h of shortsLimits(d, V928_NAMES).items) assert.ok(!/ τ/.test(limitText(h)) && (!/τ/.test(limitText(h)) || /\u00a0τ/.test(limitText(h))), h.term);
  }
  // five to eight items; with no short the limits still show, the worked example left out
  for (const d of [data, many(60), v928({ enabled: false }), v928({ funding: "Mint" })]) {
    const n = limSp(d, V928_NAMES).items.length;
    assert.ok(n >= 5 && n <= 8, `${n} items`);
  }
  const zero = limSp(v928({ total: 0, shorts: [], subnets: [] }), V928_NAMES);
  assert.deepEqual(zero.items.map((h) => h.term), ["Cap", "Minimum", "Per holder", "Collateral", "Length", "Interest", "Shorting"]);
  assert.deepEqual(zero.facts, lim.facts);
  // labels and numbers only when closed: three short phrases after the label, nothing that reads n/a
  assert.ok(lim.facts.length === 3 && lim.facts.every((f) => f.split(" ").length <= 4), lim.facts.join(", "));
  for (const h of [...lim.items, ...zero.items]) assert.ok(!/n\/a/i.test(limitText(h)) && h.text.length > 0 && h.lead.length > 0, h.term);
  // How to read this points at the footnote, which sits just above its list
  assert.equal(shortsHow(data).find((h) => h.term === "Limits").text, "See Subnet limits, just above this list.");

  // the panel: a native details with its own id, the summary's text its name (the info mark hidden from readers), the
  // rules under it; under the table or the No open shorts line, only with a read
  const panel = read(FILES.panel);
  assert.match(
    panel,
    /<details className="sh-lim" id="shorts-limits">\s*<summary>\s*<span className="sh-lim-in">\s*<InfoIcon \/>\s*<span className="sh-lim-t">\s*<span className="sh-lim-k">\{l\.label\}:<\/span>/,
  );
  // the chevron rides in the last phrase (kept whole), so on a phone it sits right after the text, hidden from readers
  assert.match(panel, /\{i < l\.facts\.length - 1 \? "," : <span className="sh-lim-c" aria-hidden="true" \/>\}/);
  assert.match(panel, /<dl>\s*\{l\.items\.map\(\(it\) => \(\s*<div key=\{it\.term\}>\s*<dt>\{it\.term\}<\/dt>\s*<dd>\s*<span className="sh-lim-v">\{it\.lead\}<\/span> \{it\.text\}\s*<\/dd>/);
  assert.ok(!/<details[^>]*\bopen\b/.test(panel), "closed by default");
  // the shorts heatmap (Dec 17, 2026) comes first, then the table, then this footnote
  assert.match(panel, /\{data \? \(\s*<>\s*\{mapOn \? <ShortsHeatmap items=\{mapItems\} \/> : null\}\s*\{any \? \([\s\S]*?<div className="sh-none">No open shorts<\/div>\s*\)\}\s*<Limits l=\{shortsLimits\(data, names\)\} \/>\s*<\/>\s*\) : \(\s*<div className="bt-empty"/);
  assert.equal((panel.match(/<Limits /g) || []).length, 1);
  assert.ok(!/onClick|useState|"use client"/.test(panel), "no script: the browser's own disclosure");
  const icons = read("app/(swarm)/swarm/hub/_components/charts/Icons.tsx");
  assert.match(icons, /export function InfoIcon\(\) \{\s*return \(\s*<svg className="ic"[^>]*aria-hidden="true"/);
  // the CSS: small and muted, a visible focus ring, a 44 px target on phones and touch, landing under the sticky bars,
  // no gold and no colour outside the hub's tokens
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const mine = css.slice(css.indexOf("/* Subnet limits (Dec 16, 2026"));
  assert.ok(mine.length > 300);
  assert.match(mine, /\.sh-lim > summary \{[^}]*font: 500 12px\/1\.35 var\(--swarm-font-body\);[^}]*color: var\(--swarm-text-muted\);/);
  assert.match(mine, /\.sh-lim > summary:focus-visible \{ outline: 2px solid var\(--swarm-text\); outline-offset: 2px; \}/);
  assert.match(mine, /@media \(max-width: 640px\), \(pointer: coarse\) \{ \.sh-lim > summary \{ min-height: 44px; \} \}/);
  assert.match(mine, /#bittensor \.sh-lim \{ scroll-margin-top: 56px; \}/);
  // open, it still reads as small print: the rules muted at 12.5 px, only each rule's number in ink; at most three
  // columns, so a line stays short on a wide screen
  assert.match(mine, /\.sh-lim dl \{[^}]*font: 500 12\.5px\/1\.5 var\(--swarm-font-body\);[^}]*color: var\(--swarm-text-muted\);/);
  assert.match(mine, /\.sh-lim dt \{ display: inline;[^}]*\}\n\.sh-lim dt::after \{ content: ":"; \}\n\.sh-lim dd \{ display: inline; margin: 0; \}/);
  assert.match(mine, /\.sh-lim-v \{ font-weight: 600; color: var\(--swarm-text\); \}/);
  assert.match(mine, /\.sh-lim dl \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  assert.match(mine, /@container \(max-width: 1099px\) \{ \.sh-lim dl \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); \} \}/);
  // How to read this and the table view open under the footnote with a rule between them
  assert.match(mine, /\.bt-shorts \.c-more:has\(> details\[open\]\) \{ margin-top: 14px; border-top: 1px solid var\(--swarm-line\); \}/);
  assert.ok(!/gold|#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i.test(mine.replace(/\/\*[\s\S]*?\*\//g, "")), "colours only through the hub's tokens");
});

// ---------- 15. The short list (Dec 21, 2026: 25 rows were two phone screens): 8 rows, then a button

/** ShortsTable.tsx with its real client parts (ShortWallet.tsx, ShortsFold.tsx), rendered with react-dom/server; `on`
 * opens the fold (a state that starts true), as after a press of the button. */
function renderTable(props, on = false) {
  const require = createRequire(import.meta.url);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const libs = { "@/lib/hub/charts/shorts": shortsLayout, "@/lib/hub/format": format, "@/lib/hub/shorts": shortsLib, "@/lib/hub/shorters": shorters };
  const load = (file, deps) => {
    const { outputText } = ts.transpileModule(read(`app/(swarm)/swarm/hub/_components/charts/${file}`), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    const mod = { exports: {} };
    new Function("require", "module", "exports", outputText)((s) => (s in deps ? deps[s] : s in libs ? libs[s] : require(s)), mod, mod.exports);
    return mod.exports;
  };
  const fold = load("ShortsFold.tsx", { react: { ...React, useState: (init) => [init === false ? on : init, () => {}] } });
  const table = load("ShortsTable.tsx", { "./ShortWallet": load("ShortWallet.tsx", {}), "./ShortsFold": fold }).default;
  return renderToStaticMarkup(React.createElement(table, props));
}

test("15 the short list: the 8 largest first, the rest marked and behind one button; every row is in the server HTML", () => {
  const row = (i) => ({ key: `k${i}`, subnet: { name: `Net ${i}`, sn: `SN${i}` }, owner: `5abc...${i}`, value: `${100 - i}`, pnl: { text: "+1.00", tone: "up" }, collateral: "1", rate: "1%", entry: "0.1", price: "0.1", opened: "Dec 1", ends: { text: "Dec 30" }, ...(i === 10 ? { w: 0, n: 10 } : {}) });
  const rows = Array.from({ length: SHORTS_ROWS }, (_, i) => row(i));
  const props = { rows, total: 40, caption: "Open shorts", wallets: ["5W"] };
  const html = renderTable(props);
  const body = [...html.slice(html.indexOf("<tbody>")).matchAll(/<tr(?: class="([^"]*)")?>/g)].map((m) => m[1] ?? "");
  assert.equal(SHORTS_FIRST, 8);
  assert.equal(body.length, SHORTS_ROWS, "every row, hidden by CSS only");
  assert.ok(body.slice(0, SHORTS_FIRST).every((c) => c === "") && body.slice(SHORTS_FIRST).every((c) => c === "r-more"), body.join(","));
  // the screener's own rules: hidden only while JavaScript runs and the box is not open; no button without JavaScript
  assert.ok(html.startsWith('<div class="more"><div class="scr-wrap sh-wrap"'));
  const css = read("app/(swarm)/swarm/hub/hub.css");
  assert.ok(css.includes("html[data-js] .more:not(.open) .r-more { display: none; }"));
  assert.ok(read("app/(swarm)/swarm/hub/charts-sentiment.css").includes("html:not([data-js]) .snt-all { display: none; }"));
  // the button names what it shows: the table holds the 25 largest, so "all" only when that is every open short
  assert.match(html, /<button type="button" class="btn-out snt-all" aria-expanded="false" aria-controls="sh-x">Show top 25<\/button>/);
  assert.match(html, /<table class="sh-x" id="sh-x">/);
  assert.equal(shortsMoreWords(25, 25), "Show all 25");
  assert.equal(shortsMoreWords(12, 12), "Show all 12");
  const open = renderTable(props, true);
  assert.ok(open.startsWith('<div class="more open">'));
  assert.match(open, /aria-expanded="true" aria-controls="sh-x">Show fewer<\/button>/);
  // 8 shorts or fewer: the table alone
  const few = renderTable({ ...props, rows: rows.slice(0, SHORTS_FIRST), total: SHORTS_FIRST });
  assert.ok(!/r-more|<button|class="more"/.test(few));
  // a wallet opened from a row past the first 8 keeps that row (and the breakdown under it) on screen when folded
  const wallet = read("app/(swarm)/swarm/hub/_components/charts/ShortWallet.tsx");
  assert.ok(wallet.includes('<tr className={[on ? "sh-on" : "", more && !here ? "r-more" : ""].filter(Boolean).join(" ") || undefined}>{children}</tr>'));
  assert.match(read(FILES.panel), /total=\{data\.total\}/);
});
