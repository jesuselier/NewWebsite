// TAO and BTC daily closes before Hyperliquid listed TAO (Jesus, Dec 15, 2026: "for TAO DCA can we go further back,
// 2022 for the ALL", then "same for TAO BTC"): the committed seed lib/hub/taoEarly.ts, written by
// scripts/build-tao-early.mjs from MEXC's spot TAO/USDT and BTC/USDT daily klines. Its shape, that it has a close for
// every day and meets Hyperliquid's first TAO candle with no gap and no overlap, a few closes checked by hand against
// MEXC's answer of Dec 15, 2026, and its BTC closes against Hyperliquid's own BTC candles (tests/fixtures/hub). Since
// "tao price & tao vs btc should be the same" (Dec 15, 2026) also TAO's open, high, low and volume: whole candles.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { DAY_MS, parseCandles } from "../lib/hub/candles.ts";
import { dcaSeries } from "../lib/hub/dca.ts";
import { EARLY_BTC, EARLY_D0, EARLY_FETCHED, EARLY_SOURCE, EARLY_TAO, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO_OPEN, EARLY_TAO_VOL } from "../lib/hub/taoEarly.ts";
import { taoDec2 } from "./hub-bt-fixtures.mjs";

const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const iso = (d) => new Date(d * DAY_MS).toISOString().slice(0, 10);
const at = (arr, isoDay) => arr[day(isoDay) - EARLY_D0];
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));

test("shape: 352 UTC days from Mar 4, 2023 (MEXC's first full TAO day) to Feb 18, 2024, a close for every day", () => {
  assert.ok(Number.isInteger(EARLY_D0));
  assert.equal(iso(EARLY_D0), "2023-03-04");
  assert.equal(EARLY_TAO.length, 352);
  assert.equal(EARLY_BTC.length, EARLY_TAO.length);
  assert.equal(iso(EARLY_D0 + EARLY_TAO.length - 1), "2024-02-18");
  // no gap: every entry is a real positive price, never null, 0 or NaN
  for (const arr of [EARLY_TAO, EARLY_BTC]) {
    assert.ok(Array.isArray(arr));
    for (let i = 0; i < arr.length; i++) assert.ok(typeof arr[i] === "number" && Number.isFinite(arr[i]) && arr[i] > 0, `${iso(EARLY_D0 + i)}: ${arr[i]}`);
  }
  // nothing in 2022: there is no real traded TAO price there to show
  assert.ok(iso(EARLY_D0) > "2022-12-31");
  assert.match(EARLY_SOURCE, /^MEXC spot TAO\/USDT and BTC\/USDT daily closes/);
  assert.equal(EARLY_FETCHED, "2026-12-15");
});

test("seam: the seed ends the day before Hyperliquid's first TAO candle, and its last closes sit next to Hyperliquid's", () => {
  const hl = dcaSeries(taoDec2().candles);
  assert.equal(iso(hl.d0), "2024-02-19");
  assert.equal(EARLY_D0 + EARLY_TAO.length, hl.d0, "no gap and no overlap");
  // MEXC's Feb 18, 2024 close 637.31 against Hyperliquid's Feb 19 close 641.11 (MEXC's own Feb 19 close was 639.32)
  assert.ok(Math.abs(EARLY_TAO.at(-1) / hl.c[0] - 1) < 0.01);
  const hlBtc = new Map(parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles).map((k) => [k[0] / DAY_MS, k[4]]));
  assert.ok(Math.abs(EARLY_BTC.at(-1) / hlBtc.get(day("2024-02-18")) - 1) < 0.005);
});

test("spot closes, as MEXC answered on Dec 15, 2026", () => {
  assert.equal(at(EARLY_TAO, "2023-03-04"), 101);
  assert.equal(at(EARLY_BTC, "2023-03-04"), 22346.7);
  // the low of the span
  assert.equal(at(EARLY_TAO, "2023-05-15"), 33.88);
  assert.equal(Math.min(...EARLY_TAO), 33.88);
  assert.equal(at(EARLY_TAO, "2023-10-24"), 66.89);
  assert.equal(at(EARLY_BTC, "2023-10-24"), 33924.62);
  assert.equal(at(EARLY_TAO, "2024-01-01"), 275);
  assert.equal(at(EARLY_BTC, "2024-01-01"), 44179.55);
  // the high of the span, three days before its end
  assert.equal(at(EARLY_TAO, "2024-02-15"), 670.1);
  assert.equal(Math.max(...EARLY_TAO), 670.1);
  assert.equal(at(EARLY_TAO, "2024-02-18"), 637.31);
  assert.equal(at(EARLY_BTC, "2024-02-18"), 52136.55);
  // TAO/BTC is the two closes of one exchange and one day
  assert.equal((at(EARLY_TAO, "2024-02-18") / at(EARLY_BTC, "2024-02-18")).toFixed(6), "0.012224");
});

test("sane: no daily close moves more than TAO's largest (30.4%, Oct 24, 2023) or BTC's (10.3%), and BTC agrees with Hyperliquid's", () => {
  const moves = (arr) => arr.slice(1).map((c, i) => Math.abs(c / arr[i] - 1));
  assert.ok(Math.max(...moves(EARLY_TAO)) < 0.31);
  assert.ok(Math.max(...moves(EARLY_BTC)) < 0.11);
  // MEXC's BTC against Hyperliquid's BTC daily closes on the same 352 days: median 0.045%, largest 0.23% (Dec 15, 2026)
  const hlBtc = new Map(parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles).map((k) => [k[0] / DAY_MS, k[4]]));
  const diffs = EARLY_BTC.map((c, i) => Math.abs(c / hlBtc.get(EARLY_D0 + i) - 1)).sort((a, b) => a - b);
  assert.equal(diffs.length, 352);
  assert.ok(diffs[176] < 0.001, `median ${diffs[176]}`);
  assert.ok(diffs.at(-1) < 0.005, `largest ${diffs.at(-1)}`);
});

test("TAO's candles: an open, high, low and volume for each of the 352 days, whole by parseCandles' rules, each open the day before's close", () => {
  for (const arr of [EARLY_TAO_OPEN, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO_VOL]) assert.equal(arr.length, EARLY_TAO.length);
  // parseCandles is what Hyperliquid's candles pass: the seed's, as rows, pass it too
  const rows = EARLY_TAO.map((c, i) => ({ t: (EARLY_D0 + i) * DAY_MS, o: EARLY_TAO_OPEN[i], h: EARLY_TAO_HIGH[i], l: EARLY_TAO_LOW[i], c, v: EARLY_TAO_VOL[i] }));
  assert.equal(parseCandles(rows).length, 352);
  for (let i = 0; i < 352; i++) {
    const d = iso(EARLY_D0 + i);
    assert.ok(EARLY_TAO_HIGH[i] >= Math.max(EARLY_TAO_OPEN[i], EARLY_TAO[i]) && EARLY_TAO_LOW[i] <= Math.min(EARLY_TAO_OPEN[i], EARLY_TAO[i]), d);
    assert.ok(EARLY_TAO_LOW[i] > 0 && EARLY_TAO_VOL[i] > 0, d);
    // MEXC trades through the night: each day opens at the day before's close (the first at the listing day's, 100.48)
    if (i > 0) assert.equal(EARLY_TAO_OPEN[i], EARLY_TAO[i - 1], d);
  }
  assert.equal(EARLY_TAO_OPEN[0], 100.48);
});

test("TAO's candles, as MEXC answered on Dec 15, 2026: the first and last day, the span's highest and lowest trade", () => {
  const k = (isoDay) => [EARLY_TAO_OPEN, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO, EARLY_TAO_VOL].map((a) => at(a, isoDay));
  assert.deepEqual(k("2023-03-04"), [100.48, 106.97, 95, 101, 41397.29]);
  assert.deepEqual(k("2024-02-18"), [655.84, 664.17, 620.02, 637.31, 15613.37]);
  // the lowest trade: a wick on May 8, 2023 from 42.63 to a 40.73 close (Bitget's low that day was 33.00)
  assert.deepEqual(k("2023-05-08"), [42.63, 44.5, 29, 40.73, 12664.37]);
  assert.equal(Math.min(...EARLY_TAO_LOW), 29);
  // the highest: Feb 16, 2024 (Gate's 700, Bitget's 699); Oct 24, 2023 is MEXC's 70 where Gate printed a 100 wick
  assert.equal(at(EARLY_TAO_HIGH, "2024-02-16"), 698);
  assert.equal(Math.max(...EARLY_TAO_HIGH), 698);
  assert.deepEqual(k("2023-10-24").slice(0, 4), [51.3, 70, 51.07, 66.89]);
  // 4.97M TAO traded on MEXC over the 352 days
  assert.equal(Math.round(EARLY_TAO_VOL.reduce((a, b) => a + b, 0)), 4968395);
});

test("pure and generated: no import, no fetch, no host; the committed script is what writes it", () => {
  const text = read("lib/hub/taoEarly.ts");
  assert.ok(text.startsWith("// GENERATED by scripts/build-tao-early.mjs"));
  assert.ok(!/^\s*import\b|\brequire\(|\bfetch\(|https?:\/\//m.test(text));
  const script = read("scripts/build-tao-early.mjs");
  assert.ok(script.includes('new URL("../lib/hub/taoEarly.ts", import.meta.url)'));
  assert.ok(script.includes("https://api.mexc.com/api/v3/klines"));
  // the script checks TAO's candles before it writes them
  assert.ok(script.includes("function candleParts(") && /candleParts\("MEXC TAOUSDT"/.test(script));
  for (const name of ["EARLY_TAO_OPEN", "EARLY_TAO_HIGH", "EARLY_TAO_LOW", "EARLY_TAO_VOL"]) assert.ok(script.includes(`export const ${name}: readonly number[]`), name);
});
