import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import * as hyperliquidModule from "../lib/hub/hyperliquid.ts";
import { shownPx } from "../lib/hub/market.ts";
// the marks without taoPerp since the TAO perp panel went (Dec 15, 2026; hub-marks-v5 since Dec 16); the whale read's
// parsers and their pins (hub-whale-candidates-v3, hub-whales-v6) went once nothing read it (release candidate rel7,
// Dec 15, 2026)
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { marketCoins } from "../lib/hub/market.ts";
import { marketAnswer, marketStats, marketTable, marketTiles, moverLists } from "../lib/hub/charts/heatmap.ts";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url), "utf8"));
const META = fixture("hl-meta-ctxs.json");
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test("marks: every listed perp by name with its mark, prior mark, volume and OI; the Market pulse parser is gone", () => {
  const { coins, listed } = parseMarks(META);
  const [meta, ctxs] = META;
  // the small fixture lists 7 perps, MATIC delisted
  assert.deepEqual(coins.map((c) => c.coin), ["BTC", "ETH", "SOL", "AVAX", "TAO", "HYPE"]);
  assert.equal(listed, 6, "listed counts the perps that are not delisted");
  const tao = coins.find((c) => c.coin === "TAO");
  const ctx = ctxs[meta.universe.findIndex((u) => u.name === "TAO")];
  assert.deepEqual(tao, {
    coin: "TAO",
    markPx: Number(ctx.markPx),
    midPx: Number(ctx.midPx),
    prevDayPx: Number(ctx.prevDayPx),
    dayNtlVlm: Number(ctx.dayNtlVlm),
    openInterest: Number(ctx.openInterest),
  });
  close(tao.markPx / tao.prevDayPx - 1, Number(ctx.markPx) / Number(ctx.prevDayPx) - 1);
  // a book without a mid (null, "0", missing): no midPx, the mark stands in (lib/hub/market.ts shownPx)
  for (const midPx of [null, "0", undefined, "x"]) {
    const c2 = structuredClone(ctxs);
    c2[meta.universe.findIndex((u) => u.name === "TAO")].midPx = midPx;
    const t2 = parseMarks([meta, c2]).coins.find((c) => c.coin === "TAO");
    assert.equal("midPx" in t2, false, String(midPx));
    assert.equal(shownPx(t2), Number(ctx.markPx));
  }
  assert.equal(shownPx(tao), Number(ctx.midPx), "the mid when there is one");
  for (const gone of ["parsePulse", "PULSE_COINS", "explorerUrl", "EXPLORER_URL", "WHALE_POSITIONS_KEPT"]) assert.ok(!(gone in hyperliquidModule), gone);
});

test("marks: each context is paired with its own name, so a reordered universe gives the same perps", () => {
  const [meta, ctxs] = structuredClone(META);
  const order = meta.universe.map((_, i) => i).reverse();
  const shuffled = [{ ...meta, universe: order.map((i) => meta.universe[i]) }, order.map((i) => ctxs[i])];
  const byName = (d) => [...d.coins].sort((a, b) => (a.coin < b.coin ? -1 : 1));
  assert.deepEqual(byName(parseMarks(shuffled)), byName(parseMarks(META)));
});

test("marks: a delisted perp, or one without a finite positive mark and prior mark, is skipped (no oracle stands in)", () => {
  const [meta, ctxs] = structuredClone(META);
  const at = (name) => meta.universe.findIndex((u) => u.name === name);
  meta.universe[at("TAO")].isDelisted = true;
  ctxs[at("AVAX")].markPx = null;
  ctxs[at("ETH")].openInterest = "x";
  const first = parseMarks([meta, ctxs]);
  assert.deepEqual(first.coins.map((c) => c.coin), ["BTC", "ETH", "SOL", "HYPE"]);
  // AVAX is listed but has no mark: it counts as listed, so the heatmap can say it shows 4 of 5
  assert.equal(first.listed, 5);
  // an unreadable open interest or volume keeps the perp's mark (the TAO "Now" needs only the mark); only that field
  // is null, and the heatmap leaves the perp out
  const eth = first.coins.find((c) => c.coin === "ETH");
  assert.equal(eth.openInterest, null);
  assert.equal(eth.markPx, Number(ctxs[at("ETH")].markPx));
  ctxs[at("BTC")].dayNtlVlm = "-1";
  assert.equal(parseMarks([meta, ctxs]).coins.find((c) => c.coin === "BTC").dayNtlVlm, null);
  ctxs[at("SOL")].prevDayPx = "0";
  ctxs[at("ETH")].openInterest = "0";
  assert.deepEqual(parseMarks([meta, ctxs]).coins.map((c) => c.coin), ["BTC", "ETH", "HYPE"]);
  assert.equal(parseMarks([meta, ctxs]).coins.find((c) => c.coin === "ETH").openInterest, 0);
  // a name the hub would not show as it is (not letters and digits, or no capital or digit) is skipped
  const [m2, c2] = structuredClone(META);
  m2.universe[0].name = "BTC/USD";
  m2.universe[1].name = "other";
  assert.deepEqual(parseMarks([m2, c2]).coins.map((c) => c.coin), ["SOL", "AVAX", "TAO", "HYPE"]);
});

test("marks: answers it cannot trust throw, and so does one where under half the listed perps can be read", () => {
  assert.throws(() => parseMarks(null), { name: "BadData" });
  assert.throws(() => parseMarks([{ universe: [] }]), { name: "BadData" });
  assert.throws(() => parseMarks([{ universe: [{ name: "TAO" }] }, []]), { name: "BadData" });
  assert.throws(() => parseMarks([{ universe: [{ name: "TAO" }] }, [{ markPx: "0", oraclePx: "184" }]]), { name: "BadData" });
  const [meta, ctxs] = structuredClone(META);
  for (const c of ctxs.slice(0, 5)) delete c.prevDayPx;
  assert.throws(() => parseMarks([meta, ctxs]), /only 2 of 6 listed perps/);
});

// ---------- Market track, B5 (Dec 14, 2026): hub-marks-v4 (TAO's perp context, gone with the TAO perp panel on Dec 15,
// 2026; the key is hub-marks-v5 since Dec 16, 2026)

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const hash = (x) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

/** The crypto heatmap's derived output (what MarketHeatmap.tsx renders from), as the base commit computed it. */
function heatmapOut(m) {
  const coins = marketCoins(m.coins);
  return {
    coins,
    stats: [marketStats(coins, "vol"), marketStats(coins, "oi")],
    movers: moverLists(coins),
    tiles: [marketTiles(coins, "vol"), marketTiles(coins, "oi")],
    table: marketTable(coins),
    answer: [marketAnswer(coins, "vol"), marketAnswer(coins, "oi")],
  };
}

test("marks without the TAO perp context: parseMarks is v3's again, and the crypto heatmap's derived output is the base commit's (bc9a5d7), on both reads", () => {
  // sha256 of the base commit's parseMarks output and of the heatmap's derived output (tiles, stats, movers, table,
  // answers), computed at bc9a5d7, before v4 added taoPerp (Dec 14, 2026); the field went with the TAO perp panel
  // (Dec 15, 2026), so parseMarks returns exactly the coins and the count again, and the heatmap renders as before
  const BASE = {
    "hl-meta-ctxs-2026-12-04.json.gz": ["18e425f90e253fa2", "839e1b67c6b7e1cc"],
    "hl-meta-ctxs-2026-12-14.json.gz": ["eb0e0c2364fab093", "8b1a49f52bfbd686"],
  };
  for (const [f, [data, derived]] of Object.entries(BASE)) {
    const m = parseMarks(gz(f));
    assert.deepEqual(Object.keys(m).sort(), ["coins", "listed"], f);
    assert.equal(hash(m), data, `${f}: the coins and the count are v3's`);
    assert.equal(hash(heatmapOut(m)), derived, `${f}: the heatmap renders as before`);
  }
  // an entry cached before the field went still reads the same: nothing reads taoPerp
  const old = { ...parseMarks(gz("hl-meta-ctxs-2026-12-14.json.gz")), taoPerp: { funding: 0.0000125, premium: -0.0005053227, oraclePx: 148.42, dayBaseVlm: 13136.124, maxLeverage: 5 } };
  assert.equal(hash(heatmapOut(old)), BASE["hl-meta-ctxs-2026-12-14.json.gz"][1]);
});
