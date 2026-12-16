// Stake flow 30D and 90D after deploys (Dec 16, 2026; Jesus: "Stake flow is broken. No data"; design-lab/landing/
// HUB-NOTES.md, "Dec 16, 2026: Stake flow 30D and 90D after deploys"). The build's prerender never sees the Data Cache,
// so it read 6 day blocks itself and shipped "6 of 91" with 30D and 90D dark, served until the first regeneration 10
// minutes or more after each deploy. The day blocks are now a committed seed (lib/hub/netDaySeed.ts, written by
// scripts/build-netday-seed.mjs from the archive), looked up before the Data Cache; from SHORTS_FROM_BLOCK on an entry
// holds the Lending books (hub-bt-net-day-v2), so a day pair counts a shorted subnet as 1D and 7D do.
//
// Fixtures: bt-net-day-9734400.json.gz (the seed script's own archive answer for 9,734,400, with the books), and the
// independent reads of the same blocks in bt-flows-shorts-2026-12-16.json.gz, bt-flow-days-2026-12-14.json.gz and
// bt-net-day-9720000.json.gz (other scripts, other days).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { builderFromMetadata, createRpc } from "../lib/hub/chain.ts";
import { NET_LENDING_ITEMS, readNetAt } from "../lib/hub/bittensorReader.ts";
import { FLOW_FROM_BLOCK, NET_FALLBACK_DAYS, NET_NETUIDS, checkNetDay, dayPair, latestFlowWindow, netDayOf, netPlan, parseNetDaySeed, windowBefore } from "../lib/hub/supply.ts";
import { FLOW_CHECK_RAO, SHORTS_FROM_BLOCK } from "../lib/hub/subnetFlows.ts";
import { stakeFlowTiles, stakeFlowViews, windowView } from "../lib/hub/charts/stakeFlow.ts";
import { NET_DAY_SEED, NET_DAY_SEED_META } from "../lib/hub/netDaySeed.ts";
import { SNAP_V3 } from "./hub-bt-fixtures.mjs";

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const RAW = gz("bt-net-day-9734400.json.gz");
const SHORTS = gz("bt-flows-shorts-2026-12-16.json.gz");
const FLOW = gz("bt-flow-days-2026-12-14.json.gz");
const ONE = gz("bt-net-day-9720000.json.gz");
const B507 = builderFromMetadata(gz("bt-shorts-9732052.json.gz").metadata);
const B502 = builderFromMetadata(SNAP_V3.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2]);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

/** An archive stand-in answering the recorded block 9,734,400 (a key it was not asked for: refused). */
function recorded(log = []) {
  const values = new Map(RAW.changes.map(([k, v]) => [k.toLowerCase(), v]));
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => [c.method, c.method === "state_queryStorageAt" ? c.params[0].length : c.params[0]]));
    const out = calls.map((c) => {
      const ok = (result) => ({ jsonrpc: "2.0", id: c.id, result });
      if (c.method === "chain_getBlockHash") return ok(c.params[0].map((b) => (b === RAW.block ? RAW.hash : null)));
      if (c.method === "state_queryStorageAt") {
        const missing = c.params[0].filter((k) => !values.has(k));
        if (missing.length) return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded: ${missing.length} keys` } };
        return ok([{ block: c.params[1], changes: c.params[0].map((k) => [k, values.get(k)]) }]);
      }
      return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded ${c.method}` } };
    });
    return { status: 200, text: JSON.stringify(out) };
  };
  return createRpc({ urls: ["https://archive.example"], post, gapMs: 0, deadline: Date.now() + 30_000 });
}

const seed = () => parseNetDaySeed(NET_DAY_SEED);
const lineOf = (block) => JSON.parse(NET_DAY_SEED.find((s) => s.startsWith(`{"block":${block},`)));

test("net day v2: the Lending books ride in the same state_queryStorageAt (one historical block), decoded to the rao (block 9,734,400)", async () => {
  const log = [];
  const raw = await readNetAt(recorded(log), B507, RAW.block, NET_NETUIDS, { lending: true });
  // two POSTs: the hash, then every key in one call: the 649 of v1 and 161 x 4 Lending keys
  assert.deepEqual(NET_LENDING_ITEMS, ["Lending.SyntheticOutstanding", "Lending.LongLiftTotal", "Lending.ShortLiftTotal", "Lending.ShortProceedsTotal"]);
  assert.deepEqual(log, [[["chain_getBlockHash", [RAW.block]]], [["state_queryStorageAt", 6 + 161 * 4 - 1 + 161 * 4]]]);
  assert.equal(RAW.keys, 1293);
  const d = netDayOf(raw);
  assert.ok(checkNetDay(d));
  assert.equal(d.spec, 507);
  // the per-subnet rows and the books equal the shorts fixture's read of the same block (another script, 4 hours earlier)
  const fx = SHORTS.blocks.find((b) => b.block === RAW.block);
  assert.equal(fx.hash, RAW.hash);
  assert.equal(d.ts, fx.ts);
  assert.deepEqual(d.subnets, fx.rows.filter((r) => r[0] === 0 || r[1] !== null).map((r) => [r[0], r[1], r[2], r[3], r[4]]));
  const books = fx.rows.map((r) => [r[0], r[7], "0", r[5], r[6]]).filter((r) => r.slice(1).some((x) => BigInt(x) > 0n));
  assert.deepEqual(d.lending, books);
  assert.deepEqual(d.lending.map((r) => r[0]), [28, 35, 50, 51, 66, 77, 83, 92, 95, 107, 132, 135]);
  // SN28: 1,600 alpha sold short (the review's read at 9,735,054 found the same position)
  assert.deepEqual(d.lending[0], [28, d.lending[0][1], "0", fx.rows[28][5], fx.rows[28][6]]);
  // without the books asked, the v1 keys only, and such an entry of a block from shorting on does not check
  const log1 = [];
  const v1 = await readNetAt(recorded(log1), B507, RAW.block, NET_NETUIDS);
  assert.deepEqual(log1[1], [["state_queryStorageAt", 6 + 161 * 4 - 1]]);
  assert.equal(v1.lending, undefined);
  assert.throws(() => netDayOf(v1), /Lending books/);
  // a runtime without the Lending pallet (spec 502) cannot read them: refused, never a day without books
  await assert.rejects(readNetAt(recorded(), B502, RAW.block, NET_NETUIDS, { lending: true }), /no Lending books/);
});

test("net day v2: an entry's books are checked: ascending netuids, unsigned rao, only rows with a value, none before shorting", () => {
  const d = lineOf(9_734_400);
  delete d.hash;
  delete d.read;
  assert.ok(checkNetDay(d));
  const bad = (lending) => checkNetDay({ ...d, lending });
  assert.equal(bad(undefined), false, "from shorting on, a day block holds the books");
  assert.equal(bad([...d.lending].reverse()), false);
  assert.equal(bad([[28, "-1", "0", "0", "0"]]), false);
  assert.equal(bad([[28, "0", "0", "0", "0"]]), false);
  assert.equal(bad([[28, "1.5", "0", "0", "0"]]), false);
  assert.equal(bad([]), true, "no position open anywhere: an empty list");
  const pre = lineOf(9_727_200);
  delete pre.hash;
  delete pre.read;
  assert.ok(checkNetDay(pre));
  assert.equal(checkNetDay({ ...pre, lending: [] }), false, "no books before shorting went live");
  assert.ok(pre.block < SHORTS_FROM_BLOCK && d.block >= SHORTS_FROM_BLOCK);
});

test("the seed: every day block of the plan at its head, from the archive, with its hash and read time; each entry whole", () => {
  const { days, dropped } = seed();
  assert.equal(dropped, 0);
  const M = NET_DAY_SEED_META;
  assert.equal(M.source, "archive.chain.opentensor.ai");
  assert.equal(M.script, "scripts/build-netday-seed.mjs");
  assert.match(M.headHash, /^0x[0-9a-f]{64}$/);
  assert.equal(M.codecRuntime, 507);
  // the plan at the seed's head: 92 day blocks, 9,079,200 to 9,734,400 (the 90 day pairs, the day block before them,
  // the 30D anchor's first day block, the monthly blocks after the supply seed: all on the 7,200 grid)
  const plan = netPlan(M.head);
  assert.deepEqual(days.map((d) => d.block), [...plan.order].sort((a, b) => a - b));
  assert.equal(M.blocks, 92);
  assert.equal(NET_DAY_SEED.length, 92);
  assert.deepEqual([days[0].block, days.at(-1).block], [9_079_200, 9_734_400]);
  assert.ok(days.every((d, i) => d.block % 7200 === 0 && (i === 0 || d.block - days[i - 1].block === 7200)));
  assert.equal(windowBefore(plan.f90)[0], 9_079_200);
  // each line: hash and read time (dropped at parse), the read times inside the run's
  for (const s of NET_DAY_SEED) {
    const x = JSON.parse(s);
    assert.match(x.hash, /^0x[0-9a-f]{64}$/, `${x.block}`);
    assert.ok(x.read >= M.firstRead && x.read <= M.lastRead, `${x.block} read ${x.read}`);
    assert.ok(!/[\u2013\u2014'\\]/.test(s));
  }
  // block times a day apart (within 30 minutes: 19.4 minutes over on Sep 20, 2026), the runtime never going back, the books exactly from shorting on
  for (let i = 1; i < days.length; i++) {
    const gap = days[i].ts - days[i - 1].ts;
    assert.ok(Math.abs(gap - 86_400_000) <= 30 * 60_000, `${days[i].block}: ${gap} ms after the day before`);
    assert.ok(days[i].spec >= days[i - 1].spec);
  }
  for (const d of days) {
    assert.ok(checkNetDay(d), `${d.block}`);
    assert.ok(d.block >= FLOW_FROM_BLOCK && Array.isArray(d.subnets));
    assert.equal(Array.isArray(d.lending), d.block >= SHORTS_FROM_BLOCK, `${d.block}`);
  }
  // every adjacent day pair stands; before shorting every subnet's pool balances within 0.05 τ
  for (let i = 1; i < days.length; i++) {
    const p = dayPair(days[i - 1], days[i]);
    assert.ok(p && p.ok, `${days[i].block}`);
    if (days[i].block < SHORTS_FROM_BLOCK) assert.ok(p.maxMiss <= FLOW_CHECK_RAO, `${days[i].block}: ${p.maxMiss}`);
  }
  // a line that does not check is dropped, never mended (the hub reads that block instead)
  const broken = [NET_DAY_SEED[0].replace(/"issued":"\d+"/, '"issued":"0"'), NET_DAY_SEED[1].replace(/"hash":"0x[0-9a-f]+"/, '"hash":"x"'), "{", ...NET_DAY_SEED.slice(2)];
  assert.deepEqual([parseNetDaySeed(broken).days.length, parseNetDaySeed(broken).dropped], [90, 3]);
  const noRows = JSON.stringify({ ...JSON.parse(NET_DAY_SEED[5]), subnets: undefined });
  assert.equal(parseNetDaySeed([noRows]).dropped, 1, "a seeded day block from FLOW_FROM_BLOCK on without its per-subnet rows is no use");
});

test("the seed equals other reads of the same blocks: the hashes, the network values, every subnet's counters and the books", () => {
  const by = new Map(seed().days.map((d) => [d.block, d]));
  // the hashes the shorts fixture, the 9,720,000 fixture and the review's reads hold
  for (const b of SHORTS.blocks.filter((x) => by.has(x.block))) assert.equal(lineOf(b.block).hash, b.hash, `${b.block}`);
  assert.equal(lineOf(9_720_000).hash, ONE.hash);
  // 9,720,000's network values as decoded by hand (probe P2) and its per-subnet rows as probe P3 decoded them
  const d = by.get(9_720_000);
  assert.deepEqual([d.ts, d.issued, d.stake, d.root, d.spec], [ONE.expected.ts, ONE.expected.issued, ONE.expected.stake, ONE.expected.root, ONE.expected.spec]);
  assert.deepEqual(d.beta, { bits: ONE.expected.betaStakeLevel, block: Number(ONE.expected.betaBlock) });
  for (const b of FLOW.blocks.filter((x) => by.has(x.block))) {
    assert.deepEqual(by.get(b.block).subnets, b.rows.map((r) => [r[0], r[1] === null ? null : Number(r[1]), r[2], r[3], r[4]]), `${b.block}`);
    assert.equal(by.get(b.block).ts, b.ts);
  }
  assert.equal(FLOW.blocks.filter((x) => by.has(x.block)).length, 31);
  for (const b of SHORTS.blocks.filter((x) => by.has(x.block))) {
    assert.deepEqual(by.get(b.block).subnets, b.rows.filter((r) => r[0] === 0 || r[1] !== null).map((r) => [r[0], r[1], r[2], r[3], r[4]]), `${b.block}`);
  }
});

/** Every subnet's SubnetTaoFlow change over a day pair, from the entries' own rows (registered at or before its start). */
function allFlow(a, b) {
  const at = new Map(a.subnets.map((r) => [r[0], r]));
  let net = 0n;
  for (const r of b.subnets) {
    const r0 = at.get(r[0]);
    if (r[0] === 0 || !r0 || r0[1] !== r[1] || r[1] > a.block) continue;
    net += BigInt(r[2]) - BigInt(r0[2]);
  }
  return net;
}

test("render from the seed alone (the build's prerender, an empty Data Cache): 30D and 90D whole, 91 of 91, every subnet day counted", () => {
  const M = NET_DAY_SEED_META;
  const plan = netPlan(M.head);
  const days = seed().days;
  const net = { head: M.head, d30: plan.d30, f30: plan.f30, f90: plan.f90, monthly: plan.monthly, days };
  const views = stakeFlowViews({ flows: null, headTs: null, subnets: null, root: null, net });
  const by = new Map(days.map((d) => [d.block, d]));
  for (const [win, blocks] of [["30D", plan.f30], ["90D", plan.f90]]) {
    const v = views[win];
    assert.equal(v.ok, true, win);
    const how = Object.fromEntries(v.how.map((h) => [h.term, h.text]));
    assert.equal(how["Day blocks in"], `${blocks.length} of ${blocks.length}`);
    assert.equal(how["Days compared"], `${blocks.length - 1} of ${blocks.length - 1}`);
    assert.ok(!("Newest day block" in how) && !("Newest day blocks" in how) && !("Left out" in how), win);
    assert.equal(how["Window"], `block ${blocks[0].toLocaleString("en-US")} to 9,734,400, ${blocks.length - 1} days`);
    // the net flow is every subnet's, day by day, to the rao
    let sum = 0n;
    for (let i = 1; i < blocks.length; i++) sum += allFlow(by.get(blocks[i - 1]), by.get(blocks[i]));
    assert.equal(v.net.toFixed(6), (Number(sum) / 1e9).toFixed(6), win);
    assert.ok(stakeFlowTiles(v, 180, 0.75).length > 0 && stakeFlowTiles(v, 180, 0.75).every((t) => (t.cols ? t.cols.every((c) => c.value !== null) : t.value !== null)), win);
    assert.ok(!JSON.stringify(v).includes("n/a"));
  }
  // PR 22's live page (14:22 UTC) showed 30D -170,581.273937918 τ and 90D -409,948.564335563 τ with the 8 shorted
  // subnets of the newest day (-1,206.728053389 τ) left out; with the books they are counted, to the rao
  assert.equal(views["30D"].net.toFixed(6), "-171788.001991");
  assert.equal(views["90D"].net.toFixed(6), "-411155.292389");
  assert.equal(Math.round((views["30D"].net + 170_581.273937918) * 1e6), -1_206_728_053);
  // both whole: 1D and 7D carry no "30D and 90D: N of 91 day blocks in" line
  assert.ok(!views["1D"].how.some((h) => h.term === "30D and 90D"));
});

test("a seed some days behind the plan: the newest whole window up to NET_FALLBACK_DAYS earlier, named in How; never a hole", () => {
  const M = NET_DAY_SEED_META;
  const days = seed().days;
  assert.equal(NET_FALLBACK_DAYS, 7);
  for (const k of [1, 2, 6, 7]) {
    const plan = netPlan(M.head + k * 7200);
    assert.equal(plan.f90.at(-1), 9_734_400 + k * 7200);
    const w = latestFlowWindow(plan.f90, days);
    assert.equal(w.complete, true, `${k}`);
    assert.deepEqual([w.behind, w.behindDays], [9_734_400 + k * 7200, k]);
    const v = windowView("90D", { head: plan.head, d30: plan.d30, f30: plan.f30, f90: plan.f90, monthly: plan.monthly, days }, null, null);
    assert.equal(v.ok, true);
    const how = Object.fromEntries(v.how.map((h) => [h.term, h.text]));
    assert.equal(how["Window"], "block 9,086,400 to 9,734,400, 90 days");
    if (k === 1) assert.equal(how["Newest day block"], "9,741,600, not read yet");
    else assert.equal(how["Newest day blocks"], `${k} up to ${(9_734_400 + k * 7200).toLocaleString("en-US")}, not read yet`);
  }
  // 8 days behind: no window up to 7 earlier is whole in the plan's terms, so 90D is not whole (no tile, never a hole)
  const late = netPlan(M.head + 8 * 7200);
  const w8 = latestFlowWindow(late.f90, days);
  assert.equal(w8.complete, false);
  assert.equal(windowView("90D", { ...late, days }, null, null).ok, false);
});

test("the loader reads the day blocks newer than the seed first, oldest first, and warns when the seed is more than a pass behind", () => {
  const src = read("lib/hub/sources.ts");
  assert.match(src, /const after = order\.filter\(\(b\) => b > newest\)\.sort\(\(a, b\) => a - b\);/);
  assert.match(src, /return \[\.\.\.after, \.\.\.order\.filter\(\(b\) => b <= newest\)\];/);
  assert.match(src, /if \(after\.length > NET_PASS_BLOCKS && seedWarnedFor !== top\)/);
  // the day blocks before the 90D window that a window up to NET_FALLBACK_DAYS earlier needs: from this instance only
  assert.match(src, /for \(let k = 2; k <= NET_FALLBACK_DAYS && before > 0; k\+\+\) \{\n\s*const d = netMemo\.get\(before - k \* BLOCKS_PER_DAY\) \?\? seedDays\(\)\.get\(before - k \* BLOCKS_PER_DAY\);/);
  // the seed's module is pure data, server only (tests/hub-guards.test.mjs), and the script that writes it reads only
  // the hub's own archive and head hosts, paced at 3 blocks a minute
  const script = read("scripts/build-netday-seed.mjs");
  assert.match(script, /import \{ BT_ARCHIVE, BT_RPC, readMetadata \} from "\.\.\/lib\/hub\/chain\.ts";/);
  assert.match(script, /const GAP_MS = 20_000;/);
  assert.ok(!/https?:\/\//.test(script.replace(/^\/\/.*$/gm, "")), "no host but the hub's");
});
