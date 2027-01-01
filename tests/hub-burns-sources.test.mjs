// The burns page's server reads (joinswarm.ai/burns, Dec 17, 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Burns
// page"): the head entry's decode (lib/hub/burns.ts headKeys, headOf), the UTC day search (midnightGuess, midnightStep)
// and its loader (lib/hub/sources-burns-days.ts) under Next's stand-ins (tests/hub-node-hooks.mjs: every Data Cache
// lookup logged, answered from the test's store), the committed seeds, the pool tax by subnet (lib/hub/poolBurn.ts
// burnSinceBySubnet) and the alpha deltas.
//
// Fixture: burns-2026-12-17.json.gz (tests/hub-burns-live.test.mjs has its sources): the head read at block 9,744,748 as
// the archive answered it with the same block decoded by the research's own code; every pool at 9,744,725 with the
// research's pool tax path to it (1,007.220283338 TAO); the counters at the counter's start; the seed script's midnight
// search reads. fetch is a stand-in chain here: no test reads the network.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const stub = (globalThis.__hubStub ??= { lookups: [], store: new Map(), afters: [] });
register("./hub-node-hooks.mjs", import.meta.url);

// a clock the tests move on (the archive queue's pause, the retry delay), running with real time in between
const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;

const B = await import("../lib/hub/burns.ts");
const { KEY, MAP, netuidOf, subnetKey, alphaBurnedKey } = await import("../lib/hub/burnsLive.ts");
const { BURNS_SEED, BURNS_SEED_META } = await import("../lib/hub/burnsSeed.ts");
const { BURNS_DAY_SEED } = await import("../lib/hub/burnsDaySeed.ts");
/** The research's two days (2026-12-16 and 2026-12-17): the seed always starts with them; later refreshes add days. */
const RESEARCH = BURNS_DAY_SEED.slice(0, 2);
/** The seed's newest day: the stand-in chain starts there, so the loader tests read the days after any seed. */
const NEWEST = BURNS_DAY_SEED.at(-1);
const { burnSince, burnSinceBySubnet, pointOfRows } = await import("../lib/hub/poolBurn.ts");
const { POOL_TAX_START_META, POOL_TAX_START_POOLS } = await import("../lib/hub/poolTaxStart.ts");
const { NET_DAY_SEED } = await import("../lib/hub/netDaySeed.ts");
const { NET_PAUSE_MS, parseNetDaySeed } = await import("../lib/hub/supply.ts");
const { DAY_RETRY_MS } = await import("../lib/hub/sources.ts");
const { entryKey } = await import("./hub-node-stubs.mjs");
const { DAYS_CACHE, DAYS_CACHE_SHORT, burnsDaysOf, daysCache, daysWhole, getBurnsDays } = await import("../lib/hub/sources-burns-days.ts");
const { getBurnsHead, getPoolTaxBySubnet, headPoint } = await import("../lib/hub/sources-burns.ts");

const FX = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/burns-2026-12-17.json.gz", import.meta.url))).toString("utf8"));
const DASHES = /[\u2013\u2014]/;
const le = (v, bytes) => {
  let x = BigInt(v);
  let out = "0x";
  for (let i = 0; i < bytes; i++) {
    out += (x & 0xffn).toString(16).padStart(2, "0");
    x >>= 8n;
  }
  return out;
};

// ---------- a stand-in chain for the day loader: block times from the seed's newest day's first block (at its 00:00:00
// UTC) on, 12 s apart, two slots missed 2,564 blocks on (so a guess a day of blocks on lands 24 s late and the search
// needs a second turn). Dates and blocks below are relative to it, so a seed refresh moves the tests along.
const A = NEWEST.block;
const D17 = { block: A, ts: B.midnightOf(NEWEST.date) };
/** The date `n` days after the seed's newest. */
const dayAfter = (n) => { let d = NEWEST.date; for (let i = 0; i < n; i++) d = B.nextDate(d); return d; };
/** Slots skipped from a later block on (the past-head test), and the stand-in's head (blocks past it have no hash). */
const late = { from: Infinity, ms: 0 };
let headAt = Infinity;
const tsOf = (b) => D17.ts + (b - D17.block) * 12_000 + (b >= A + 2_564 ? 24_000 : 0) + (b >= late.from ? late.ms : 0);
const burnedAt = (b) => 2_000_000_000_000n + BigInt(b - A - 6_564) * 140_000_000n;
const issuedAt = (b) => 11_841_000_000_000_000n + BigInt(b - A - 6_564) * 500_000_000n;
const hashOf = (b) => `0x${b.toString(16).padStart(64, "0")}`;
const blockOfHash = (h) => parseInt(h.slice(2), 16);
/** Every POST to the stand-in: [host, method]. */
const posts = [];
/** What the archive does: "ok", "refuse" (-32004), "fail" (another error). */
let archive = "ok";
function valueAt(b, k) {
  const key = k.toLowerCase();
  if (key === KEY.number) return le(b, 4);
  if (key === KEY.now) return le(tsOf(b), 8);
  if (key === KEY.burned) return le(burnedAt(b), 8);
  if (key === KEY.thisBlock) return le(140_000_000, 8);
  if (key === KEY.issued) return le(issuedAt(b), 8);
  if (key === KEY.balances) return le(issuedAt(b) - burnedAt(b), 8);
  if (key === subnetKey(MAP.registeredAt, 7)) return le(1_000, 8);
  if (key === alphaBurnedKey(7).toLowerCase()) return le(5_000_000_000n + BigInt(b), 8);
  return null;
}
globalThis.fetch = async (url, init) => {
  const host = new URL(String(url)).hostname;
  const body = JSON.parse(init.body);
  const calls = Array.isArray(body) ? body : [body];
  const out = calls.map((c) => {
    posts.push([host, c.method]);
    const ok = (result) => ({ jsonrpc: "2.0", id: c.id, result });
    if (host !== "archive.chain.opentensor.ai") return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: "not the archive" } };
    if (archive === "refuse") return { jsonrpc: "2.0", id: c.id, error: { code: -32004, message: "historical budget" } };
    if (archive === "fail") return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: "busy" } };
    if (c.method === "chain_getBlockHash") return ok(c.params[0].map((b) => (b <= headAt ? hashOf(b) : null)));
    if (c.method === "chain_getHeader" && c.params.length === 0 && Number.isFinite(headAt)) return ok({ number: `0x${headAt.toString(16)}` });
    if (c.method === "state_queryStorageAt") {
      const b = blockOfHash(c.params[1]);
      return ok([{ block: c.params[1], changes: c.params[0].map((k) => [k, valueAt(b, k)]) }]);
    }
    return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded ${c.method}` } };
  });
  return new Response(JSON.stringify(Array.isArray(body) ? out : out[0]), { status: 200 });
};
const dayLookups = () => stub.lookups.filter((l) => l.key === "hub-burns-day-v1");

// ---------- the head entry

/** The head read at 9,744,748 as the archive answered it, and its netuids from the node's NetworksAdded keys. */
const HEAD_SET = { block: FX.head.hash, changes: FX.head.changes };
const HEAD_NETUIDS = FX.head.networksAdded.map(netuidOf).sort((a, b) => a - b);

test("the head decode at 9,744,748: 1,090.021740451 TAO burned, TotalIssuance less Balances is the counter, every pool as the research read it", () => {
  assert.equal(HEAD_NETUIDS.length, 140);
  assert.deepEqual(HEAD_SET.changes.map(([k]) => k), B.headKeys(HEAD_NETUIDS));
  const h = B.headOf(HEAD_SET, HEAD_NETUIDS, (n) => ({ name: `SN${n}`, logoV: "" }));
  const net = FX.head.research.net;
  assert.equal(h.block, 9_744_748);
  assert.equal(h.ts, Number(net["Timestamp.Now"]));
  assert.equal(h.burned, "1090021740451");
  assert.equal(B.taoOf(h.burned), 1090.021740451);
  assert.equal(h.burned, net["SubtensorModule.TotalTaoBurned"]);
  assert.equal(h.thisBlock, net["SubtensorModule.TaoBurnedThisBlock"]);
  assert.equal(h.recycled, "0");
  assert.equal(h.mode, "Burn");
  assert.equal(h.bps, 1800);
  assert.equal(h.issued, net["SubtensorModule.TotalIssuance"]);
  assert.equal(h.balances, net["Balances.TotalIssuance"]);
  assert.equal(h.gap, "0");
  assert.equal(B.issuanceCheck(h), 0n);
  assert.equal(BigInt(h.issued) - BigInt(h.balances), BigInt(h.burned));
  const research = new Map(FX.head.research.subnets.map((s) => [s.netuid, s]));
  for (const [n, reg, tao, alphaIn, alphaBurned] of h.subnets) {
    const r = research.get(n);
    assert.ok(r, `SN${n}`);
    assert.equal(tao, r.SubnetTAO, `SN${n} SubnetTAO`);
    assert.equal(alphaIn, r.SubnetAlphaIn, `SN${n} SubnetAlphaIn`);
    assert.equal(alphaBurned, r.AlphaBurned, `SN${n} AlphaBurned`);
    assert.equal(reg === null ? null : String(reg), n === 0 ? null : r.NetworkRegisteredAt, `SN${n} NetworkRegisteredAt`);
  }
  // the committed head seed is this read, with the identities' names
  assert.deepEqual({ ...BURNS_SEED, subnets: BURNS_SEED.subnets.map((s) => s.slice(0, 5)) }, { ...h, subnets: h.subnets.map((s) => s.slice(0, 5)) });
  assert.equal(BURNS_SEED_META.block, 9_744_748);
  assert.equal(BURNS_SEED_META.hash, FX.head.hash);
  for (const s of BURNS_SEED.subnets) assert.ok(s[5] && !DASHES.test(s[5]) && /^[0-9a-z]*$/.test(s[6]), `SN${s[0]}: ${s[5]} ${s[6]}`);
  // a missing counter is no head at all
  assert.throws(() => B.headOf({ block: "0x1", changes: HEAD_SET.changes.filter(([k]) => k !== KEY.burned) }, HEAD_NETUIDS, () => ({ name: "", logoV: "" })), /a counter is missing/);
});

test("the head entry: one lookup, hub-burns-head-v3, answered from the Data Cache; the seed when there is none", async () => {
  stub.lookups.length = 0;
  stub.store.set(entryKey(["hub-burns-head-v3"], []), BURNS_SEED);
  const a = await getBurnsHead();
  assert.equal(a.from, "entry");
  assert.equal(a.head.block, 9_744_748);
  assert.deepEqual(stub.lookups.map((l) => [l.key, l.options.revalidate]), [["hub-burns-head-v3", 86400]]);
  assert.equal(posts.length, 0, "no read");
  stub.store.clear();
});

// ---------- the UTC days

test("the midnight search: the seed script's reads find 9,738,436 for 2026-12-17 and 9,731,239 for 2026-12-16", () => {
  const byDate = new Map();
  for (const p of FX.probes) byDate.set(p.date, [...(byDate.get(p.date) ?? []), p]);
  const found = {};
  for (const [date, steps] of byDate) {
    const midnight = B.midnightOf(date);
    let block = B.midnightGuess(midnight, steps[0].from);
    for (const s of steps) {
      assert.equal(s.block, block, `${date} turn ${s.turn}`);
      const step = B.midnightStep(midnight, s.block, s.tsBefore, s.ts);
      if (step.found) found[date] = s.block;
      else block = step.next;
    }
    assert.ok(steps.length <= B.MIDNIGHT_TURNS);
  }
  assert.deepEqual(found, { "2026-12-16": 9_731_239, "2026-12-17": 9_738_436 });
  // 2026-12-17 from the counter start: one read
  assert.equal(B.midnightGuess(B.midnightOf("2026-12-17"), B.COUNTER_START), 9_738_436);
  // a block exactly at midnight is the day's; the one before it is not
  const m = B.midnightOf("2026-12-17");
  assert.deepEqual(B.midnightStep(m, 10, m - 12_000, m), { found: true });
  assert.deepEqual(B.midnightStep(m, 10, m - 24_000, m - 12_000), { found: false, next: 11 });
  assert.deepEqual(B.midnightStep(m, 10, m + 12_000, m + 24_000), { found: false, next: 8 });
  // the block before exactly at midnight is the day's own first block: step back to it
  assert.deepEqual(B.midnightStep(m, 10, m, m + 12_000), { found: false, next: 9 });
  // a guess past the chain's head steps to the head (chain_getHeader's hex number), only when it is under the guess
  assert.equal(B.pastHeadStep(100, { number: "0x5f" }), 95);
  assert.equal(B.pastHeadStep(95, { number: "0x5f" }), null);
  assert.equal(B.pastHeadStep(100, { number: 95 }), null);
  assert.equal(B.pastHeadStep(100, null), null);
  assert.equal(B.pastHeadStep(100, { number: "0x" }), null);
  assert.equal(B.pastHeadStep(100, { number: "0x0" }), null);
  // a guess from a later block counts back
  assert.equal(B.midnightGuess(m, { block: 9_738_436 + 100, ts: m + 1_200_000 }), 9_738_436);
});

test("the committed day seed: the research's reads at 9,738,436, each day's first block, the counters before it", () => {
  assert.deepEqual(RESEARCH.map((e) => [e.date, e.block]), [["2026-12-16", 9_731_239], ["2026-12-17", 9_738_436]]);
  // every later day follows the one before it, its counters at or above the day before's
  for (let i = 1; i < BURNS_DAY_SEED.length; i++) {
    const [p, e] = [BURNS_DAY_SEED[i - 1], BURNS_DAY_SEED[i]];
    assert.equal(e.date, B.nextDate(p.date), `${e.date} follows ${p.date}`);
    assert.ok(e.block > p.block && e.block - p.block <= 7_200, `${e.date}: ${e.block - p.block} blocks after ${p.date}`);
    if (i > 1) {
      assert.equal(BigInt(e.burned) - BigInt(e.burnedBefore), BigInt(e.thisBlock), `${e.date}: the block's burn`);
      assert.ok(BigInt(e.burnedBefore) >= BigInt(p.burned), `${e.date}: TotalTaoBurned never falls`);
    }
  }
  const s = FX.startReads["9738436"];
  const d17 = BURNS_DAY_SEED[1];
  assert.equal(d17.hash, s.hash);
  assert.equal(d17.ts, Number(s["Timestamp.Now"]));
  assert.equal(d17.burned, s["SubtensorModule.TotalTaoBurned"]);
  assert.equal(d17.thisBlock, s["SubtensorModule.TaoBurnedThisBlock"]);
  assert.equal(d17.issued, s["SubtensorModule.TotalIssuance"]);
  assert.equal(d17.balances, s["Balances.TotalIssuance"]);
  assert.equal(BigInt(d17.burned) - BigInt(d17.burnedBefore), BigInt(d17.thisBlock));
  assert.equal(d17.burnedBefore, "139407363758");
  assert.equal(BigInt(d17.issued) - BigInt(d17.issuedBefore), 500_000_000n);
  for (const e of BURNS_DAY_SEED) {
    const m = B.midnightOf(e.date);
    assert.ok(e.tsBefore < m && e.ts >= m, `${e.date}: ${e.block} is the first block`);
    assert.ok(e.alpha.length >= 100, `${e.date}: ${e.alpha.length} subnets`);
    assert.ok(e.alpha.every(([n, reg, v]) => n >= 0 && n <= 160 && (reg === null || reg >= 0) && /^\d+$/.test(v)));
  }
  // 2026-12-16 is before runtime 508: no counter, kept for its AlphaBurned
  assert.equal(BURNS_DAY_SEED[0].burned, null);
  assert.equal(BURNS_DAY_SEED[0].burnedBefore, null);
  assert.equal(B.rowOfEntry(BURNS_DAY_SEED[0]), null);
  // the rows the page and the route hand out: the counter start, then 2026-12-17's (then one a later day)
  assert.equal(burnsDaysOf(BURNS_DAY_SEED).rows.length, BURNS_DAY_SEED.length);
  const days = burnsDaysOf(RESEARCH);
  assert.deepEqual(days.rows, [
    ["2026-12-16", 9_737_441, 1_797_453_660_000, "0", "11837650058664507"],
    ["2026-12-17", 9_738_436, 1_797_465_600_000, "139407363758", "11838147558664507"],
  ]);
  assert.deepEqual(Object.keys(days.alpha), ["2026-12-16", "2026-12-17"]);
});

test("the day loader: the seed's days with no lookup, a refused read and a held-back one never kept, then the day read", async () => {
  const D18 = B.midnightOf(dayAfter(1));
  const SEED_ROWS = BURNS_DAY_SEED.length;
  stub.lookups.length = 0;
  // to the seed's newest day: the seed answers, nothing looked up or read
  const seedOnly = await getBurnsDays(D18 - 1);
  // every day there is has its row; an hour later the next one is missing, and so is any taken out between two
  assert.equal(daysWhole(seedOnly, D18 - 1), true);
  assert.equal(daysWhole(seedOnly, D18 + 3_600_000), false);
  assert.equal(daysWhole({ rows: seedOnly.rows.filter((_, i) => i !== 1) }, D18 - 1), seedOnly.rows.length < 2);
  assert.equal(seedOnly.rows.length, SEED_ROWS);
  assert.equal(dayLookups().length, 0);
  assert.equal(posts.length, 0);
  // the next day with the archive refusing (-32004): looked up, read once, refused, nothing kept
  archive = "refuse";
  const refused = await getBurnsDays(D18 + 3_600_000, 5_000);
  assert.equal(refused.rows.length, SEED_ROWS);
  assert.deepEqual(dayLookups().map((l) => l.args), [[dayAfter(1)]]);
  assert.equal(posts.length, 1, "the first call of the first turn");
  // right after: the queue holds new reads back (Deferred) for NET_PAUSE_MS, so no POST, and nothing kept either: the
  // date is looked up again on every render (a Data Cache hit would answer it), with no retry delay of its own
  archive = "ok";
  const held = await getBurnsDays(D18 + 3_600_000, 5_000);
  assert.equal(held.rows.length, SEED_ROWS);
  assert.equal(dayLookups().length, 2);
  assert.equal(posts.length, 1, "no read while the archive's pause lasts");
  // after the pause: the search, two turns (the guess lands 24 s late), each the block before and the block
  offset += NET_PAUSE_MS + 1_000;
  const got = await getBurnsDays(D18 + 3_600_000, 10_000);
  const first = A + 7_198;
  assert.ok(tsOf(first - 1) < D18 && tsOf(first) >= D18, "the stand-in's first block of the next day");
  assert.deepEqual(got.rows.at(-1), [dayAfter(1), first, tsOf(first), String(burnedAt(first - 1)), String(issuedAt(first - 1))]);
  assert.equal(dayLookups().length, 3);
  const turns = posts.slice(1);
  assert.deepEqual(turns.map((p) => p[1]), ["chain_getBlockHash", "state_queryStorageAt", "state_queryStorageAt", "chain_getBlockHash", "state_queryStorageAt", "state_queryStorageAt"]);
  assert.ok(posts.every(([h]) => h === "archive.chain.opentensor.ai"), "the day reads go to the archive only");
  // the newest 2 dates' alpha: the seed's newest day's and the next day's (SN7 the stand-in's one subnet)
  assert.deepEqual(Object.keys(got.alpha), [NEWEST.date, dayAfter(1)]);
  assert.deepEqual(got.alpha[dayAfter(1)], [[7, 1000, String(5_000_000_000n + BigInt(first))]]);
  // kept: the next render neither looks it up nor reads it
  const again = await getBurnsDays(D18 + 3_600_000);
  assert.deepEqual(again.rows, got.rows);
  assert.equal(dayLookups().length, 3);
  assert.equal(posts.length, 7);
});

test("the day loader: a Data Cache hit answers with no read; a failed read waits DAY_RETRY_MS before the next try", async () => {
  const D19 = B.midnightOf(dayAfter(2));
  const entry = { date: dayAfter(2), block: A + 14_398, ts: D19, hash: hashOf(A + 14_398), burned: "3000", thisBlock: "1", issued: "5000", balances: "2000", tsBefore: D19 - 12_000, burnedBefore: "2999", issuedBefore: "4999", alpha: [] };
  stub.store.set(entryKey(["hub-burns-day-v1"], [dayAfter(2)]), entry);
  const before = posts.length;
  const hit = await getBurnsDays(D19 + 60_000);
  assert.deepEqual(hit.rows.at(-1), [dayAfter(2), A + 14_398, D19, "2999", "4999"]);
  assert.equal(posts.length, before);
  // the day after: the archive fails (not a refusal): no row, and no new lookup until DAY_RETRY_MS has passed
  const D20 = B.midnightOf(dayAfter(3));
  archive = "fail";
  offset += 120_000;
  const looked = dayLookups().length;
  const failed = await getBurnsDays(D20 + 60_000);
  assert.equal(failed.rows.at(-1)[0], dayAfter(2));
  assert.equal(dayLookups().length, looked + 1);
  await getBurnsDays(D20 + 60_000);
  assert.equal(dayLookups().length, looked + 1, "waiting out DAY_RETRY_MS");
  offset += DAY_RETRY_MS + 1_000;
  archive = "ok";
  const later = await getBurnsDays(D20 + 60_000, 10_000);
  assert.equal(dayLookups().length, looked + 2);
  assert.equal(later.rows.at(-1)[0], dayAfter(3));
  // the route's rows hold no dash and no "n/a"
  assert.ok(!/[\u2013\u2014]|n\/a/.test(JSON.stringify(later)));
});

test("the day loader: a guess past the chain's head steps back to it in the same turn; a day not made yet is not kept", async () => {
  // ten slots skipped since 2026-12-20's first block: the 12 s guess for 2026-12-21 is ten blocks late, and a minute
  // after midnight the head is five blocks past it (Dec 18 review: the read failed, and the day waited DAY_RETRY_MS)
  const D21 = B.midnightOf(dayAfter(4));
  const d20 = A + 21_598;
  assert.equal(tsOf(d20), B.midnightOf(dayAfter(3)), "the stand-in's first block three days after the seed");
  late.from = A + 26_564;
  late.ms = 120_000;
  const first = A + 28_788;
  assert.ok(tsOf(first - 1) < D21 && tsOf(first) === D21);
  headAt = first + 5;
  offset += 10 * 60_000;
  const before = posts.length;
  const got = await getBurnsDays(D21 + 60_000, 10_000);
  assert.deepEqual(got.rows.at(-1).slice(0, 3), [dayAfter(4), first, D21]);
  assert.deepEqual(posts.slice(before).map((p) => p[1]), [
    "chain_getBlockHash", "chain_getHeader",
    "chain_getBlockHash", "state_queryStorageAt", "state_queryStorageAt",
    "chain_getBlockHash", "state_queryStorageAt", "state_queryStorageAt",
  ]);
  // 2026-12-22 asked while the head is still before its midnight: the step past the head fails, nothing kept, and the
  // day is read once the chain has it (after DAY_RETRY_MS)
  const D22 = B.midnightOf(dayAfter(5));
  const first22 = first + 7_200;
  assert.equal(tsOf(first22), D22);
  headAt = first22 - 4;
  offset += 10 * 60_000;
  const at = posts.length;
  const early = await getBurnsDays(D22 + 60_000, 10_000);
  assert.equal(early.rows.at(-1)[0], dayAfter(4));
  assert.deepEqual(posts.slice(at).map((p) => p[1]), ["chain_getBlockHash", "chain_getHeader", "chain_getBlockHash", "state_queryStorageAt", "state_queryStorageAt"]);
  assert.equal(daysCache(early, D22 + 60_000), DAYS_CACHE_SHORT, "an answer without today: 30 s at the CDN");
  headAt = Infinity;
  offset += DAY_RETRY_MS + 1_000;
  const later = await getBurnsDays(D22 + 60_000, 10_000);
  assert.deepEqual(later.rows.at(-1).slice(0, 2), [dayAfter(5), first22]);
  assert.equal(daysCache(later, D22 + 60_000), DAYS_CACHE);
  late.from = Infinity;
  late.ms = 0;
});

test("the days route's CDN cache: an hour once the rows reach today's UTC date, 30 s before; the newest two days in a row keep their alpha", () => {
  assert.equal(DAYS_CACHE, "public, s-maxage=3600, stale-while-revalidate=86400");
  assert.equal(DAYS_CACHE_SHORT, "public, s-maxage=30");
  const days = burnsDaysOf(RESEARCH);
  const D17 = B.midnightOf("2026-12-17");
  assert.equal(daysCache(days, D17 + 3_600_000), DAYS_CACHE);
  assert.equal(daysCache(days, D17 + 86_400_000 + 30_000), DAYS_CACHE_SHORT, "30 s after the next midnight");
  assert.equal(daysCache({ rows: [] }, D17), DAYS_CACHE_SHORT);
  // the alpha handed out: the newest date's, and the newest two dates in a row (the Alpha panel's full day), even when
  // a day is missing between them (Dec 18 review: the newest two dates with alpha, apart, gave the panel no full day)
  const [e16, e17] = BURNS_DAY_SEED;
  const shift = (e, date, days) => ({ ...e, date, block: e.block + 7_200 * days, ts: e.ts + 86_400_000 * days, tsBefore: e.tsBefore + 86_400_000 * days });
  const gap = burnsDaysOf([e16, e17, shift(e17, "2026-12-19", 2)]);
  assert.deepEqual(Object.keys(gap.alpha), ["2026-12-16", "2026-12-17", "2026-12-19"]);
  assert.equal(B.newestAlphaDay(gap.alpha), "2026-12-16");
  const row = burnsDaysOf([e16, e17, shift(e17, "2026-12-18", 1)]);
  assert.deepEqual(Object.keys(row.alpha), ["2026-12-17", "2026-12-18"]);
  assert.deepEqual(Object.keys(burnsDaysOf([e17]).alpha), ["2026-12-17"]);
  assert.deepEqual(Object.keys(burnsDaysOf([]).alpha), []);
});

test("alpha valued at the head's pool price: SN28's 60,098.052430703 α on 2026-12-16 is 1,032.618115619 τ at 9,744,748", () => {
  const h = B.headOf(HEAD_SET, HEAD_NETUIDS, (n) => ({ name: `SN${n}`, logoV: "" }));
  const s28 = h.subnets.find((s) => s[0] === 28);
  assert.deepEqual([s28[2], s28[3]], ["21954698218759", "1277756592387318"], "SubnetTAO and SubnetAlphaIn at the head");
  // α × SubnetTAO / SubnetAlphaIn (0.017182 τ an α), not the other way round
  assert.equal(B.alphaInTao(60_098_052_430_703n, BigInt(s28[2]), BigInt(s28[3])), 1032.618115619);
  assert.equal(B.alphaInTao(1n, 0n, 5n), null);
  assert.equal(B.alphaInTao(1n, 5n, 0n), null);
  const a = B.alphaDay(burnsDaysOf(RESEARCH), h);
  assert.equal(a.date, "2026-12-16");
  assert.deepEqual(a.rows[0], { netuid: 28, name: "SN28", logoV: "", alpha: 60098.052430703, tao: 1032.618115619 });
  assert.equal(a.subnets, 86);
  assert.ok(Math.abs(a.tao - 2114.912191545) < 1e-6, `${a.tao}`);
});

test("the pool tax's first block: 9,737,501 at Dec 16, 20:53:00 UTC, the block after the committed start pools (12 s before it)", () => {
  assert.deepEqual({ ...B.POOL_TAX_FIRST }, { block: POOL_TAX_START_META.block + 1, ts: POOL_TAX_START_META.ts + 12_000 });
  assert.equal(new Date(B.POOL_TAX_FIRST.ts).toISOString(), "2026-12-16T20:53:00.000Z");
  const h = B.headOf(HEAD_SET, HEAD_NETUIDS, (n) => ({ name: `SN${n}`, logoV: "" }));
  assert.equal(B.poolTaxFacts(h).firstBlock, B.POOL_TAX_FIRST.block);
  assert.equal(B.stamp(B.POOL_TAX_FIRST.ts), "Dec 16, 3:53 PM ET");
});

// ---------- the pool tax by subnet

/** Every pool at 9,744,725 as the archive answered it: [netuid, NetworkRegisteredAt, SubnetTAO]. */
function pools725() {
  const v = FX.pools725.values;
  const rows = [];
  FX.netuids.forEach((n, i) => {
    const tao = v[2 + 2 * i];
    const reg = v[3 + 2 * i];
    if (tao === null) return;
    rows.push([n, reg === null ? null : Number(BigInt(le0(reg))), String(BigInt(le0(tao)))]);
  });
  return rows;
}
function le0(hex) {
  let x = 0n;
  for (let i = hex.length - 2; i >= 2; i -= 2) x = (x << 8n) | BigInt(parseInt(hex.slice(i, i + 2), 16));
  return x;
}

test("burnSinceBySubnet sums to burnSince: 1,007.220283338 TAO to 9,744,725, each subnet as the research's path", () => {
  const start = pointOfRows(POOL_TAX_START_META.block, POOL_TAX_START_META.ts, POOL_TAX_START_POOLS);
  const head = pointOfRows(FX.pools725.block, FX.pools725.ts, pools725());
  const days = parseNetDaySeed(NET_DAY_SEED).days;
  assert.deepEqual(FX.pools725.path.map((p) => p.block), [start.block, 9_741_600, head.block]);
  const since = burnSince(start, days, head);
  assert.equal(since.rao, BigInt(FX.pools725.totalTax));
  assert.equal(B.taoOf(since.rao), 1007.220283338);
  const by = burnSinceBySubnet(start, days, head);
  let sum = 0n;
  for (const v of by.values()) sum += v;
  assert.equal(sum, since.rao);
  for (const [n, rao] of Object.entries(FX.pools725.all)) assert.equal(by.get(Number(n)) ?? 0n, BigInt(rao), `SN${n}`);
  assert.ok(!by.has(0), "root is never taxed");
  assert.deepEqual(burnSinceBySubnet(head, days, start), new Map());
});

test("getPoolTaxBySubnet at the head seed: the hub's day blocks, no read, the sum by subnet, largest first", async () => {
  const before = posts.length;
  stub.lookups.length = 0;
  const tax = await getPoolTaxBySubnet(BURNS_SEED);
  assert.equal(posts.length, before, "the day block it needs is in the seed");
  assert.deepEqual(stub.lookups, []);
  assert.equal(tax.dayBlocks, 1);
  assert.deepEqual(tax.from, { block: POOL_TAX_START_META.block, ts: POOL_TAX_START_META.ts });
  assert.deepEqual(tax.to, { block: BURNS_SEED.block, ts: BURNS_SEED.ts });
  const start = pointOfRows(POOL_TAX_START_META.block, POOL_TAX_START_META.ts, POOL_TAX_START_POOLS);
  const want = burnSince(start, parseNetDaySeed(NET_DAY_SEED).days, headPoint(BURNS_SEED));
  assert.equal(tax.total, String(want.rao));
  assert.equal(tax.by.reduce((a, [, r]) => a + BigInt(r), 0n), want.rao);
  for (let i = 1; i < tax.by.length; i++) assert.ok(BigInt(tax.by[i - 1][1]) >= BigInt(tax.by[i][1]));
  // the page's rows: every non-root subnet, ranked by its tax since the start
  const rows = B.subnetRows(BURNS_SEED, tax);
  assert.equal(rows.length, BURNS_SEED.subnets.length - 1);
  assert.deepEqual(rows.slice(0, 3).map((r) => r.netuid), tax.by.slice(0, 3).map(([n]) => n));
  assert.deepEqual(rows.slice(0, 3).map((r) => r.netuid), [64, 51, 4]);
  // and the split of the counter: the tax is most of it
  const split = B.sources(BigInt(BURNS_SEED.burned), BigInt(tax.total), BURNS_SEED.block);
  assert.ok(split.taxShare > 0.9 && split.taxShare < 1, `${split.taxShare}`);
});

// ---------- alpha burned

test("alpha deltas: growth only, a netuid registered again in between or missing at the start left out", () => {
  const start = [[1, 100, "1000"], [2, 200, "5000"], [3, 300, "7000"], [4, null, "10"]];
  const end = [[1, 100, "1500"], [2, 9_000_000, "6000"], [3, 300, "6000"], [4, null, "10"], [5, 9_100_000, "99"]];
  assert.deepEqual(B.alphaDeltas(start, end), new Map([[1, 500n]]));
  // the research's days: 2026-12-16 is the newest full day, every delta positive, none re-registered
  const days = burnsDaysOf(RESEARCH);
  assert.equal(B.newestAlphaDay(days.alpha), "2026-12-16");
  const d = B.alphaDeltas(days.alpha["2026-12-16"], days.alpha["2026-12-17"]);
  assert.ok(d.size >= 50, `${d.size} subnets burned alpha`);
  const reg16 = new Map(days.alpha["2026-12-16"].map((r) => [r[0], r[1]]));
  for (const [n, v] of d) {
    assert.ok(v > 0n);
    assert.equal(days.alpha["2026-12-17"].find((r) => r[0] === n)[1], reg16.get(n), `SN${n}`);
  }
  const panel = B.alphaDay(days, BURNS_SEED);
  assert.equal(panel.date, "2026-12-16");
  assert.equal(panel.subnets, d.size);
  assert.ok(panel.tao > 0 && panel.rows.every((r) => r.alpha > 0));
  for (let i = 1; i < panel.rows.length; i++) assert.ok((panel.rows[i - 1].tao ?? -1) >= (panel.rows[i].tao ?? -1));
  // today so far at the head: 2026-12-17's row to the head's own AlphaBurned
  const now = B.alphaToday(days, "2026-12-17", B.headAlphaRows(BURNS_SEED), BURNS_SEED);
  assert.ok(now && now.subnets > 0 && now.tao > 0);
  assert.equal(B.alphaToday(days, "2026-12-18", B.headAlphaRows(BURNS_SEED), BURNS_SEED), null);
  // a pool without TAO or alpha has no price: no TAO value
  assert.equal(B.alphaInTao(10n, 0n, 5n), null);
  assert.equal(B.alphaInTao(10n, 5n, 0n), null);
});
