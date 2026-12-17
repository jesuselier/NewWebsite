// The day-block loader itself (lib/hub/sources-net.ts getBtNet, netBlock, loadNet; fix round, Dec 16, 2026), run in Node:
// Next's unstable_cache and after() are stand-ins that log every Data Cache lookup and answer from a store the test
// fills (tests/hub-node-hooks.mjs, tests/hub-node-stubs.mjs), and fetch is a stand-in archive that answers only the
// recorded block 9,734,400 (the seed script's own read, tests/fixtures/hub/bt-net-day-9734400.json.gz) and logs every
// POST. Cause A's fix is behaviour here, not source text: the seed answers every block it holds with no Data Cache
// lookup and no read; the day blocks newer than it are looked up first, oldest first, under hub-bt-net-day-v2; a miss
// is read with the Lending books in one storage call; and while the newest waits, the back blocks come from the seed.
// The tests run in order and share the module's state (one server instance).
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const stub = (globalThis.__hubStub ??= { lookups: [], store: new Map(), afters: [] });
register("./hub-node-hooks.mjs", import.meta.url);

const { builderFromMetadata, resetBuilders } = await import("../lib/hub/chain.ts");
const { NET_DAY_SEED, NET_DAY_SEED_META } = await import("../lib/hub/netDaySeed.ts");
const { netPlan, parseNetDaySeed } = await import("../lib/hub/supply.ts");
const { SHORTS_FROM_BLOCK, scheduleTax } = await import("../lib/hub/subnetFlows.ts");
const { stakeFlowViews } = await import("../lib/hub/charts/stakeFlow.ts");
const { entryKey } = await import("./hub-node-stubs.mjs");
const { getBtNet } = await import("../lib/hub/sources-net.ts");

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const RAW = gz("bt-net-day-9734400.json.gz");
resetBuilders({ specVersion: 507, builder: builderFromMetadata(gz("bt-shorts-9732052.json.gz").metadata) });

const M = NET_DAY_SEED_META;
const seeded = parseNetDaySeed(NET_DAY_SEED).days;
const NEWEST = seeded.at(-1);
const DAY = 7200;

/** POSTs to the stand-in archive: [host, method, block or key count]. */
const posts = [];
/** The one block (besides none) the stand-in archive answers, with 9,734,400's recorded hash and values. */
let answerBlock = null;
const values = new Map(RAW.changes.map(([k, v]) => [k.toLowerCase(), v]));
globalThis.fetch = async (url, init) => {
  const host = new URL(String(url)).hostname;
  const body = JSON.parse(init.body);
  const calls = Array.isArray(body) ? body : [body];
  const out = calls.map((c) => {
    posts.push([host, c.method, c.method === "state_queryStorageAt" ? c.params[0].length : c.params[0]]);
    const ok = (result) => ({ jsonrpc: "2.0", id: c.id, result });
    if (host !== "archive.chain.opentensor.ai") return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: "not the archive" } };
    if (c.method === "chain_getBlockHash") return ok(c.params[0].map((b) => (b === answerBlock ? RAW.hash : null)));
    if (c.method === "state_queryStorageAt" && c.params[1] === RAW.hash) {
      const missing = c.params[0].filter((k) => !values.has(k));
      if (missing.length) return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded: ${missing.length} keys` } };
      return ok([{ block: c.params[1], changes: c.params[0].map((k) => [k, values.get(k)]) }]);
    }
    return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded ${c.method}` } };
  });
  return new Response(JSON.stringify(Array.isArray(body) ? out : out[0]), { status: 200 });
};

/**
 * A Data Cache entry for a day block newer than the seed (a test stand-in: the seed's newest entry's values one day block
 * later each, with its books, or none open, from shorting on), so the loader is tested on whatever head the seed has.
 * Since runtime 508 the chain burns its pool tax from every non-root pool each block (lib/hub/subnetFlows.ts
 * POOL_TAX_RATES) with no counter moving, so each day's pools are the day before's less that day's tax, as on the chain.
 */
const later = (block) => {
  const subnets = NEWEST.subnets.map((r) => [...r]);
  for (let at = NEWEST.block; at < block; at += DAY) {
    const k = scheduleTax(at, at + DAY).k;
    for (const r of subnets) if (r[0] !== 0) r[4] = String(BigInt(r[4]) - ((BigInt(r[4]) * k) >> 64n));
  }
  return {
    ...NEWEST,
    block,
    ts: NEWEST.ts + ((block - NEWEST.block) / DAY) * 86_400_000,
    subnets,
    ...(block >= SHORTS_FROM_BLOCK ? { lending: NEWEST.lending ?? [] } : {}),
  };
};
const netLookups = () => stub.lookups.filter((l) => l.key.startsWith("hub-bt-net-day"));
const reset = () => {
  stub.lookups.length = 0;
  posts.length = 0;
};
const howOf = (v) => Object.fromEntries(v.how.map((h) => [h.term, h.text]));

test("the seed answers every day block at its own head: no Data Cache lookup, no archive read, 30D and 90D whole", async () => {
  reset();
  const r = await getBtNet(M.head);
  assert.equal(r.ok, true);
  const plan = netPlan(M.head);
  assert.deepEqual(r.data.days.map((d) => d.block), [...plan.order].sort((a, b) => a - b), "every plan block, nothing else (the newest is in: no back blocks)");
  assert.deepEqual(netLookups(), []);
  assert.deepEqual(posts, []);
  const views = stakeFlowViews({ flows: null, headTs: null, subnets: null, root: null, net: r.data });
  for (const [win, blocks] of [["30D", plan.f30], ["90D", plan.f90]]) {
    assert.equal(views[win].ok, true, win);
    assert.equal(howOf(views[win])["Day blocks in"], `${blocks.length} of ${blocks.length}`);
  }
});

test("a day block newer than the seed that the Data Cache misses: looked up under hub-bt-net-day-v2, read with the Lending books in one storage call", async () => {
  reset();
  const block = NEWEST.block + DAY;
  answerBlock = block;
  const r = await getBtNet(M.head + DAY);
  assert.equal(r.ok, true);
  assert.deepEqual(netLookups().map((l) => [l.key, l.args[0]]), [["hub-bt-net-day-v2", block]]);
  assert.deepEqual(netLookups()[0].options, { revalidate: false, tags: ["hub-bt-net-day"] });
  // two POSTs to the archive: the hash, then every key in one call (649 and 161 x 4 Lending keys)
  assert.deepEqual(posts, [
    ["archive.chain.opentensor.ai", "chain_getBlockHash", [block]],
    ["archive.chain.opentensor.ai", "state_queryStorageAt", 1293],
  ]);
  const d = r.data.days.find((x) => x.block === block);
  assert.ok(d, "the read entry is in");
  assert.deepEqual(d.lending.map((x) => x[0]), [28, 35, 50, 51, 66, 77, 83, 92, 95, 107, 132, 135]);
  assert.equal(r.data.days.length, netPlan(M.head + DAY).order.length);
  answerBlock = null;
});

test("a seed some day blocks behind: the newer ones are looked up first, oldest first, and only they; the seeded ones never", async () => {
  reset();
  const newer = [2, 3, 4].map((k) => NEWEST.block + k * DAY);
  for (const b of newer) stub.store.set(entryKey(["hub-bt-net-day-v2"], [b]), later(b));
  const plan = netPlan(M.head + 4 * DAY);
  // the plan's own order is newest first: the loader turns the newer ones round
  assert.deepEqual(plan.order.slice(1, 5), [newer[2], newer[1], newer[0], NEWEST.block + DAY]);
  const r = await getBtNet(M.head + 4 * DAY);
  assert.equal(r.ok, true);
  assert.deepEqual(netLookups().map((l) => [l.key, l.args[0]]), newer.map((b) => ["hub-bt-net-day-v2", b]), "the one read before is this instance's: no lookup");
  assert.deepEqual(posts, []);
  assert.deepEqual(r.data.days.map((d) => d.block), [...plan.order].sort((a, b) => a - b));
});

test("a cold instance, the seed 9 day blocks behind and the newest 5 not in (yet): 90D shows the newest whole window, its back blocks from the seed, none twice, block ascending", async () => {
  reset();
  // a new deployment's first instance (its own memo, nothing looked up before), with the Data Cache holding the 4 day
  // blocks after the seed (an older deployment's runtime read them)
  const cold = await import("../lib/hub/sources-net.ts?cold-instance");
  for (const k of [1, 2, 3, 4]) {
    const b = NEWEST.block + k * DAY;
    if (!stub.store.has(entryKey(["hub-bt-net-day-v2"], [b]))) stub.store.set(entryKey(["hub-bt-net-day-v2"], [b]), later(b));
  }
  const head = M.head + 9 * DAY;
  const plan = netPlan(head);
  const r = await cold.getBtNet(head);
  assert.equal(r.ok, true);
  // the 9 newer ones looked up oldest first; the 5 newest are neither in the Data Cache nor answered by the archive (no
  // hash): a gap for now
  const tried = netLookups().map((l) => l.args[0]);
  assert.deepEqual(tried, [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => NEWEST.block + k * DAY));
  assert.deepEqual(posts.map((p) => p[2][0]), [5, 6, 7, 8, 9].map((k) => NEWEST.block + k * DAY));
  assert.ok(posts.every((p) => p[1] === "chain_getBlockHash"));
  const blocks = r.data.days.map((d) => d.block);
  assert.deepEqual(blocks, [...new Set(blocks)].sort((a, b) => a - b));
  const back = blocks.filter((b) => b < Math.min(...plan.order));
  // every back block the seed holds, f90[0] less 2 to 14 day blocks
  const want = [];
  for (let k = 14; k >= 2; k--) if (seeded.some((d) => d.block === plan.f90[0] - k * DAY)) want.push(plan.f90[0] - k * DAY);
  assert.deepEqual(back, want);
  const v = stakeFlowViews({ flows: null, headTs: null, subnets: null, root: null, net: r.data })["90D"];
  assert.equal(v.ok, true);
  const how = howOf(v);
  assert.equal(how["Newest day blocks"], `5 up to ${(NEWEST.block + 9 * DAY).toLocaleString("en-US")}, not read yet`);
  assert.equal(how["Window"], `block ${(plan.f90[0] - 5 * DAY).toLocaleString("en-US")} to ${(NEWEST.block + 4 * DAY).toLocaleString("en-US")}, 90 days`);
  assert.ok(!JSON.stringify(v).includes("n/a"));
});
