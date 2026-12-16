// Stake flow 30D and 90D after deploys (Dec 16, 2026; Jesus: "Stake flow is broken. No data"; design-lab/landing/
// HUB-NOTES.md, "Dec 16, 2026: Stake flow 30D and 90D after deploys"). The build's prerender never sees the Data Cache,
// so it read 6 day blocks itself and shipped "6 of 91" with 30D and 90D dark, served until the first regeneration 10
// minutes or more after each deploy. The day blocks are now a committed seed (lib/hub/netDaySeed.ts, written by
// scripts/build-netday-seed.mjs from the archive), looked up before the Data Cache; from SHORTS_FROM_BLOCK on an entry
// holds the Lending books (hub-bt-net-day-v2), so a day pair counts a shorted subnet as 1D and 7D do.
//
// Fix round (same day): the committed module is refreshed by scripts/build-netday-seed.mjs (one new day block a day), so
// its checks here are derived from its own head (netPlan(NET_DAY_SEED_META.head)), never today's blocks; today's exact
// numbers are pinned to a frozen copy of the seed as first committed (bt-net-day-seed-2026-12-16.json.gz). A refresh
// needs only the script, then npm test. And the module may not fall more than NET_PASS_BLOCKS day blocks behind today's
// plan: past that a build's one pass cannot read the newer ones, and its first page shows older windows.
//
// Fixtures: bt-net-day-seed-2026-12-16.json.gz (lib/hub/netDaySeed.ts as committed in fec3719: 92 day blocks, 9,079,200
// to 9,734,400, head 9,735,739), bt-net-day-9734400.json.gz (the seed script's own archive answer for 9,734,400, with
// the books), and the independent reads of the same blocks in bt-flows-shorts-2026-12-16.json.gz,
// bt-flow-days-2026-12-14.json.gz and bt-net-day-9720000.json.gz (other scripts, other days).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { builderFromMetadata, createRpc } from "../lib/hub/chain.ts";
import { NET_LENDING_ITEMS, readNetAt } from "../lib/hub/bittensorReader.ts";
import { FLOW_FROM_BLOCK, NET_FALLBACK_DAYS, NET_NETUIDS, NET_PASS_BLOCKS, checkNetDay, dayPair, fallbackBlocks, latestFlowWindow, netDayOf, netLookupOrder, netPlan, netReadOf, parseNetDaySeed, seedBehindAt, windowBefore } from "../lib/hub/supply.ts";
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
/** The seed as first committed (fec3719), frozen: { meta, lines }. */
const TODAY = gz("bt-net-day-seed-2026-12-16.json.gz");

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

/** Today's frozen seed's entries, and one of its lines as JSON (hash and read time with it). */
const seed = () => parseNetDaySeed(TODAY.lines);
const lineOf = (block) => JSON.parse(TODAY.lines.find((s) => s.startsWith(`{"block":${block},`)));

/**
 * The rules every committed seed keeps, whatever its head (a refresh moves the head, never these): every day block of
 * the plan at its own head and nothing else, from the archive, with its hash and read time; each entry whole; block
 * times a day apart; the books exactly from shorting on; every day pair pairable, and every pair before shorting
 * standing with every subnet's pool within 0.05 τ (finalized history: it never changes). A pair from shorting on may be
 * a gap (the hub would read the same and show the day as one): the script prints it.
 */
function checkSeed(M, lines) {
  const { days, dropped } = parseNetDaySeed(lines);
  assert.equal(dropped, 0);
  assert.equal(M.source, "archive.chain.opentensor.ai");
  assert.equal(M.script, "scripts/build-netday-seed.mjs");
  assert.match(M.headHash, /^0x[0-9a-f]{64}$/, "the head's own hash, also with --head");
  assert.ok(Number.isInteger(M.codecRuntime) && M.codecRuntime >= 507, `codecs of runtime ${M.codecRuntime}`);
  const plan = netPlan(M.head);
  assert.deepEqual(days.map((d) => d.block), [...plan.order].sort((a, b) => a - b));
  assert.equal(M.blocks, lines.length);
  assert.equal(lines.length, plan.order.length);
  // oldest the day block before the 90 day pairs, newest the 90D window's newest, every day block between: one grid
  assert.deepEqual([days[0].block, days.at(-1).block], [windowBefore(plan.f90)[0], plan.f90.at(-1)]);
  assert.ok(days.every((d, i) => d.block % 7200 === 0 && (i === 0 || d.block - days[i - 1].block === 7200)));
  // each line: hash and read time (dropped at parse), the read times inside the runs that read them
  for (const s of lines) {
    const x = JSON.parse(s);
    assert.match(x.hash, /^0x[0-9a-f]{64}$/, `${x.block}`);
    assert.ok(x.read >= M.firstRead && x.read <= M.lastRead, `${x.block} read ${x.read}`);
    assert.ok(!/[\u2013\u2014'\\]/.test(s));
  }
  // block times a day apart (within 30 minutes: 19.4 minutes over on Sep 20, 2026), the runtime never going back, the
  // books exactly from shorting on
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
  const pairs = [];
  for (let i = 1; i < days.length; i++) {
    const p = dayPair(days[i - 1], days[i]);
    assert.ok(p, `${days[i].block}: pairable`);
    if (days[i].block < SHORTS_FROM_BLOCK) assert.ok(p.ok && p.maxMiss <= FLOW_CHECK_RAO, `${days[i].block}: ${p.maxMiss}`);
    pairs.push(p);
  }
  return { days, plan, pairs };
}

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

test("the committed seed keeps every rule at its own head (a refresh moves the head, never these), and keeps the blocks it shares with today's seed byte for byte", () => {
  checkSeed(NET_DAY_SEED_META, NET_DAY_SEED);
  // a finalized block never changes: a refresh keeps each entry it still needs, so every block the committed module
  // shares with the seed as first committed is the same line (hash and read time too)
  const frozen = new Set(TODAY.lines);
  const shared = NET_DAY_SEED.filter((s) => TODAY.lines.some((t) => t.startsWith(s.slice(0, s.indexOf(",")) + ",")));
  assert.ok(shared.length > 0 || NET_DAY_SEED_META.head > TODAY.meta.head + 91 * 7200);
  for (const s of shared) assert.ok(frozen.has(s), s.slice(0, 24));
  // a line that does not check is dropped, never mended (the hub reads that block instead)
  const broken = [NET_DAY_SEED[0].replace(/"issued":"\d+"/, '"issued":"0"'), NET_DAY_SEED[1].replace(/"hash":"0x[0-9a-f]+"/, '"hash":"x"'), "{", ...NET_DAY_SEED.slice(2)];
  assert.deepEqual([parseNetDaySeed(broken).days.length, parseNetDaySeed(broken).dropped], [NET_DAY_SEED.length - 2, 3]);
  const noRows = JSON.stringify({ ...JSON.parse(NET_DAY_SEED[5]), subnets: undefined });
  assert.equal(parseNetDaySeed([noRows]).dropped, 1, "a seeded day block from FLOW_FROM_BLOCK on without its per-subnet rows is no use");
});

test("the committed seed is no more than NET_PASS_BLOCKS day blocks behind today's plan, so a build's one pass has every newer one (else: node scripts/build-netday-seed.mjs, then npm test)", () => {
  const { days } = parseNetDaySeed(NET_DAY_SEED);
  const newest = days.at(-1);
  const behind = seedBehindAt(newest, Date.now());
  assert.ok(
    behind <= NET_PASS_BLOCKS,
    `the day-block seed ends at block ${newest.block} (${new Date(newest.ts).toISOString()}), ${behind} day blocks behind today's plan: a build reads ${NET_PASS_BLOCKS} at most, so its first page would show 30D and 90D ${behind - NET_PASS_BLOCKS} or more days old. Run node scripts/build-netday-seed.mjs, then npm test`,
  );
  // the estimate, on today's seed: 9,734,400 at its block time; the next day block counts once the head is NET_MARGIN past it
  const last = seed().days.at(-1);
  assert.equal(last.block, 9_734_400);
  assert.equal(seedBehindAt(last, last.ts), 0);
  assert.equal(seedBehindAt(last, last.ts + (7200 + 19) * 12_000), 0);
  assert.equal(seedBehindAt(last, last.ts + (7200 + 20) * 12_000), 1);
  assert.equal(seedBehindAt(last, last.ts + 7 * 86_400_000 + 3_600_000), 7);
  assert.equal(seedBehindAt(last, last.ts - 60_000), 0, "a clock behind the seed: none");
});

test("today's seed (frozen): the 92 day blocks 9,079,200 to 9,734,400 at head 9,735,739, runtime 507, every pair standing", () => {
  const M = TODAY.meta;
  const { days, plan, pairs } = checkSeed(M, TODAY.lines);
  assert.deepEqual([M.head, M.headHash, M.codecRuntime, M.blocks], [9_735_739, "0xe81348103c134e0e04b2cf01dd7e0c87b6cf54dbb0b565bc10243f08a49ab06e", 507, 92]);
  assert.deepEqual([M.firstRead, M.lastRead].map((t) => t.slice(0, 19)), ["2026-12-16T14:30:12", "2026-12-16T15:00:33"]);
  assert.deepEqual([days[0].block, days.at(-1).block, days.length], [9_079_200, 9_734_400, 92]);
  assert.equal(windowBefore(plan.f90)[0], 9_079_200);
  // every adjacent day pair stands, the newest (with the books) too; before shorting the largest miss is 0.0184 τ
  assert.ok(pairs.every((p) => p.ok && p.failed.length === 0));
  assert.equal(days.filter((d) => d.lending).map((d) => d.block).join(), "9734400");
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

test("render from today's seed alone (the build's prerender, an empty Data Cache): 30D and 90D whole, 91 of 91, every subnet day counted", () => {
  const M = TODAY.meta;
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

test("render from the committed seed alone, at its own head: 30D and 90D whole, every day block in, no newest day waiting, never n/a", () => {
  const M = NET_DAY_SEED_META;
  const plan = netPlan(M.head);
  const net = { head: M.head, d30: plan.d30, f30: plan.f30, f90: plan.f90, monthly: plan.monthly, days: parseNetDaySeed(NET_DAY_SEED).days };
  const views = stakeFlowViews({ flows: null, headTs: null, subnets: null, root: null, net });
  for (const [win, blocks] of [["30D", plan.f30], ["90D", plan.f90]]) {
    const v = views[win];
    assert.equal(v.ok, true, win);
    const how = Object.fromEntries(v.how.map((h) => [h.term, h.text]));
    assert.equal(how["Day blocks in"], `${blocks.length} of ${blocks.length}`, win);
    assert.ok(!("Newest day block" in how) && !("Newest day blocks" in how), win);
    assert.equal(how["Window"], `block ${blocks[0].toLocaleString("en-US")} to ${blocks.at(-1).toLocaleString("en-US")}, ${blocks.length - 1} days`);
    assert.ok(stakeFlowTiles(v, 180, 0.75).every((t) => (t.cols ? t.cols.every((c) => c.value !== null) : t.value !== null)), win);
    assert.ok(!JSON.stringify(v).includes("n/a"));
  }
});

test("a seed some days behind the plan: the newest whole window up to NET_FALLBACK_DAYS earlier, named in How; never a hole", () => {
  const M = TODAY.meta;
  const days = seed().days;
  assert.equal(NET_FALLBACK_DAYS, 14);
  for (const k of [1, 2, 6, 7, 8, 13, 14]) {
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
    // the days the render adds for it: the ones before the 90D window, from the seed alone
    const have = new Set(days.filter((d) => plan.order.includes(d.block)).map((d) => d.block));
    const back = fallbackBlocks(plan.f90, have);
    assert.ok(back.every((b) => b < plan.f90[0] && !have.has(b)) && back.join() === [...back].sort((a, b) => a - b).join());
    const got = days.filter((d) => have.has(d.block) || back.includes(d.block));
    assert.equal(latestFlowWindow(plan.f90, got).complete, true, `${k}: from the plan's blocks and the back blocks alone`);
  }
  // 15 days behind: no window up to 14 earlier is whole in the plan's terms, so 90D is not whole (no tile, never a hole)
  const late = netPlan(M.head + 15 * 7200);
  const w15 = latestFlowWindow(late.f90, days);
  assert.equal(w15.complete, false);
  assert.equal(windowView("90D", { ...late, days }, null, null).ok, false);
});

test("the loader's pure parts: which entry and read a block takes, the lookup order, the back blocks only while the newest waits", () => {
  // before FLOW_FROM_BLOCK the network keys only; from it the per-subnet keys; from shorting on the books, under v2
  assert.deepEqual(netReadOf(FLOW_FROM_BLOCK - 7200), { key: "v1", subnets: false, lending: false });
  assert.deepEqual(netReadOf(9_727_200), { key: "v1", subnets: true, lending: false });
  assert.deepEqual(netReadOf(SHORTS_FROM_BLOCK - 1), { key: "v1", subnets: true, lending: false });
  assert.deepEqual(netReadOf(SHORTS_FROM_BLOCK), { key: "v2", subnets: true, lending: true });
  assert.deepEqual(netReadOf(9_734_400), { key: "v2", subnets: true, lending: true });
  // the plan's order is newest first; with the seed 3 day blocks behind, those 3 come first, oldest first
  const seeded = new Set(seed().days.map((d) => d.block));
  const plan = netPlan(TODAY.meta.head + 3 * 7200);
  assert.deepEqual(plan.order.slice(0, 4), [plan.d30[0], 9_756_000, 9_748_800, 9_741_600]);
  const o = netLookupOrder(plan.order, seeded);
  assert.deepEqual([o.newest, o.behind], [9_734_400, 3]);
  assert.deepEqual(o.order.slice(0, 3), [9_741_600, 9_748_800, 9_756_000]);
  assert.deepEqual([...o.order].sort((a, b) => a - b), [...plan.order].sort((a, b) => a - b));
  assert.deepEqual(o.order.slice(3), plan.order.filter((b) => b <= 9_734_400));
  // no seeded block in the plan (none committed, or the seed far behind): the plan's own order
  assert.deepEqual(netLookupOrder(plan.order, new Set()), { order: plan.order, newest: 0, behind: 0 });
  assert.equal(netLookupOrder(netPlan(TODAY.meta.head).order, seeded).behind, 0);
  // the back blocks: none while the newest is in; else f90[0] less 2 to 14 day blocks, oldest first, none twice
  assert.deepEqual(fallbackBlocks(plan.f90, new Set(plan.f90)), []);
  const back = fallbackBlocks(plan.f90, new Set(plan.f90.slice(0, -1)));
  assert.deepEqual(back, Array.from({ length: 13 }, (_, i) => plan.f90[0] - (14 - i) * 7200));
  assert.deepEqual(fallbackBlocks(plan.f90, new Set([...plan.f90.slice(0, -1), plan.f90[0] - 5 * 7200])), back.filter((b) => b !== plan.f90[0] - 5 * 7200));
});

test("the script that writes the seed reads only the hub's own archive and head hosts, every archive POST 20 s after the one before", () => {
  // the seed's module is pure data, server only (tests/hub-guards.test.mjs); the loader itself is run in
  // tests/hub-bt-netday-loader.test.mjs
  const script = read("scripts/build-netday-seed.mjs");
  assert.match(script, /import \{ BT_ARCHIVE, BT_RPC, readMetadata \} from "\.\.\/lib\/hub\/chain\.ts";/);
  assert.match(script, /const GAP_MS = 20_000;/);
  assert.ok(!/https?:\/\//.test(script.replace(/^\/\/.*$/gm, "")), "no host but the hub's");
  // the pacing is per POST: the hash and the storage both go through archivePost, nothing else posts to the archive
  assert.equal(script.match(/post\(BT_ARCHIVE/g).length, 1);
  assert.match(script, /async function archivePost\(calls\) \{\n\s*const wait = lastArchive \+ GAP_MS - Date\.now\(\);\n\s*if \(wait > 0\) await sleep\(wait\);\n\s*lastArchive = Date\.now\(\);\n\s*return post\(BT_ARCHIVE, calls\);/);
  assert.equal(script.match(/await archivePost\(calls\)/g).length, 2);
  // --head records that block's own hash (from the head node), never an empty one
  assert.match(script, /const headHash = at === head\.number \? head\.hash : await hashOf\(at\);/);
  assert.ok(!/[\u2013\u2014]/.test(script), "no en or em dash, even in a regex");
});
