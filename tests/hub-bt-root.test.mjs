// Root concentration (Dec 14, 2026, the Staking panel's Hold half of root, hub-bt-root-v1): the root metagraph of block
// 9,722,080 (probe P1; tests/fixtures/hub bt-root-2026-12-14.json.gz, reduced to stakes and permits, no keys) gives 64
// root UIDs, 48 with a validator permit, and 3 holding more than half; the reader keeps no key of any kind.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BT_RPC, createRpc, readRootMetagraph, resetBuilders } from "../lib/hub/chain.ts";
import { rootConcentration } from "../lib/hub/staking.ts";

const ROOT = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/bt-root-2026-12-14.json.gz", import.meta.url))).toString("utf8"));
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("root concentration: 64 UIDs, top 1, 5 and 10 shares, 3 hold more than half", () => {
  const c = rootConcentration(ROOT.tao_stake.map(BigInt));
  const E = ROOT.expected;
  assert.equal(c.uids, 64);
  assert.equal(c.uids, E.entries);
  assert.equal(c.withStake, E.withStake);
  assert.ok(Math.abs(c.sumTao - E.sumTao) < 1e-6);
  for (const k of ["top1", "top5", "top10"]) assert.ok(Math.abs(c[k] - E[k]) < 1e-12, k);
  assert.equal(c.half, 3);
  assert.equal(c.half, E.half);
  assert.equal(ROOT.validator_permit.filter(Boolean).length, E.validatorPermits);
  // by hand: the three largest hold more than half, the two largest do not
  const s = ROOT.tao_stake.map(Number).sort((a, b) => b - a);
  const tot = s.reduce((a, b) => a + b, 0);
  assert.ok(s[0] + s[1] <= tot / 2 && s[0] + s[1] + s[2] > tot / 2);
  // edge cases: one UID holds it all; an even split of four needs three
  assert.equal(rootConcentration([5n, 0n, 0n]).half, 1);
  assert.equal(rootConcentration([1n, 1n, 1n, 1n]).half, 3);
});

test("the reader: 2 POSTs (head, then header, get_metagraph(0) and Timestamp.Now), and only stakes and a permit count leave it", async () => {
  // a builder whose metagraph answer carries keys, names and stakes, as the chain's does
  const meta = {
    netuid: 0,
    hotkeys: ["5F" + "a".repeat(46), "5G" + "b".repeat(46)],
    coldkeys: ["5H" + "c".repeat(46), "5J" + "d".repeat(46)],
    identities: [{ name: [65] }, undefined],
    tao_stake: [7n, 3n],
    alpha_stake: [1n, 2n],
    validator_permit: [true, false],
  };
  const builder = {
    buildRuntimeCall: (api, method) => {
      assert.deepEqual([api, method], ["SubnetInfoRuntimeApi", "get_metagraph"]);
      return { args: { enc: ([n]) => new Uint8Array([n, 0]) }, value: { dec: () => meta } };
    },
    buildStorage: (pallet, item) => {
      assert.deepEqual([pallet, item], ["Timestamp", "Now"]);
      return { keys: { enc: () => "0xts" }, value: { dec: () => 1_796_000_000_000n }, fallback: 0n };
    },
  };
  resetBuilders({ specVersion: 502, builder });
  const log = [];
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => [c.method, c.params[0]]));
    const answer = (c) =>
      c.method === "chain_getFinalizedHead" ? `0x${"1".repeat(64)}` : c.method === "state_getRuntimeVersion" ? { specVersion: 502 } : c.method === "chain_getHeader" ? { number: "0x9459d0" } : "0x00";
    return { status: 200, text: JSON.stringify(calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: answer(c) }))) };
  };
  const raw = await readRootMetagraph(createRpc({ urls: [BT_RPC], post, gapMs: 0, deadline: Date.now() + 20_000 }));
  assert.deepEqual(log.map((l) => l.map(([m]) => m)), [["chain_getFinalizedHead", "state_getRuntimeVersion"], ["chain_getHeader", "state_call", "state_getStorage"]]);
  assert.equal(log[1][1][1], "SubnetInfoRuntimeApi_get_metagraph");
  assert.deepEqual(Object.keys(raw).sort(), ["block", "permits", "specVersion", "taoStake", "timestamp"]);
  assert.equal(raw.block, 0x9459d0);
  assert.deepEqual(raw.taoStake, [7n, 3n]);
  assert.equal(raw.permits, 1);
  const text = JSON.stringify(raw, (k, v) => (typeof v === "bigint" ? String(v) : v));
  assert.ok(!/5[FGHJ][a-d]{46}|hotkey|coldkey|identit/.test(text), text);
  resetBuilders();
});

test("the loader: hub-bt-root-v1, hourly, its own 20 s deadline, counts and shares only (SourceId btroot)", () => {
  const src = read("lib/hub/sources.ts");
  assert.match(src, /\["hub-bt-root-v1"\],\s*\{ revalidate: 3600, tags: \["hub-bt-root"\] \}/);
  assert.match(src, /createRpc\(\{ urls: \[BT_RPC, BT_RPC_FALLBACK\], deadline: Date\.now\(\) \+ 20_000 \}\)/);
  assert.match(src, /data: \{ block: raw\.block, permits: raw\.permits, \.\.\.rootConcentration\(stakes\) \}/);
  assert.match(src, /settle\("btroot", "Bittensor chain", \(\) => btRootCached\(\), "btroot"\)/);
  const keys = Object.keys(rootConcentration([1n, 2n])).sort();
  assert.deepEqual(keys, ["half", "sumTao", "top1", "top10", "top5", "uids", "withStake"]);
});
