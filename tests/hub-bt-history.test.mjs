// Largest subnets, 30 days (BUILD-SPEC 7.6) and the screener's history columns (7.9): the render-time functions in
// lib/hub/btHistory.ts, the tiles and the table of lib/hub/charts/multiples.ts and the cards (charts/SubnetMultiples.tsx), on the archive reads of Dec 2, 2026.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BLOCKS_30D, BLOCKS_7D, buildHistory, changesByNetuid, historyBlocks, historyFrame, screenerRow, topSeries } from "../lib/hub/btHistory.ts";
import { builderFromMetadata, hexToBytes } from "../lib/hub/chain.ts";
import { multiplesAnswer, multiplesTable, multiplesTiles } from "../lib/hub/charts/multiples.ts";
import { historyDec2, snapshotDec2 } from "./hub-bt-fixtures.mjs";
import { signedPct } from "../lib/hub/format.ts";
import { monthShape, unpackShape } from "../lib/hub/subnetCandles.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const H = 9_636_512;
const hist = historyDec2();
const snap = snapshotDec2();
const pct1 = (x) => (x * 100).toFixed(1);

test("blocks for a head: the 30D anchor, every day boundary after it, the 7D anchor and the head (33)", () => {
  const b = historyBlocks(H);
  assert.equal(b.length, 33);
  assert.equal(b[0], H - BLOCKS_30D);
  assert.equal(b[0], 9_420_512);
  assert.ok(b.includes(9_586_112), "H - 50,400");
  assert.equal(b.at(-1), H);
  assert.deepEqual(hist.samples.map((s) => s.block), b, "the fixture holds exactly those blocks");
});

test("decoder: ONE raw state_call answer at block 9,636,512 decodes to the anchors fixture (SN51 0.11113324 TAO)", () => {
  const rec = JSON.parse(gunzipSync(readFileSync(fx("bt-rpc.json.gz"))).toString("utf8"));
  const meta = rec.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
  const call = builderFromMetadata(meta).buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  const decoded = call.value.dec(hexToBytes(readFileSync(fx("bt-alpha-prices-9636512.hex"), "utf8").trim()));
  const { data } = buildHistory({ head: H, specVersion: 497, samples: hist.samples.slice(0, -1).map((s) => ({ block: s.block, ts: s.ts, prices: s.prices.map(([netuid, p]) => ({ netuid, price: BigInt(Math.round(p * 1e9)) })) })).concat([{ block: H, ts: hist.headTs, prices: decoded }]) });
  assert.deepEqual(data.samples.at(-1).prices, hist.samples.at(-1).prices);
  assert.deepEqual(data.samples.at(-1).prices.find(([n]) => n === 51), [51, 0.11113324]);
});

test("frame: the archive samples, the anchors, and the snapshot only when it is newer than the head", () => {
  const f = historyFrame(hist, snap);
  assert.equal(f.t.length, 33);
  assert.equal(f.live, false, "the snapshot is the head block itself");
  assert.deepEqual(f.anchor30, { block: H - BLOCKS_30D, ts: hist.samples[0].ts });
  assert.equal(f.anchor7.block, H - BLOCKS_7D);
  const later = { data: { ...snap.data, network: { ...snap.data.network, block: H + 300 } }, ts: snap.ts + 3_600_000 };
  const g = historyFrame(hist, later);
  assert.equal(g.live, true);
  assert.equal(g.t.length, 34);
  assert.equal(g.blocks.at(-1), H + 300);
  assert.equal(historyFrame(hist, { ...later, ts: null }).live, false, "no block time, no live point");
  // a gap at an anchor: no anchor (n/a), never a neighbour's reading
  const gap = { ...hist, samples: hist.samples.filter((s) => s.block !== H - BLOCKS_7D) };
  assert.equal(historyFrame(gap, snap).anchor7, null);
  assert.equal(changesByNetuid(gap, snap).get(51).ch7, null);
});

test("top 10 by market cap with 7D and 30D: the Dec 2 values", () => {
  const { series } = topSeries(hist, snap);
  const want = [
    [51, "-0.6", "-4.8"], [64, "-12.4", null], [4, "-12.8", null], [8, "17.8", null], [53, "-2.8", null],
    [120, "-8.0", null], [44, "-15.9", null], [9, "7.0", "13.8"], [28, "-21.0", null], [3, "-22.4", null],
  ];
  assert.deepEqual(series.map((s) => s.netuid), want.map((w) => w[0]));
  for (const [n, c30, c7] of want) {
    const s = series.find((x) => x.netuid === n);
    assert.equal(pct1(s.ch30), c30, `SN${n} 30D`);
    if (c7) assert.equal(pct1(s.ch7), c7, `SN${n} 7D`);
    assert.equal(s.prices.length, 33);
    assert.ok(s.prices.every((p) => p !== null), `SN${n} has every reading`);
  }
  assert.equal(series[0].priceTao, 0.11113324);
  assert.equal(series[0].name, "lium.io");
  // with a newer snapshot, "now" is the snapshot's price and it is the last point
  const later = { data: { ...snap.data, network: { ...snap.data.network, block: H + 300 }, subnets: snap.data.subnets.map((r) => (r.netuid === 51 ? { ...r, priceTao: 0.12 } : r)) }, ts: snap.ts + 3_600_000 };
  const s51 = topSeries(hist, later).series.find((s) => s.netuid === 51);
  assert.equal(s51.prices.length, 34);
  assert.equal(s51.prices.at(-1), 0.12);
  const p30 = hist.samples[0].prices.find(([n]) => n === 51)[1];
  assert.equal(s51.ch30, 0.12 / p30 - 1);
});

test("registration filter: readings before a subnet's current registration are dropped and its anchors say new", () => {
  const all = changesByNetuid(hist, snap);
  const reReg = snap.data.subnets.filter((r) => r.registeredAt > H - BLOCKS_30D);
  assert.equal(reReg.length, 15, "15 netuids registered inside the window");
  for (const r of reReg) {
    const s = all.get(r.netuid);
    assert.equal(s.ch30, "new");
    if (r.registeredAt > H - BLOCKS_7D) assert.equal(s.ch7, "new");
    hist.samples.forEach((smp, i) => {
      if (smp.block < r.registeredAt) assert.equal(s.prices[i], null, `SN${r.netuid} at ${smp.block}`);
    });
  }
  const old = snap.data.subnets.filter((r) => r.registeredAt <= H - BLOCKS_30D);
  for (const r of old) assert.equal(typeof all.get(r.netuid).ch30, "number");
  assert.equal(all.size, 132);
});

test("stat tiles: Beat TAO 2 of 10, Average 30D -7.1%, Best SN8 +17.8%; Worst SN3 -22.4% in the table", () => {
  const { series } = topSeries(hist, snap);
  const t = multiplesTiles(series);
  assert.equal(`${t.up} of ${t.known}`, "2 of 10");
  assert.equal(t.total, 10);
  // the average of the 10 30-day changes, computed here from the series
  assert.equal(signedPct(t.avg, 1), "-7.1%");
  assert.ok(Math.abs(t.avg - series.reduce((s, x) => s + x.ch30, 0) / series.length) < 1e-12);
  assert.deepEqual([t.best.netuid, t.best.name, signedPct(t.best.ch30, 1)], [8, "Vanta", "+17.8%"]);
  assert.deepEqual([t.worst.netuid, t.worst.name, signedPct(t.worst.ch30, 1)], [3, "Teutonic", "-22.4%"]);
  // a subnet without a 30-day reading counts in neither side: "1 of 9"
  const partial = series.map((s) => (s.netuid === 8 ? { ...s, ch30: "new" } : s));
  const p = multiplesTiles(partial);
  assert.equal(`${p.up} of ${p.known}`, "1 of 9");
  assert.equal(p.best.netuid, 9);
  // none with a reading: n/a on the tiles
  const none = multiplesTiles(series.map((s) => ({ ...s, ch30: null })));
  assert.deepEqual([none.known, none.avg, none.best, none.worst], [0, null, null, null]);
});

test("the ten cards: real daily candles with the live price, each a link to its chart on the Terminal; no line, no shared axis", () => {
  const src = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/SubnetMultiples.tsx", import.meta.url), "utf8");
  assert.match(src, /<OpenOn key=\{x\.netuid\} n=\{x\.netuid\}/);
  assert.match(src, /<Shape /);
  assert.doesNotMatch(src, /ChartFigure|linePath|<svg|useChartWidth/);
  const tsx = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/BittensorSection.tsx", import.meta.url), "utf8");
  assert.match(tsx, /monthShape\(book\.points\(s\.netuid\), book\.at\)/);
  // thirty days of daily candles, what was left of the first day first and today's last; nothing drawn from too few readings
  const now = Date.parse("2026-12-30T09:00:00Z");
  const points = Array.from({ length: 24 * 40 }, (_, i) => [now - (24 * 40 - 1 - i) * 3_600_000, 0.1 + Math.sin(i / 50) / 100, null]);
  const shape = unpackShape(monthShape(points, now));
  assert.equal(shape.length, 31);
  assert.ok(shape.every((k) => k && k[1] >= Math.max(k[0], k[3]) && k[2] <= Math.min(k[0], k[3])));
  assert.equal(monthShape(points.slice(-30), now), "");
});

test("svg summary and table", () => {
  const { frame, series } = topSeries(hist, snap);
  // the grid's accessible name (never shown): one sentence from the tiles' numbers
  assert.equal(multiplesAnswer(series), "2 of the 10 largest subnets rose against TAO over 30 days; best SN8 Vanta +17.8%, worst SN3 Teutonic -22.4%.");
  const rows = multiplesTable(series, frame.t, frame.blocks, frame.live);
  assert.equal(rows.length, 33);
  assert.equal(rows[0].length, 12);
  assert.equal(rows.at(-1)[1], "9,636,512");
  assert.equal(rows.at(-1)[2], "0.1111");
  assert.ok(!/[–—]/.test(JSON.stringify(rows)));
});

test("screener rows and series reach the browser exactly as read, so each change is rounded once (SN3: -22.2477% reads -22.2%)", () => {
  const r = snap.data.subnets.find((s) => s.netuid === 3);
  const h = { netuid: 3, name: r.name, prices: [0.02, null, 0.0156], ch7: -0.0130, ch30: -0.222477, priceTao: 0.0156 };
  const row = screenerRow(r, h);
  assert.equal(row.ch30, -0.222477);
  assert.equal(signedPct(row.ch30, 1), "-22.2%");
  assert.equal(row.priceVsEma, r.priceVsEma);
  assert.equal(row.marketCapTao, r.marketCapTao);
  assert.equal(row.protectedDaysLeft, r.protectedDaysLeft);
  assert.ok(!("spark" in row), "no sparkline: the screener's 1M is a chart in the row's detail");
  assert.equal(screenerRow(r, undefined).ch30, undefined, "no history, no columns");
});

