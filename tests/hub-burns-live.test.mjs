// The burns page's live chain read (joinswarm.ai/burns, Dec 17, 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026:
// Burns page"): lib/hub/burnsLive.ts (the keys, the decoder, the pool tax of the next block, the display rule) and the
// page's numbers in lib/hub/burns.ts (the rate window, Today, UTC, the day bars, the milestone).
//
// Fixture: burns-2026-12-17.json.gz, read from Bittensor finney (runtime 508) with plain JSON-RPC on Dec 17, 2026: the
// 701 keys of liveKeys(netuids, "exact") at blocks 9,744,688 to 9,744,692 from the archive (paced 20 s apart), and for
// each next block (9,744,689 to 9,744,693) its TotalTaoBurned, TaoBurnedThisBlock and the sum of its PoolLiquidityTaxed
// events (the research's live run, lite.chain.opentensor.ai); the head-only and pools subscriptions' blocks
// (entrypoint-finney.opentensor.ai); the counters at the counter's start (start-reads). Built by this stage's
// scratch fixture.mjs from those recorded reads, no chain read of its own.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Twox128, Twox64Concat, u16 } from "@polkadot-api/substrate-bindings";
import {
  ALPHA_BURNED,
  BURNS_HTTP,
  BURNS_WSS,
  LIVE_WSS,
  liveNode,
  KEY,
  LIVE_KEYS,
  MAP,
  alphaBurnedKey,
  emissionKeys,
  intLE,
  liveKeys,
  matchedBurns,
  mergeStorage,
  monotone,
  nextBlockTax,
  nextShown,
  readEmissions,
  readLive,
  removalMode,
  spanTax,
  splitBlock,
  storageOfMessage,
  subnetKey,
  subscribeBody,
  taxFractionQ64,
  twox64Concat16,
  uintLE,
} from "../lib/hub/burnsLive.ts";
import {
  BLOCKS_A_DAY,
  COUNTER_START,
  DAY_LATE_MS,
  blocksSinceStart,
  dayBars,
  etaText,
  heroParts,
  milestone,
  rateWindow,
  sinceStart,
  sources,
  today,
  windowLabel,
} from "../lib/hub/burns.ts";
import { poolTaxFractionQ64, poolTaxRao } from "../lib/hub/subnetFlows.ts";

const FX = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/burns-2026-12-17.json.gz", import.meta.url))).toString("utf8"));
const hex = (u8) => `0x${Buffer.from(u8).toString("hex")}`;
const twox = (pallet, item) => hex(Twox128(new TextEncoder().encode(pallet))) + hex(Twox128(new TextEncoder().encode(item))).slice(2);
const abs = (x) => (x < 0n ? -x : x);
const DASHES = /[\u2013\u2014]/;

/** The exact snapshot at block b as the node answered it: a StorageSet in liveKeys(netuids, "exact") order. */
function exactSet(b) {
  const keys = liveKeys(FX.netuids, "exact");
  const at = FX.exact[String(b)];
  assert.equal(at.values.length, keys.length, `${b}: one value a key`);
  return { block: at.hash, changes: keys.map((k, i) => [k, at.values[i]]) };
}

test("every storage key is twox128(pallet) ++ twox128(item), the maps' keys by their hashers", () => {
  const items = {
    number: ["System", "Number"],
    now: ["Timestamp", "Now"],
    burned: ["SubtensorModule", "TotalTaoBurned"],
    thisBlock: ["SubtensorModule", "TaoBurnedThisBlock"],
    lastBlock: ["SubtensorModule", "TaoBurnedLastBlock"],
    recycled: ["SubtensorModule", "TotalTaoRecycled"],
    mode: ["SubtensorModule", "RemovalMode"],
    bps: ["SubtensorModule", "PoolLiquidityTaxBps"],
    issued: ["SubtensorModule", "TotalIssuance"],
    balances: ["Balances", "TotalIssuance"],
    gap: ["SubtensorModule", "IssuanceAccountingGap"],
  };
  assert.deepEqual(Object.keys(KEY).sort(), Object.keys(items).sort());
  for (const [k, [p, i]] of Object.entries(items)) assert.equal(KEY[k], twox(p, i), `${p}.${i}`);
  const maps = {
    subnetTao: "SubnetTAO",
    alphaIn: "SubnetAlphaIn",
    taoInEmission: "SubnetTaoInEmission",
    alphaInEmission: "SubnetAlphaInEmission",
    excessTao: "SubnetExcessTao",
    networksAdded: "NetworksAdded",
    registeredAt: "NetworkRegisteredAt",
  };
  assert.deepEqual(Object.keys(MAP).sort(), Object.keys(maps).sort());
  for (const [k, item] of Object.entries(maps)) assert.equal(MAP[k], twox("SubtensorModule", item), item);
  assert.equal(ALPHA_BURNED, twox("AlphaAssets", "AlphaBurned"));
  // Identity maps: the netuid as u16 little endian; AlphaBurned: Twox64Concat of the same two bytes
  for (let n = 0; n <= 160; n++) {
    assert.equal(subnetKey(MAP.subnetTao, n), MAP.subnetTao + hex(u16.enc(n)).slice(2));
    assert.equal(`0x${twox64Concat16(n)}`, hex(Twox64Concat(u16.enc(n))), `twox64Concat(${n})`);
    assert.equal(alphaBurnedKey(n), ALPHA_BURNED + hex(Twox64Concat(u16.enc(n))).slice(2));
  }
  // the head node's own key listing: every NetworksAdded key is the prefix and a netuid's two bytes
  assert.ok(FX.head.networksAdded.length >= 100);
  for (const k of FX.head.networksAdded) assert.match(k, new RegExp(`^${MAP.networksAdded}[0-9a-f]{4}$`));
  // the socket's keys, in order, and the two hosts (lib/hub/chain.ts's, the hub's allowed data hosts)
  assert.deepEqual(LIVE_KEYS, [KEY.number, KEY.now, KEY.burned, KEY.thisBlock, KEY.bps, KEY.issued, KEY.recycled, KEY.mode]);
  assert.deepEqual(liveKeys([0, 1, 2], "head"), LIVE_KEYS);
  assert.deepEqual(liveKeys([0, 1, 2], "pools"), [KEY.number, KEY.now, KEY.bps, subnetKey(MAP.subnetTao, 1), subnetKey(MAP.subnetTao, 2)]);
  assert.equal(liveKeys(FX.netuids, "exact").length, 701);
  assert.equal(BURNS_WSS, "wss://entrypoint-finney.opentensor.ai:443");
  // a line that is refused, lost or gone quiet is tried at the other node, and at the first one again after that
  assert.deepEqual([0, 1, 2, 3].map(liveNode), [BURNS_WSS, LIVE_WSS[1], BURNS_WSS, LIVE_WSS[1]]);
  for (const f of ["burns/_components/burnsStore.ts", "gamma/_components/useLiveBlock.ts", "whales/_components/tapeStore.ts"]) {
    const src = readFileSync(new URL(`../app/(swarm)/swarm/${f}`, import.meta.url), "utf8");
    assert.match(src, /new WebSocket\(liveNode\((tries|retries)\)\)/, f);
    assert.match(src, /setTimeout\((again|lostSocket), QUIET_MS\)/, f);
  }
  assert.equal(BURNS_HTTP, "https://lite.chain.opentensor.ai:443");
  assert.deepEqual(JSON.parse(subscribeBody(7)), { jsonrpc: "2.0", id: 7, method: "state_subscribeStorage", params: [LIVE_KEYS] });
});

test("value decoding: little endian, the gap signed, RemovalMode's enum, absent is null", () => {
  assert.equal(uintLE("0x30b19400"), 9744688n);
  assert.equal(uintLE("0x0z"), null);
  assert.equal(uintLE(null), null);
  assert.equal(intLE(`0x${"ff".repeat(16)}`), -1n);
  assert.equal(intLE(`0x01${"00".repeat(15)}`), 1n);
  assert.equal(intLE(`0x${"00".repeat(16)}`), 0n);
  assert.equal(removalMode("0x00"), "Burn");
  assert.equal(removalMode("0x01"), "Recycle");
  assert.equal(removalMode("0x02"), null);
});

test("readLive: the recorded blocks decode to the research's counters, every pool in", () => {
  for (const r of FX.live) {
    const read = readLive([exactSet(r.block - 1)], FX.netuids);
    assert.ok(read);
    assert.equal(read.number, r.block - 1);
    assert.equal(read.bps, 1800);
    assert.equal(read.pools.length, 139, "every non-root pool");
    assert.ok(read.pools.every((p) => p.alpha !== null && p.tao > 0n));
    // the next block's counter less this one's is the next block's own burn
    const next = FX.exact[String(r.block)] ? readLive([exactSet(r.block)], FX.netuids) : null;
    if (next) {
      assert.equal(next.burned, BigInt(r.burned), `${r.block} TotalTaoBurned`);
      assert.equal(next.thisBlock, BigInt(r.thisBlock), `${r.block} TaoBurnedThisBlock`);
      assert.equal(next.burned - read.burned, next.thisBlock, `${r.block}: the step is TaoBurnedThisBlock`);
      assert.equal(next.ts - read.ts, 12_000);
    }
  }
  // the counter step on the subscriptions' blocks too: each block's rise is its own TaoBurnedThisBlock
  for (const seen of [FX.wss.head, FX.wss.pools]) {
    for (let i = 1; i < seen.length; i++) {
      if (seen[i].number !== seen[i - 1].number + 1) continue;
      assert.equal(BigInt(seen[i].burned) - BigInt(seen[i - 1].burned), BigInt(seen[i].thisBlock), `${seen[i].number}`);
    }
  }
  // no number or no time: not a read
  assert.equal(readLive([{ block: "0x", changes: [[KEY.burned, "0x01"]] }]), null);
  assert.equal(readLive(null), null);
  assert.equal(readLive([{ block: "0x", changes: "x" }]), null);
  // a subscription's later message changes a few keys: merged onto the last, it decodes as a whole
  const first = { block: "0xa", changes: [[KEY.number, "0x01000000"], [KEY.now, "0x0100000000000000"], [KEY.burned, "0x0a00000000000000"], [KEY.mode, null]] };
  const later = { block: "0xb", changes: [[KEY.number, "0x02000000"], [KEY.burned, "0x0b00000000000000"]] };
  const merged = mergeStorage(mergeStorage(null, first), later);
  const r = readLive([later], [], merged);
  assert.deepEqual([r.hash, r.number, r.ts, r.burned, r.mode], ["0xb", 2, 1, 11n, "Burn"]);
  // the socket's notification is a StorageSet; anything else is not
  assert.deepEqual(storageOfMessage({ method: "state_storage", params: { result: later } }), later);
  assert.equal(storageOfMessage({ id: 1, result: "x" }), null);
});

test("the tax fraction is the runtime's: 1,392,988,409,289 at 1,800 bps, the same as the hub's", () => {
  assert.equal(taxFractionQ64(1800), 1_392_988_409_289n);
  for (const bps of [0, 1, 100, 1800, 2500, 5000]) assert.equal(taxFractionQ64(bps), poolTaxFractionQ64(bps), `${bps} bps`);
});

test("nextBlockTax: the snapshot before a block gives that block's PoolLiquidityTaxed sum to the rao", () => {
  assert.equal(FX.live.length, 5);
  for (const r of FX.live) {
    const snap = readLive([exactSet(r.block - 1)], FX.netuids);
    const exact = nextBlockTax({ bps: snap.bps, pools: snap.pools }, 2);
    assert.equal(exact.total, BigInt(r.taxEvents), `${r.block}: the pools, the emission and the chain buys`);
    assert.equal(exact.by.length, r.taxEventsCount);
    // the pools alone (no injection): the research's own figure, a few dozen rao under
    const plain = nextBlockTax({ bps: snap.bps, pools: snap.pools }, false);
    assert.equal(plain.total, BigInt(r.taxComputedNoInjection));
    assert.ok(abs(plain.total - BigInt(r.taxEvents)) <= 44n, `${r.block}: ${plain.total - BigInt(r.taxEvents)} rao`);
    // the browser's pools read alone (its own keys, nothing merged): its block, the rate and the TAO side, within 44 rao
    const want = new Set(liveKeys(FX.netuids, "pools").map((k) => k.toLowerCase()));
    const full = exactSet(r.block - 1);
    const poolsOnly = readLive([{ block: full.block, changes: full.changes.filter(([k]) => want.has(k.toLowerCase())) }], FX.netuids);
    assert.equal(poolsOnly.number, r.block - 1);
    assert.equal(poolsOnly.bps, 1800);
    assert.equal(poolsOnly.pools.length, 139);
    assert.ok(poolsOnly.pools.every((p) => p.alpha === null));
    const taoOnly = nextBlockTax({ bps: poolsOnly.bps, pools: poolsOnly.pools }, false);
    assert.ok(abs(taoOnly.total - BigInt(r.taxEvents)) <= 44n, `${r.block}: pools only ${taoOnly.total - BigInt(r.taxEvents)} rao`);
    // the split of the block's burn: tax and the rest, never below 0
    const split = splitBlock(BigInt(r.thisBlock), exact.total);
    assert.equal(split.tax + split.other, BigInt(r.thisBlock));
    assert.ok(split.other > 0n && split.other < 10_000_000n, `${r.block}: other ${split.other} rao`);
  }
  assert.deepEqual(splitBlock(5n, 9n), { tax: 9n, other: 0n });
  // root is never taxed, a pool at the floor burns nothing
  const f = taxFractionQ64(1800);
  assert.equal(nextBlockTax({ bps: 1800, pools: [{ netuid: 0, tao: 10n ** 18n, alpha: 10n ** 18n, taoIn: 0n, alphaIn: 0n, excess: 0n }] }).total, 0n);
  assert.deepEqual(matchedBurns(1_000_000n, 10n ** 15n, f), [0n, 0n]);
});

test("spanTax is the hub's trapezoid: poolTaxRao for one rate over a span", () => {
  const f = taxFractionQ64(1800);
  for (const [t0, t1, blocks] of [[184_139_585_220_536n, 184_100_000_000_000n, 1], [19_818_282_045_184n, 19_900_000_000_000n, 7200], [5_000_000_000n, 5_000_000_000n, 3125]]) {
    assert.equal(spanTax(t0, t1, f, blocks), poolTaxRao(t0, t1, f * BigInt(blocks)).tax, `${t0} ${t1} ${blocks}`);
  }
  // one block at a flat pool: the per-block share, (t f) >> 64
  const t = 184_139_585_220_536n;
  assert.equal(spanTax(t, t, f, 1), (t * f) >> 64n);
  assert.equal(spanTax(t, t, f, 0), 0n);
});

test("the display never goes down: a lower or repeated block is not new, a reorg's lower total is ignored", () => {
  const read = (number, burned, issued = 100n) => ({ number, ts: number * 12_000, burned, issued, thisBlock: 1n, bps: 1800 });
  let s = nextShown(null, read(10, 1000n));
  assert.equal(s.newBlock, true);
  s = nextShown(s.shown, read(11, 1100n));
  assert.deepEqual([s.newBlock, s.shown.number, s.shown.burned], [true, 11, 1100n]);
  // a reorg: block 11 again with less burned, then block 10: nothing moves back
  let r = nextShown(s.shown, read(11, 1090n));
  assert.deepEqual([r.newBlock, r.shown.burned], [false, 1100n]);
  assert.equal(r.shown, s.shown, "the same object: no re-render");
  r = nextShown(s.shown, read(10, 1000n, 90n));
  assert.deepEqual([r.newBlock, r.shown.number, r.shown.burned, r.shown.issued], [false, 11, 1100n, 100n]);
  // a later block whose total is lower (the other fork) keeps the shown total and moves the block on
  r = nextShown(s.shown, read(12, 1095n, 99n));
  assert.deepEqual([r.newBlock, r.shown.number, r.shown.burned, r.shown.issued], [true, 12, 1100n, 100n]);
  // a same-height fork with more burned shows the higher total, not a new block
  r = nextShown(s.shown, read(11, 1105n));
  assert.deepEqual([r.newBlock, r.shown.burned], [false, 1105n]);
  assert.equal(monotone(null, 5n), 5n);
  assert.equal(monotone(7n, 5n), 7n);
  assert.equal(monotone(7n, 9n), 9n);
});

// ---------- the page's numbers (lib/hub/burns.ts) on the recorded rows

const ROWS = [
  ["2026-12-16", COUNTER_START.block, COUNTER_START.ts, COUNTER_START.burned, COUNTER_START.issued],
  // 2026-12-17's first block, 9,738,436, and the counters before it (start-reads: 139.548383477 at the block less its
  // own 0.141019719, and TotalIssuance 0.5 TAO under the block's)
  ["2026-12-17", 9_738_436, 1_797_465_600_000, "139407363758", "11838147558664507"],
];
// the head the committed seed holds (lib/hub/burnsSeed.ts, the research's head-now): block 9,744,748
const HEAD = { block: 9_744_748, ts: 1_797_541_428_000, burned: 1_090_021_740_451n, issued: 11_841_304_058_664_507n };

test("the counter start: TotalTaoBurned did not exist at 9,737,440, so the first block's 91 rao count", () => {
  const s = FX.startReads;
  assert.equal(s["9737440"]["SubtensorModule.TotalTaoBurned"], null);
  assert.equal(s["9737441"]["SubtensorModule.TotalTaoBurned"], "91");
  assert.equal(COUNTER_START.block, 9_737_441);
  assert.equal(COUNTER_START.ts, Number(s["9737441"]["Timestamp.Now"]));
  assert.equal(COUNTER_START.burned, "0");
  assert.equal(COUNTER_START.issued, s["9737440"]["SubtensorModule.TotalIssuance"]);
  const d17 = s["9738436"];
  assert.equal(BigInt(d17["SubtensorModule.TotalTaoBurned"]) - BigInt(d17["SubtensorModule.TaoBurnedThisBlock"]), BigInt(ROWS[1][3]));
  assert.equal(BigInt(d17["SubtensorModule.TotalIssuance"]) - 500_000_000n, BigInt(ROWS[1][4]));
  assert.equal(blocksSinceStart(COUNTER_START.block), 1);
  assert.equal(blocksSinceStart(COUNTER_START.block - 5), 0);
});

test("Today, UTC and the day bars: the research's 139.407363758 and 950.614376693 TAO", () => {
  const t = today(ROWS, HEAD);
  assert.equal(t.tao, 950.614376693);
  assert.equal(t.label, "Burned today");
  assert.equal(t.minted, 3156.5);
  const bars = dayBars(ROWS, HEAD);
  assert.deepEqual(bars.map((b) => [b.date, b.label, b.tao, b.blocks, b.fromClock, b.toClock, b.open]), [
    ["2026-12-16", "Dec 16", 139.407363758, 995, "3:41 PM ET", null, false],
    ["2026-12-17", "Dec 17", 950.614376693, 6313, null, null, true],
  ]);
  // the server's HTML (not live) names the date, which stays true the next day
  assert.equal(today(ROWS, HEAD, false).label, "Burned Dec 17");
  // the bars add up to the counter
  assert.equal(Math.round(bars.reduce((a, b) => a + b.tao, 0) * 1e9), 1_090_021_740_451);
  // without today's row, Today is from the newest row there is, and says so
  const missing = today(ROWS.slice(0, 1), HEAD);
  assert.equal(missing.label, "Since Dec 16, 3:41 PM ET");
  assert.equal(missing.tao, 1090.021740451);
  // and the day whose next row is missing is left out rather than shown with two days in it
  const tomorrow = { ...HEAD, block: HEAD.block + 7200, ts: HEAD.ts + 86_400_000 };
  assert.deepEqual(dayBars(ROWS, tomorrow).map((b) => b.date), ["2026-12-16"]);
  // except in the hour after midnight, before today's row is read: yesterday to now, and it says to when
  const m18 = Date.UTC(2026, 11, 18);
  const justAfter = { ...HEAD, block: 9_745_640, ts: m18 + 150_000, burned: HEAD.burned + 150_000_000_000n };
  const late = dayBars(ROWS, justAfter);
  assert.deepEqual(late.map((b) => [b.date, b.toClock, b.open]), [["2026-12-16", null, false], ["2026-12-17", "7:02 PM ET", true]]);
  assert.equal(late[1].blocks, 9_745_640 + 1 - ROWS[1][1]);
  assert.deepEqual(dayBars(ROWS, { ...justAfter, ts: m18 + DAY_LATE_MS }).map((b) => b.date), ["2026-12-16"]);
  // with today's row in, yesterday closes at it and today opens
  const row18 = ["2026-12-18", 9_745_629, m18, String(HEAD.burned + 140_000_000_000n), String(HEAD.issued + 3_000_000_000_000n)];
  assert.deepEqual(dayBars([...ROWS, row18], justAfter).map((b) => [b.date, b.toClock, b.open]), [["2026-12-16", null, false], ["2026-12-17", null, false], ["2026-12-18", null, true]]);
});

test("the rate window: the newest row a day of blocks back, else the counter start, both ends counted", () => {
  const r = rateWindow(ROWS, HEAD);
  // 2026-12-17's row is 6,312 blocks back, under a day: the window is from the counter start
  assert.deepEqual(r.from, { date: "2026-12-16", block: COUNTER_START.block, ts: COUNTER_START.ts });
  assert.equal(r.blocks, HEAD.block - COUNTER_START.block + 1);
  assert.equal(r.blocks, 7308);
  assert.equal(r.burned, 1090.021740451);
  assert.equal(r.minted, 3654);
  assert.ok(Math.abs(r.ofMinted - 0.2983) < 0.0001, `${r.ofMinted}`);
  assert.ok(Math.abs(r.aDay - 1073.91) < 0.01, `${r.aDay}`);
  assert.equal(windowLabel(r), "Last 7,308 blocks");
  assert.equal(r.mintedADay, 3600);
  // the share since the start is the same window here
  const s = sinceStart(HEAD);
  assert.equal(s.tao, 1090.021740451);
  assert.equal(s.minted, 3654);
  // a day later, the window starts at 2026-12-17's row
  const later = { block: ROWS[1][1] + BLOCKS_A_DAY + 10, ts: ROWS[1][2] + 86_520_000, burned: HEAD.burned + 100_000_000_000n, issued: HEAD.issued + 1_000_000_000_000n };
  const w = rateWindow(ROWS, later);
  assert.equal(w.from.date, "2026-12-17");
  assert.equal(w.blocks, BLOCKS_A_DAY + 11);
  // nothing before the counter: no window
  assert.equal(rateWindow(ROWS, { ...HEAD, block: COUNTER_START.block - 1 }), null);
  assert.equal(rateWindow([], { ...HEAD, block: COUNTER_START.block }), null);
});

test("where it comes from: the counter less the pool tax, the rest at least 0, over the blocks since the start", () => {
  const s = sources(HEAD.burned, 1_012_000_000_000n, HEAD.block);
  assert.equal(s.total, 1090.021740451);
  assert.equal(s.tax, 1012);
  assert.ok(Math.abs(s.other - 78.021740451) < 1e-9);
  assert.ok(Math.abs(s.otherPerBlock - 78.021740451 / 7308) < 1e-12);
  assert.ok(Math.abs(s.taxShare + s.otherShare - 1) < 1e-12);
  assert.equal(sources(10n, 20n, HEAD.block).other, 0);
  assert.equal(sources(0n, 0n, COUNTER_START.block).taxShare, null);
});

test("the hero: digits and decimals, the next milestone of 1, 2 and 5, the time to it", () => {
  assert.deepEqual(heroParts(1090.021740451), { int: "1,090", frac: ".02", len: 8 });
  // passing 10,000 τ keeps the length, so the number keeps its size (burns.css sizes it by --n, the length)
  assert.deepEqual(heroParts(9_999.994), { int: "9,999", frac: ".99", len: 8 });
  assert.deepEqual(heroParts(12_345.67), { int: "12,345", frac: ".7", len: 8 });
  assert.deepEqual(heroParts(123_456.7), { int: "123,457", frac: "", len: 7 });
  assert.deepEqual(heroParts(1_234_567.8), { int: "1,234,568", frac: "", len: 9 });
  // the share of the next milestone, counted from 0 ("6,213 of 10,000 τ" fills 62% of the bar)
  assert.deepEqual(milestone(1090.02), { next: 2000, progress: 1090.02 / 2000 });
  assert.ok(Math.abs(milestone(6213).progress - 0.6213) < 1e-9);
  assert.equal(milestone(2000).next, 5000);
  assert.equal(milestone(4999.9).next, 5000);
  assert.deepEqual(milestone(5000), { next: 10_000, progress: 0.5 });
  assert.equal(milestone(9999).next, 10_000);
  assert.deepEqual(milestone(10_000), { next: 20_000, progress: 0.5 });
  assert.deepEqual(milestone(0), { next: 1, progress: 0 });
  // at the window's rate (0.149 TAO a block) the 2,000 mark is 6,101 blocks, about 20 hours, off
  assert.equal(etaText(2000 - 1090.021740451, 0.149154589552682), "about 20 h");
  assert.equal(etaText(1, 0.149), "about 1 min");
  assert.equal(etaText(10_000, 0.149), "about 9 days");
  assert.equal(etaText(10, 0), null);
  assert.equal(etaText(0, 0.1), null);
  for (const t of [windowLabel(rateWindow(ROWS, HEAD)), today(ROWS.slice(0, 1), HEAD).label, etaText(500, 0.1)]) assert.ok(!DASHES.test(t), t);
});

test("what emissions put in each pool: the chain's TAO and its buys, read for the burns page's gaining and losing pools", () => {
  const b = Number(Object.keys(FX.exact)[0]);
  const set = exactSet(b);
  const nets = FX.netuids.filter((n) => n !== 0);
  assert.equal(emissionKeys(nets).length, nets.length * 2);
  const rows = readEmissions([set], nets);
  assert.deepEqual(rows.map(([n]) => n), nets);
  const all = readLive([set], FX.netuids).pools;
  for (const [n, rao] of rows) {
    const p = all.find((x) => x.netuid === n);
    if (p) assert.equal(rao, p.taoIn + p.excess, `SN${n}`);
  }
  // the chain mints half a TAO a block and all of it ends up in the pools
  const sum = Number(rows.reduce((a, [, rao]) => a + rao, 0n)) / 1e9;
  assert.ok(Math.abs(sum - 0.5) < 0.001, String(sum));
  assert.equal(readEmissions(null, nets), null);
  assert.deepEqual(readEmissions([{ block: "0x1", changes: [] }], [1]), [[1, 0n]]);
});
