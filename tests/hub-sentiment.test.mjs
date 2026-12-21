// Hyperliquid's BTC daily closes as the hub keeps them (lib/hub/btcDaily.ts, the entry hub-hl-btc-1d-v3 in
// lib/hub/sources-sentiment.ts), on the real Dec 3, 2026 read (tests/fixtures/hub, 21:47 UTC), and the Trending panel's
// Perps and ETH/BTC lines in Sources and method. (Fear & Greed, tested here until Dec 21, 2026, went for Trending.)
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseCandles } from "../lib/hub/candles.ts";
import { btcDays } from "../lib/hub/btcDaily.ts";
import { SENTIMENT_DEFINITIONS } from "../lib/hub/definitions.ts";

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const DAY = 86_400_000;
const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY;

const BTC = btcDays(parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles));

test("btcDays: Hyperliquid's BTC daily closes, traded days only (from Feb 26, 2023), [day, close] only, no gaps", () => {
  // the series starts Aug 19, 2020, but its first 921 candles have no volume and no trades (filled in): left out
  const raw = gz("hl-btc-1d-2026-12-03.json.gz").candles;
  assert.equal(raw.length, 2298);
  assert.equal(raw.findIndex((k) => Number(k.v) > 0), 921);
  assert.ok(raw.slice(0, 921).every((k) => Number(k.v) === 0 && k.n === 0));
  assert.equal(BTC.length, 2298 - 921);
  assert.deepEqual(BTC[0], [day("2023-02-26"), 23550]);
  assert.deepEqual(BTC.at(-1), [day("2026-12-03"), 53828]);
  for (let i = 1; i < BTC.length; i++) assert.equal(BTC[i][0] - BTC[i - 1][0], 1);
});

test("the BTC entry is small: the closes alone, about 20 KB", () => {
  const btc = JSON.stringify({ data: { days: BTC }, asOf: Date.parse("2026-12-03T21:47:23Z") }).length;
  assert.ok(btc < 25_000 && btc > 15_000, `btc ${btc}`);
  const src = readFileSync(new URL("../lib/hub/sources-sentiment.ts", import.meta.url), "utf8");
  assert.match(src, /sized\("btc-1d", \{ data: \{ days: btcDays\(parseCandles\(raw\)\) \}, asOf: now \}\)/);
});

test("Sources and method lines: plain words, no dashes", () => {
  assert.deepEqual(SENTIMENT_DEFINITIONS.map((d) => d.term), ["Funding", "Perps totals", "ETH/BTC"]);
  for (const d of SENTIMENT_DEFINITIONS) assert.ok(!/[–—]/.test(d.text) && d.text.length < 140, d.text);
});

test("Fear & Greed is off the hub (Jesus, Dec 21, 2026): no reading, no chart, no word of it in what the page shows", () => {
  const root = new URL("../", import.meta.url);
  for (const f of ["lib/hub/fng.ts", "lib/hub/cycle.ts", "lib/hub/charts/sentiment.ts", "app/(swarm)/swarm/hub/_components/charts/SentimentChart.tsx"]) {
    assert.ok(!existsSync(new URL(f, root)), f);
  }
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  for (const dir of ["lib/hub/", "app/(swarm)/swarm/hub/"]) {
    for (const f of readdirSync(new URL(dir, root), { recursive: true })) {
      if (!/\.(ts|tsx|css)$/.test(f)) continue;
      assert.ok(!/\bfear\b|\bgreed\b|\bfng\b|alternative\.me/i.test(strip(readFileSync(new URL(dir + f, root), "utf8"))), `${dir}${f}`);
    }
  }
});
