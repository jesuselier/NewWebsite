// Sum of subnet prices (lib/hub/charts/sumPrices.ts) and the archive history read behind it (lib/hub/btHistory.ts:
// toSample, historyPlan, readHistoryHead, assembleHistory). Real data: the Dec 2 snapshot and history
// (hub-bt-fixtures.mjs) and the Dec 4 read (bt-sum-2026-12-04.json.gz: the new reader's history, the snapshot read
// right after it, and three sums decoded by hand from raw state_call answers).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { blockHashes, blockTimes, pricesAtHash, readBlockRaw, readHead } from "../lib/hub/bittensorReader.ts";
import { BLOCKS_1D, BLOCKS_30D, BLOCKS_7D, assembleHistory, day1Of, historyBlocks, historyPlan, readHistoryHead, toSample } from "../lib/hub/btHistory.ts";
import { HEAD_MARGIN, builderFromMetadata, createRpc } from "../lib/hub/chain.ts";
import { HALF } from "../lib/hub/halfHours.ts";
import { snapshotSum, sumOfPrices, sumPoints, sumRows, sumText, sumView } from "../lib/hub/charts/sumPrices.ts";
import { CANDLE_RANGES, DAY, HOUR, MINUTE, packPrice, packVol } from "../lib/hub/subnetCandles.ts";
import { historyDec2, snapshotDec2 } from "./hub-bt-fixtures.mjs";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const DEC4 = gz("bt-sum-2026-12-04.json.gz");
const READER = { readHead, blockHashes, blockTimes, pricesAtHash };

/** The Dec 4 snapshot in the shape the history needs (only block, time and prices are read). */
function snapshotDec4(change = (rows) => rows) {
  const s = DEC4.snapshot;
  const subnets = change(s.prices.map(([netuid, priceTao]) => ({ netuid, priceTao })));
  return { data: { network: { block: s.block }, subnets }, ts: s.ts };
}


// ---------- the read: one sample, the plan, the hourly head read, the assembly

test("toSample: a whole price list or nothing; root left out, netuid order, rao to TAO", () => {
  const ok = toSample({ block: 9_468_000, ts: 1_794_219_744_000, prices: [{ netuid: 2, price: 5_000_000n }, { netuid: 0, price: 1_000_000_000n }, { netuid: 1, price: 2_500_000n }] });
  assert.deepEqual(ok, { block: 9_468_000, ts: 1_794_219_744_000, prices: [[1, 0.0025], [2, 0.005]] });
  // one bad entry rejects the sample: a sum over it would leave that subnet out
  assert.equal(toSample({ block: 9_468_000, ts: 1_794_219_744_000, prices: [{ netuid: 1, price: 2_500_000n }, { netuid: 2, price: "x" }] }), null);
  assert.equal(toSample({ block: 9_468_000, ts: 1_794_219_744_000, prices: [{ netuid: 1, price: -1n }] }), null);
  assert.equal(toSample({ block: 9_468_000, ts: null, prices: [] }), null, "no block time");
  assert.equal(toSample({ block: 9_468_000, ts: 1_794_219_744_000, prices: null }), null, "the archive did not answer");
});

test("historyPlan: 30 day blocks read once and kept, 4 fresh blocks an hour (H, the 1D, 7D and 30D anchors)", () => {
  const H = 9_645_873;
  const p = historyPlan(H);
  assert.deepEqual(p.blocks, historyBlocks(H));
  assert.equal(p.day1, H - BLOCKS_1D);
  assert.equal(p.days.length, 30);
  assert.ok(p.days.every((b) => b % 7200 === 0 && b < H));
  assert.deepEqual(p.fresh, [H - BLOCKS_30D, H - BLOCKS_7D, H - BLOCKS_1D, H]);
  assert.deepEqual([...p.days, ...p.fresh].sort((a, b) => a - b), [...new Set([...p.blocks, p.day1])].sort((a, b) => a - b));
});

/** A fake archive node: real metadata (spec 497) and ONE recorded price answer (block 9,636,512) for every block. */
function archive({ failBlocks = [], noHash = [], log = [] } = {}) {
  const rec = gz("bt-rpc.json.gz");
  const meta = rec.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
  const priceHex = readFileSync(fx("bt-alpha-prices-9636512.hex"), "utf8").trim();
  const H = 9_636_512;
  const hashOf = (n) => "0x" + n.toString(16).padStart(64, "0");
  const blockOf = (h) => parseInt(h, 16);
  const le = (n) => "0x" + Buffer.from(BigInt(n).toString(16).padStart(16, "0"), "hex").reverse().toString("hex");
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => (c.method === "state_call" ? c.params[0] : c.method)));
    const out = calls.map((c) => {
      const r = (result) => ({ jsonrpc: "2.0", id: c.id, result });
      switch (c.method) {
        case "chain_getFinalizedHead":
          return r(hashOf(H + HEAD_MARGIN));
        case "state_getRuntimeVersion":
          return r({ specVersion: 497 });
        case "chain_getHeader":
          return r({ number: "0x" + blockOf(c.params[0]).toString(16) });
        case "chain_getBlockHash":
          return r((Array.isArray(c.params[0]) ? c.params[0] : [c.params[0]]).map((n) => (noHash.includes(n) ? null : hashOf(n))));
        case "state_getStorage":
          return r(le(1_796_242_212_000 - (H - blockOf(c.params[1])) * 12_000));
        case "state_call":
          if (failBlocks.includes(blockOf(c.params[2]))) return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: "no such runtime api" } };
          return r(priceHex);
        default:
          return { jsonrpc: "2.0", id: c.id, error: { code: -32601, message: c.method } };
      }
    });
    return { status: 200, text: JSON.stringify(out) };
  };
  return { post, builder: builderFromMetadata(meta), H };
}

test("readHistoryHead: the head 20 blocks behind the tip, 4 fresh blocks, one price call per POST", async () => {
  const log = [];
  const a = archive({ log });
  const rpc = createRpc({ urls: ["https://archive.example"], post: a.post, gapMs: 0, deadline: Date.now() + 60_000 });
  const top = await readHistoryHead(rpc, READER, async () => a.builder, HEAD_MARGIN);
  assert.equal(top.head, a.H);
  assert.equal(top.headTs, 1_796_242_212_000);
  assert.equal(top.specVersion, 497);
  assert.deepEqual(top.fresh.map((s) => s.block), historyPlan(a.H).fresh);
  const priceCalls = log.filter((m) => m.includes("SwapRuntimeApi_current_alpha_price_all"));
  assert.equal(priceCalls.length, 4);
  assert.ok(priceCalls.every((m) => m.length === 1), "one block per POST: the archive works through a batch one call at a time");
  // POSTs: head + version, header, the head's hash, the fresh hashes, their times, 4 prices (metadata comes from builderFor)
  assert.equal(rpc.stats().posts, 9);
  assert.equal(sumOfPrices(top.fresh.at(-1).prices).sum, 1.13505873, "the recorded answer decodes to the Dec 2 sum");
});

test("readHistoryHead: a fresh block that fails is a gap; no head sample throws; an unknown head steps back", async () => {
  const H = 9_636_512;
  const run = (opts) => {
    const a = archive(opts);
    return readHistoryHead(createRpc({ urls: ["https://a.example"], post: a.post, gapMs: 0, deadline: Date.now() + 60_000 }), READER, async () => a.builder, HEAD_MARGIN);
  };
  const gap = await run({ failBlocks: [H - BLOCKS_30D] });
  assert.deepEqual(gap.fresh.map((s) => s.block), [H - BLOCKS_7D, H - BLOCKS_1D, H]);
  await assert.rejects(run({ failBlocks: [H] }), /head sample/);
  const back = await run({ noHash: [H] });
  assert.equal(back.head, H - HEAD_MARGIN, "the node behind the address did not know H yet: 40 blocks behind the tip");
});

test("a day block: two POSTs (its hash, then its time and prices in one batch), and a failure throws (never cached)", async () => {
  const log = [];
  const a = archive({ log });
  const rpc = createRpc({ urls: ["https://a.example"], post: a.post, gapMs: 0, deadline: Date.now() + 60_000 });
  const s = toSample({ block: 9_468_000, ...(await readBlockRaw(rpc, a.builder, 9_468_000)) });
  assert.equal(s.block, 9_468_000);
  assert.equal(s.prices.length, 132);
  assert.equal(rpc.stats().posts, 2);
  const f = archive({ failBlocks: [9_468_000] });
  await assert.rejects(readBlockRaw(createRpc({ urls: ["https://a.example"], post: f.post, gapMs: 0, deadline: Date.now() + 60_000 }), f.builder, 9_468_000), /did not answer/);
});

test("assembleHistory: the hourly head plus the day samples; a missing day is a gap; the 1D anchor beside them", () => {
  const h = DEC4.history;
  const plan = historyPlan(h.head);
  const all = [...h.samples, h.day1];
  const top = { head: h.head, headTs: h.headTs, specVersion: h.specVersion, fresh: all.filter((s) => plan.fresh.includes(s.block)) };
  const days = all.filter((s) => plan.days.includes(s.block));
  assert.equal(days.length, 30, "Dec 4: every day of the old Nov 3 to Nov 13 gap answered");
  const { data, asOf } = assembleHistory(top, days);
  assert.deepEqual(data.samples.map((s) => s.block), plan.blocks);
  assert.equal(asOf, h.headTs);
  assert.equal(day1Of(data).block, 9_638_673);
  // ten days the archive did not answer (the old gap): 23 samples, still a history, the days are gaps
  const gapDays = plan.days.slice(0, 10);
  const partial = assembleHistory(top, days.filter((s) => !gapDays.includes(s.block))).data;
  assert.equal(partial.samples.length, 23);
  assert.ok(gapDays.every((b) => !partial.samples.some((s) => s.block === b)));
  // without the 1D anchor's sample: day1 is null, 1D shows n/a
  assert.equal(assembleHistory({ ...top, fresh: top.fresh.filter((s) => s.block !== plan.day1) }, days).data.day1, null);
});

// ---------- the sum

test("sumOfPrices: whole rao, so the 4th decimal is exact; Dec 2: 1.13505873 TAO over 132 subnets", () => {
  const h = historyDec2();
  assert.deepEqual(sumOfPrices(h.samples.at(-1).prices), { sum: 1.13505873, n: 132 });
  // the snapshot at the same block (decoded by the 5-minute read, not the archive) gives the same sum
  assert.deepEqual(snapshotSum(snapshotDec2().data.subnets), { sum: 1.13505873, n: 132 });
  assert.deepEqual(sumOfPrices([[1, 0.1], [2, 0.2]]), { sum: 0.3, n: 2 }, "no float noise");
  assert.equal(snapshotSum([{ netuid: 1, priceTao: 0.1 }, { netuid: 2, priceTao: null }]), null, "a subnet without a price: no sum");
  assert.equal(snapshotSum([]), null);
});

test("Dec 4: the sums equal the sums decoded by hand from raw state_call answers, to the rao", () => {
  const read = new Map(DEC4.history.samples.map((x) => [x.block, sumOfPrices(x.prices)]));
  read.set(DEC4.snapshot.block, snapshotSum(snapshotDec4().data.subnets));
  for (const r of DEC4.raw) {
    assert.ok(r.sameNetuids && r.networksAdded === r.n, `block ${r.block}: the price list holds every registered subnet`);
    const p = read.get(r.block);
    assert.ok(p, `block ${r.block} was read`);
    assert.equal(Math.round(p.sum * 1e9), Number(r.sumRao));
    assert.equal(sumText(p.sum), Number(r.sum).toFixed(4));
    assert.equal(p.n, r.n);
  }
  assert.deepEqual(
    DEC4.raw.map((r) => [r.block, Number(r.sum).toFixed(4), r.n]),
    [
      [9_645_939, "1.1359", 132],
      [9_468_000, "1.2205", 128],
      [9_532_800, "1.2242", 128],
    ],
  );
});

// ---------- the candles (Jan 2, 2027): the committed half hours, the subnet pages' readings since, and now

const file = JSON.parse(readFileSync(new URL("../lib/hub/sumHalves.json", import.meta.url), "utf8"));
const seed = JSON.parse(readFileSync(new URL("../lib/hub/subnetCandleSeed.json", import.meta.url), "utf8"));
const END = (file.from + file.v.length / 2) * HALF;

test("the sum's half hours: 90 days without a hole, and the seed's own readings add up to the same", () => {
  const points = sumPoints(file, []);
  assert.ok(file.v.length / 2 >= 90 * 48, "90 days of half hours");
  assert.ok(points.length > 90 * 48 * 2.9, "three readings in nearly every one");
  for (const [, x] of points) assert.ok(x > 0.5 && x < 5, String(x));
  // the same moments read by the subnet pages' seed, every subnet added up there
  const rows = sumRows(seed, END - 40 * DAY);
  assert.ok(rows.length > 400);
  let off = 0;
  for (const r of rows) {
    const near = points.reduce((a, b) => (Math.abs(b[0] - r.t) < Math.abs(a[0] - r.t) ? b : a));
    if (Math.abs(near[0] - r.t) < 10 * MINUTE && Math.abs(near[1] / r.sum - 1) > 0.01) off++;
  }
  assert.ok(off < rows.length * 0.02, `${off} of ${rows.length} are more than 1% apart`);
  // what was traded only ever grows
  const sold = points.flatMap((x) => (x[2] === null ? [] : [x[2]]));
  assert.ok(sold.length > 90 * 40 && sold.every((x, i) => i === 0 || x >= sold[i - 1]));
});

test("sumRows: a reading that lacks a tenth of the subnets is no sum, and one without the counter says so", () => {
  const since = { t: [HOUR, 2 * HOUR, 3 * HOUR], p: {}, v: {} };
  for (let n = 1; n <= 20; n++) {
    since.p[n] = packPrice(0.01) + (n > 15 ? packPrice(null) : packPrice(0.01)) + packPrice(0.02);
    since.v[n] = packVol(5) + packVol(5) + packVol(null);
  }
  const rows = sumRows(since, 0);
  assert.deepEqual(rows.map((r) => r.t), [HOUR, 3 * HOUR], "the one with 15 of 20 is left out");
  assert.ok(Math.abs(rows[0].sum - 0.2) < 1e-4 && Math.abs(rows[1].sum - 0.4) < 1e-4);
  assert.ok(Math.abs(rows[0].sold - 100) < 1);
  assert.equal(rows[1].sold, null);
  assert.deepEqual(sumRows(since, HOUR).map((r) => r.t), [3 * HOUR], "after `from` only");
});

test("the file and the hours since meet: nothing traded is counted twice or lost where they do", () => {
  const own = sumPoints(file, []);
  const was = own.findLast((x) => x[2] !== null)[2];
  // 100 TAO an hour, half of the first hour lies in the file
  const rows = [-90, -30, 30, 90].map((m) => ({ t: END + m * MINUTE, sum: 1.1, sold: 100 }));
  const all = sumPoints(file, rows);
  assert.equal(all.length, own.length + 2);
  assert.ok(Math.abs(all.at(-2)[2] - was - 50) < 1e-6);
  assert.ok(Math.abs(all.at(-1)[2] - was - 150) < 1e-6);
});

test("sumView: candles of every range that end at the sum now, and each range's change from where it began", () => {
  const now = { t: END + 20 * MINUTE, sum: 1.2, n: 139 };
  const v = sumView(sumPoints(file, []), now);
  for (const r of CANDLE_RANGES) {
    const c = v.charts[r.key];
    assert.ok(c.length >= r.span / r.step, r.key);
    assert.equal(c.at(-1)[4], 1.2);
    for (const [, o, h, l, x, sold] of c.slice(0, -1)) assert.ok(l <= Math.min(o, x) && h >= Math.max(o, x) && sold > 0, r.key);
    assert.ok(v.opens[r.key] > 0.5 && v.opens[r.key] < 5);
  }
  assert.deepEqual(v.now, now);
  assert.equal(sumView([], { t: 0, sum: 1, n: 0 }), null);
  assert.equal(sumText(1.13589), "1.1359");
});

// ---------- TAO hub B4 (Dec 15, 2026): Subnet vol 24H, the screener's Vol 24H column added up

/** A u128 storage value as hex (little-endian) to a BigInt. */
const u128 = (hex) => {
  const h = hex.slice(2);
  let v = 0n;
  for (let i = h.length - 2; i >= 0; i -= 2) v = (v << 8n) | BigInt(parseInt(h.slice(i, i + 2), 16));
  return v;
};

test("Subnet vol 24H: the tile is the screener's Vol 24H column added up, a subnet newer than the 1D block left out", async () => {
  const { subnetVolume } = await import("../lib/hub/charts/sumPrices.ts");
  const { screenerItems } = await import("../lib/hub/bittensorScreener.ts");
  const { num } = await import("../lib/hub/format.ts");
  // the archive read of Dec 4, 2026 (bt-flows-2026-12-04.json.gz): SubnetVolume at the head and at the 1D block, read
  // with plain JSON-RPC for the 10 largest subnets; SN133 registered after the 1D block (its volume reads "new")
  const FL = gz("bt-flows-2026-12-04.json.gz");
  const v = FL.verified;
  const vols = new Map(v.subnets.map((s) => [s.netuid, Number(u128(s.volumeAtHead) - u128(s.volumeAtFrom)) / 1e9]));
  assert.equal(vols.size, 10);
  const reg = new Map(FL.snapshot.subnets.map((s) => [s.netuid, s.registeredAt]));
  assert.ok(reg.get(133) > v.from.block);
  const flows = {
    head: v.head.block,
    from: { block: v.from.block, ts: 0 },
    week: null,
    flowOk: { d1: false, w1: false },
    // SN133's swaps since it registered: counted by the chain, never in a 24 hour column (the cell reads "new")
    rows: [...[...vols].map(([n, x]) => [n, x, null, null, null]), [133, 1234.5, null, null, null]].sort((a, b) => a[0] - b[0]),
  };
  const rows = FL.snapshot.subnets
    .filter((s) => vols.has(s.netuid) || s.netuid === 133)
    .map((s) => ({ netuid: s.netuid, name: s.name, priceTao: 0.01, marketCapTao: s.marketCapTao, poolTao: 1_000, emissionShare: null, emissionOn: true, started: true }));
  const items = screenerItems({ rows, registeredAt: reg, recent: { anchors: [], flows }, ids: null, month: null });
  const column = items.map((it) => it.vol24h);
  assert.equal(items.find((it) => it.netuid === 133).vol24h, null, "SN133: new, not counted");
  const vol = subnetVolume(items);
  // the column's own numbers (six significant digits, as the cells print them), added up
  const sum = column.filter((x) => typeof x === "number").reduce((a, b) => a + b, 0);
  assert.equal(vol.n, 10);
  assert.equal(vol.tao, sum);
  // within the column's rounding of the chain's own counters
  const chain = [...vols.values()].reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(vol.tao - chain) < 1e-5 * chain, `${vol.tao} vs ${chain}`);
  assert.equal(num(vol.tao, 0), num(chain, 0));
  // no row with a volume: no tile (never n/a)
  assert.equal(subnetVolume(items.map((it) => ({ ...it, vol24h: null }))), null);
  assert.equal(subnetVolume([]), null);
  assert.deepEqual(subnetVolume([{ vol24h: 2 }, { vol24h: Number.NaN }, { vol24h: 3.5 }]), { tao: 5.5, n: 2 });
});

test("the panel: real candles, the sum and the day's volume before the ranges, and the screener's own rows", () => {
  const read = (p) => readFileSync(new URL(`../app/(swarm)/swarm/hub/_components/${p}`, import.meta.url), "utf8");
  const section = read("BittensorSection.tsx");
  // the same cached computation as the screener's rows (screenerData.ts), so the number and the column agree
  assert.ok(section.includes("const scr = rows ? await screenerData(rows, histAsOf) : null;"));
  assert.ok(section.includes("subnetVolume(scr.items)"));
  assert.ok(section.includes("sumsOf(snapshot, scr?.book ?? null)"));
  const live = read("charts/SumLive.tsx");
  assert.match(live, /useSpan<RangeKey>\("sum", DEFAULT_RANGE,/, "the range a member picked stays");
  assert.match(live, /withLive\(s\.charts\[range\], spec\.step, now\.t, now\.sum\)/);
  assert.match(live, /now\.sum \/ s\.opens\["1d"\] - 1/, "the day's change beside the sum is the 24 hours' chart's");
  assert.deepEqual([...live.matchAll(/\blabel: "([^"]+)"/g)].map((m) => m[1]), ["Now", "Vol 24H"]);
  // the 47 KB of half hours stay on the server
  assert.doesNotMatch(live, /sumHalves|sources/);
});
