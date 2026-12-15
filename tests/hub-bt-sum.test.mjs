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
import { SUM_UNIT, layoutSumPrices, snapshotSum, sumAnswer, sumOfPrices, sumSeries, sumTable, sumText } from "../lib/hub/charts/sumPrices.ts";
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

/** A history with some day blocks taken out (the archive did not answer for them). */
const without = (h, blocks) => ({ ...h, samples: h.samples.filter((s) => !blocks.includes(s.block)) });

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

test("Dec 4: the panel's sums equal the sums decoded by hand from raw state_call answers, to the rao", () => {
  const s = sumSeries(DEC4.history, snapshotDec4());
  for (const r of DEC4.raw) {
    assert.ok(r.sameNetuids && r.networksAdded === r.n, `block ${r.block}: the price list holds every registered subnet`);
    const p = s.points.find((x) => x.block === r.block);
    assert.ok(p, `block ${r.block} is on the line`);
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

test("sumSeries Dec 4: 33 points (30D anchor, 30 days, head, live), Now 1.1359, 1D -0.5%, 30D -8.8%, 132 subnets", () => {
  const s = sumSeries(DEC4.history, snapshotDec4());
  assert.equal(s.points.length, 33);
  assert.equal(s.missing, 0);
  assert.equal(s.points[0].block, DEC4.history.head - BLOCKS_30D);
  assert.ok(!s.points.some((p) => p.block === DEC4.history.head - BLOCKS_7D), "the 7D anchor is not a day of its own");
  assert.equal(s.points.at(-2).block, DEC4.history.head);
  assert.deepEqual(s.now, { block: 9_645_939, t: 1_796_355_444_000, sum: 1.135890333, n: 132, live: true });
  assert.equal(sumText(s.now.sum), "1.1359");
  assert.equal(s.from1.block, 9_638_673);
  assert.equal(s.from30.block, 9_429_873);
  assert.equal((s.ch1 * 100).toFixed(1), "-0.5");
  assert.equal((s.ch30 * 100).toFixed(1), "-8.8");
  assert.equal(sumAnswer(s), "The sum of all subnet alpha prices is 1.1359 TAO over 132 subnets, -8.8% over 30 days.");
  assert.equal(SUM_UNIT, "Sum in TAO");
});

test("sumSeries: the snapshot is the last point only when newer than the archive head and every subnet has a price", () => {
  // Dec 2: the snapshot is at the archive head's own block: no live point, Now is the head
  const d2 = sumSeries(historyDec2(), snapshotDec2());
  assert.equal(d2.points.length, 32);
  assert.ok(!d2.now.live);
  assert.equal(d2.now.block, 9_636_512);
  assert.equal(d2.ch1, null, "the Dec 2 history has no 1D anchor: n/a");
  assert.equal((d2.ch30 * 100).toFixed(1), "-6.6");
  // one subnet without a price in the snapshot: no live sum (never one that leaves a subnet out)
  const holed = sumSeries(DEC4.history, snapshotDec4((rows) => rows.map((r, i) => (i === 5 ? { ...r, priceTao: null } : r))));
  assert.equal(holed.points.length, 32);
  assert.equal(holed.now.block, DEC4.history.head);
  assert.equal(sumText(holed.now.sum), "1.1357");
  assert.equal(sumSeries(DEC4.history, null).now.block, DEC4.history.head);
});

test("a day the archive did not answer: no sum, never interpolated; the table says so and the line breaks", () => {
  const h = DEC4.history;
  const gone = historyPlan(h.head).days.slice(4, 7);
  const s = sumSeries(without(h, gone), snapshotDec4());
  assert.equal(s.points.length, 33, "the day stays on the line");
  assert.equal(s.missing, 3);
  const miss = s.points.filter((p) => p.missing);
  assert.deepEqual(miss.map((p) => p.block), gone);
  assert.ok(miss.every((p) => p.sum === null && p.n === null));
  const rows = sumTable(s.points);
  assert.deepEqual(rows[0], ["Dec 4, 03:37 UTC, live", "1.1359", "132"]);
  assert.deepEqual(rows.filter((r) => r[1] === "No reading"), [["Nov 10", "No reading", "n/a"], ["Nov 9", "No reading", "n/a"], ["Nov 8", "No reading", "n/a"]]);
  assert.match(sumAnswer(s), /; 3 days have no reading\.$/);
  const m = layoutSumPrices(s.points, 1000);
  const line = m.nodes.find((n) => n.t === "path" && n.c.startsWith("viz-line"));
  assert.equal(line.d.match(/M/g).length, 2, "two runs, nothing drawn across the missing days");
  const bands = m.nodes.filter((n) => n.t === "rect" && n.c === "viz-gap");
  assert.equal(bands.length, 1);
  assert.ok(m.nodes.some((n) => n.t === "text" && n.s === "No data"));
  const tip = m.hits[s.points.indexOf(miss[0])].tip;
  assert.deepEqual(tip, { value: "No reading", name: "Nov 8" });
  // the 30D anchor missing: 30D is n/a and the band reaches the plot's left edge
  const noAnchor = sumSeries(without(h, [h.head - BLOCKS_30D]), snapshotDec4());
  assert.equal(noAnchor.ch30, null);
  assert.equal(noAnchor.from30, null);
  assert.equal(layoutSumPrices(noAnchor.points, 1000).nodes.filter((n) => n.t === "rect" && n.c === "viz-gap")[0].x, 6);
});

test("layoutSumPrices: right axis, one hit per point, the newest last with its tooltip, never a reference line", () => {
  const s = sumSeries(DEC4.history, snapshotDec4());
  for (const [w, h] of [
    [1000, 280],
    [760, 280],
    [324, 220],
  ]) {
    const m = layoutSumPrices(s.points, w);
    assert.equal(m.w, w);
    assert.equal(m.h, h);
    assert.equal(m.hitMode, "x");
    assert.equal(m.hits.length, 33);
    for (let i = 1; i < m.hits.length; i++) assert.ok(m.hits[i].cx > m.hits[i - 1].cx);
    assert.ok(!m.nodes.some((n) => /viz-ref/.test(n.c)), "no reference line");
    assert.ok(m.nodes.every((n) => (n.t === "line" ? n.x1 >= 0 && n.x2 <= w : true)));
    const line = m.nodes.find((n) => n.t === "path" && n.c.startsWith("viz-line"));
    assert.equal(line.c, "viz-line s-down", "down over the 30 days: coral, never gold");
    assert.equal(line.d.match(/M/g).length, 1, "every day read: one unbroken line");
  }
  const m = layoutSumPrices(s.points, 1000);
  assert.deepEqual(m.hits.at(-1).tip, {
    value: "1.1359 TAO",
    name: "Dec 4, 03:37 UTC, live",
    rows: [{ a: "132 subnets" }, { key: "down", a: "-8.77%", b: "since start" }],
  });
  assert.deepEqual(m.hits[0].tip.value, "1.2450 TAO");
  const ticks = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick").map((n) => n.s);
  assert.deepEqual(ticks, ["1.10", "1.15", "1.20", "1.25", "Nov 5", "Nov 12", "Nov 19", "Nov 26", "Dec 3"]);
  assert.equal(m.nodes.filter((n) => n.t === "circle" && n.r === 3.5).length, 1, "one end dot, no halo");
  assert.ok(!m.nodes.some((n) => n.t === "circle" && /ring2/.test(n.c)), "the line runs into the end dot");
  assert.deepEqual(layoutSumPrices([{ block: 1, t: 1, sum: null, n: null, missing: true }], 600).nodes[0].s, "No readings");
});

// ---------- TAO hub B4 (Dec 15, 2026): Subnet vol 24h, the screener's Vol 24h column added up

/** A u128 storage value as hex (little-endian) to a BigInt. */
const u128 = (hex) => {
  const h = hex.slice(2);
  let v = 0n;
  for (let i = h.length - 2; i >= 0; i -= 2) v = (v << 8n) | BigInt(parseInt(h.slice(i, i + 2), 16));
  return v;
};

test("Subnet vol 24h: the tile is the screener's Vol 24h column added up, a subnet newer than the 1D block left out", async () => {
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

test("Subnet vol 24h in the panel: the screener's own rows, a fourth tile, $ live at the page's TAO price, How lines", () => {
  const read = (p) => readFileSync(new URL(`../app/(swarm)/swarm/hub/_components/${p}`, import.meta.url), "utf8");
  const section = read("BittensorSection.tsx");
  assert.ok(section.includes("<SumPanel bthist={props.bthist} hist={hist} snapshot={snapshot} rows={rows} histAsOf={histAsOf} taoUsd={taoUsd} renderedAt={renderedAt} />"));
  // the same cached computation as the screener's rows (screenerData.ts), so the tile and the column agree
  assert.ok(section.includes("const scr = rows ? await screenerData(rows, histAsOf) : null;"));
  assert.ok(section.includes("const sum = scr ? subnetVolume(scr.items) : null;"));
  assert.ok(section.includes("<SumTiles s={ok} vol={vol} taoUsd={taoUsd} />"));
  const live = read("charts/SumLive.tsx");
  assert.ok(live.includes('label: "Subnet vol 24h",'));
  assert.ok(live.includes("{num(vol.tao, 0)} <TileUnit>τ</TileUnit>"));
  assert.ok(live.includes("sub: usd !== null && usd > 0 ? compactUsd(vol.tao * usd) : undefined,"));
  assert.ok(live.includes("const usd = liveTaoUsd(taoUsd ? taoUsd.px : null, taoUsd ? taoUsd.at : 0, useLiveMids());"));
  // at most five tiles: Now, 1D change, 30D change and this one; four in a row on a desktop, two by two on phones
  const tiles = live.slice(live.indexOf("export function SumTiles("), live.indexOf("export function SumLegend("));
  assert.ok(live.includes('{ term: "Subnet vol 24h", text: `the screener\'s Vol 24h added up, ${num(vol.n)} subnets, archive blocks ${num(vol.from)} to ${num(vol.head)}; $ at the TAO price, live` }'));
  assert.deepEqual([...tiles.matchAll(/\blabel: "([^"]+)"/g)].map((m) => m[1]), ["Now", "1D change", "30D change", "Subnet vol 24h"]);
  const css = readFileSync(new URL("../app/(swarm)/swarm/hub/charts-bittensor.css", import.meta.url), "utf8");
  assert.ok(css.includes('.sum-p .tiles[data-n="4"] { grid-template-columns: repeat(4, minmax(0, 1fr)); }'));
  assert.ok(css.includes('@container (max-width: 599px) { .sum-p .tiles[data-n="4"] { grid-template-columns: repeat(2, minmax(0, 1fr)); } }'));
});

test("the subnet extras' footer lines: each in the Bittensor list once, right after the screener's Liquidity", async () => {
  const { SUBNET_EXTRA_DEFINITIONS, bittensorDefinitions } = await import("../lib/hub/definitions.ts");
  const terms = bittensorDefinitions().map((d) => d.term);
  assert.deepEqual(
    SUBNET_EXTRA_DEFINITIONS.map((d) => d.term),
    ["Cost 100τ", "Subnet vol 24h", "Subnet gainers, losers"],
  );
  for (const d of SUBNET_EXTRA_DEFINITIONS) assert.equal(terms.filter((t) => t === d.term).length, 1, d.term);
  // a line no other track edits (Dec 15 review: after TAO perp's lines, the integration track's reordered list
  // conflicted at merge); merged with its page order, the lines sit in its subnet panels block
  const at = terms.indexOf("Liquidity");
  assert.ok(at > 0);
  assert.deepEqual(terms.slice(at + 1, at + 4), ["Cost 100τ", "Subnet vol 24h", "Subnet gainers, losers"]);
  assert.equal(terms[at + 4], "Vol 24h");
});
