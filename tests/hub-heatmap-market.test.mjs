// The crypto heatmap's data on a real read of Hyperliquid's info API: POST /info {"type":"metaAndAssetCtxs"}, the main
// dex, sent Dec 4, 2026 at 05:28:01.788 UTC (tests/fixtures/hub/hl-meta-ctxs-2026-12-04.json.gz, the answer as it
// came, 72,827 bytes). The cache transform of hub-marks-v5 (lib/hub/hyperliquid.ts parseMarks) and the heatmap's rule
// (lib/hub/market.ts marketCoins).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins, perThousand } from "../lib/hub/market.ts";

const RAW_TEXT = gunzipSync(readFileSync(new URL("./fixtures/hub/hl-meta-ctxs-2026-12-04.json.gz", import.meta.url))).toString("utf8");
const RAW = JSON.parse(RAW_TEXT);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const READ_AT = Date.parse("2026-12-04T05:28:01.788Z");
const MARKS = parseMarks(RAW);
const COINS = marketCoins(MARKS.coins);
const by = (name) => COINS.find((c) => c.coin === name);
const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test("the read: 235 perps in the universe, 56 delisted, every one of the 179 listed has a usable mark", () => {
  assert.equal(RAW_TEXT.length, 72_827);
  const [meta, ctxs] = RAW;
  assert.equal(meta.universe.length, 235);
  assert.equal(ctxs.length, 235);
  assert.equal(meta.universe.filter((u) => u.isDelisted).length, 56);
  assert.equal(MARKS.coins.length, 179);
  assert.equal(MARKS.listed, 179, "listed: every perp not delisted, the info line's N of 179");
  // Hyperliquid's order, names as they are
  assert.deepEqual(MARKS.coins.slice(0, 3).map((c) => c.coin), ["BTC", "ETH", "ATOM"]);
  assert.deepEqual(MARKS.coins.find((c) => c.coin === "BTC"), {
    coin: "BTC",
    markPx: 51667,
    midPx: 51666.5,
    prevDayPx: 57482,
    dayNtlVlm: 17263466830.33125,
    openInterest: 43651.50752,
  });
  // spot checks on three perps of the read: TAO (the TAO "Now" reads it), AXS and GALA
  for (const [coin, markPx, prevDayPx] of [
    ["TAO", 171.475, 176.97],
    ["AXS", 0.58493, 0.61634],
    ["GALA", 0.001321, 0.001334],
  ]) {
    const m = MARKS.coins.find((c) => c.coin === coin);
    assert.deepEqual([m.markPx, m.prevDayPx], [markPx, prevDayPx], coin);
  }
  // no delisted perp is kept
  const delisted = new Set(meta.universe.filter((u) => u.isDelisted).map((u) => u.name));
  assert.ok(!MARKS.coins.some((c) => delisted.has(c.coin)));
});

test("hub-marks-v5 stays small: every listed perp in about 22 KB (the answer is 73 KB; the Data Cache refuses 2 MB)", () => {
  const bytes = JSON.stringify({ data: MARKS, asOf: READ_AT }).length;
  // 19,328 before the mids (Dec 7, 2026: the heatmap and TAO show the mid, as the browser's live mids are); 22,352 with
  // TAO's small perp context (v4, Dec 14, 2026: the TAO perp panel, 113 bytes); 22,239 again since that panel went
  // (Dec 15, 2026), the same as v3
  assert.equal(bytes, 22_239);
  assert.deepEqual(Object.keys(MARKS).sort(), ["coins", "listed"]);
  assert.ok(bytes < 50_000);
  // the entry as marksCached stores it (lib/hub/sources.ts): the marks and the read time, one request, no funding rate
  // since the Perps tab went (Dec 21, 2026)
  const src = read("lib/hub/sources.ts");
  assert.match(src, /return sized\("marks", \{ data: parseMarks\(raw\), asOf \}\);/);
  assert.match(src, /\["hub-marks-v5"\]/);
  assert.equal((src.match(/type: "metaAndAssetCtxs"/g) || []).length, 1, "one metaAndAssetCtxs request");
  assert.deepEqual(Object.keys(MARKS.coins[0]).sort(), ["coin", "dayNtlVlm", "markPx", "midPx", "openInterest", "prevDayPx"]);
  assert.ok(MARKS.coins.every((c) => c.midPx > 0), "every listed perp had a mid on Dec 4");
});

test("the heatmap's rule: every listed perp with positive 24H volume, largest volume first", () => {
  assert.equal(COINS.length, 179, "all 179 listed perps traded on Dec 4");
  assert.equal(Math.min(...COINS.map((c) => c.vol)), 26393.221181);
  for (let i = 1; i < COINS.length; i++) assert.ok(COINS[i].vol <= COINS[i - 1].vol);
  assert.deepEqual(COINS.slice(0, 8).map((c) => c.coin), ["BTC", "ETH", "ZEC", "HYPE", "SOL", "NEAR", "STRK", "XRP"]);
  // price = the mid (what the live mids are), change = mid / prior mark - 1; OI in USD = open interest x mark
  const btc = by("BTC");
  assert.equal(btc.price, 51666.5);
  close(btc.ch24h, 51666.5 / 57482 - 1);
  assert.equal(btc.vol, 17263466830.33125);
  close(btc.oi, 43651.50752 * 51667);
  close(by("kPEPE").oi, 3950039052 * 0.003264);
  // a perp without volume, or whose volume or open interest could not be read, is left out of the map (it stays in the
  // marks, and the info line's N of M shows the gap); ties by name
  const zero = marketCoins([
    { coin: "B", markPx: 2, prevDayPx: 1, dayNtlVlm: 5, openInterest: 1 },
    { coin: "A", markPx: 2, prevDayPx: 1, dayNtlVlm: 5, openInterest: 1 },
    { coin: "Z", markPx: 2, prevDayPx: 1, dayNtlVlm: 0, openInterest: 9 },
    { coin: "Y", markPx: 2, prevDayPx: 1, dayNtlVlm: null, openInterest: 9 },
    { coin: "X", markPx: 2, prevDayPx: 1, dayNtlVlm: 5, openInterest: null },
    { coin: "W", markPx: 2, prevDayPx: 1, dayNtlVlm: 5, openInterest: 0 },
  ]);
  assert.deepEqual(zero.map((c) => c.coin), ["A", "B", "W"]);
  // a listed perp the marks could not read (SOL without a prior mark) is counted in listed, not shown
  const bad = structuredClone(RAW);
  bad[1][bad[0].universe.findIndex((u) => u.name === "SOL")].prevDayPx = "0.0";
  const badMarks = parseMarks(bad);
  assert.deepEqual([marketCoins(badMarks.coins).length, badMarks.listed], [178, 179]);
});

test("why not the top 100 by volume: the rest hold 0.07% of the volume, but 11 are in the top 100 by open interest", () => {
  const total = COINS.reduce((s, c) => s + c.vol, 0);
  const rest = COINS.slice(100);
  assert.equal(rest.length, 79);
  assert.equal(((rest.reduce((s, c) => s + c.vol, 0) / total) * 100).toFixed(2), "0.07");
  const oiRank = new Map([...COINS].sort((a, b) => b.oi - a.oi).map((c, i) => [c.coin, i + 1]));
  const inOiTop = rest.filter((c) => oiRank.get(c.coin) <= 100).map((c) => c.coin);
  assert.equal(inOiTop.length, 11);
  assert.equal(oiRank.get("SYRUP"), 67);
  assert.ok(inOiTop.includes("SYRUP"));
});

test("names are Hyperliquid's own; the k perps trade 1,000 of the token", () => {
  const k = COINS.map((c) => c.coin).filter((c) => perThousand(c) !== null);
  assert.deepEqual(k.sort(), ["kBONK", "kFLOKI", "kLUNC", "kNEIRO", "kPEPE", "kSHIB"]);
  for (const c of COINS) assert.match(c.coin, /^[A-Za-z0-9]{1,20}$/);
  assert.equal(by("kPEPE").price, 0.003264, "per 1,000 PEPE");
  assert.deepEqual(k.map(perThousand).sort(), ["BONK", "FLOKI", "LUNC", "NEIRO", "PEPE", "SHIB"]);
  assert.equal(perThousand("BTC"), null);
  assert.equal(perThousand("kaito"), null);
});
