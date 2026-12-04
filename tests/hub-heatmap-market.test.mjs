// The crypto heatmap's data (lib/hub/market.ts) on a real slice of CoinPaprika's answers of Dec 4, 2026 (03:14 UTC):
// GET /v1/tickers (its 220 highest ranked rows, the fields we read) and the five excluded tags
// (GET /v1/tags/{tag}?additional_fields=coins). The cache transform of hub-market-v1 and hub-market-tags-v1.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  COIN_ID,
  COMMODITY,
  EXCLUDED_TAGS,
  LISTED_OUT,
  MARKET_TOP,
  TICKERS_URL,
  TRACK,
  cleanText,
  coinLogoUrl,
  coinTracks,
  parseTagCoins,
  parseTickers,
  pickMarket,
  tagUrl,
} from "../lib/hub/market.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const RAW = JSON.parse(gunzipSync(readFileSync(fx("market-tickers-2026-12-04.json.gz"))).toString("utf8"));
const RAW_TAGS = JSON.parse(readFileSync(fx("market-tags-2026-12-04.json"), "utf8"));
const TICKERS = parseTickers(RAW);
const TAGS = Object.fromEntries(Object.keys(EXCLUDED_TAGS).map((t) => [t, parseTagCoins(RAW_TAGS[t])]));
const MARKET = pickMarket(TICKERS, TAGS);
const byId = (id) => TICKERS.find((t) => t.id === id);

test("the source: tickers in USD and the five tags, on CoinPaprika's API host; logos on its fixed image host", () => {
  assert.equal(TICKERS_URL, "https://api.coinpaprika.com/v1/tickers?quotes=USD");
  assert.equal(tagUrl("stablecoin"), "https://api.coinpaprika.com/v1/tags/stablecoin?additional_fields=coins");
  assert.deepEqual(Object.keys(EXCLUDED_TAGS), ["stablecoin", "wrapped-token", "liquid-staking-tokens-lst", "liquid-staking-derivatives-lsd", "liquid-restaking-tokens"]);
  assert.equal(coinLogoUrl("btc-bitcoin"), "https://static.coinpaprika.com/coin/btc-bitcoin/logo.png");
  for (const bad of ["", "BTC-bitcoin", "../etc", "btc/bitcoin", "a".repeat(65), "btc bitcoin", "btc%2fx"]) {
    assert.equal(COIN_ID.test(bad), false, bad);
    assert.throws(() => coinLogoUrl(bad));
  }
  // the hand list stays tiny, every entry with its reason in market.ts
  assert.ok(Object.keys(LISTED_OUT).length <= 3);
});

test("parseTickers: every usable row in rank order, untrusted text cleaned, BadData on a changed format", () => {
  assert.equal(RAW.length, 220);
  assert.equal(TICKERS.length, 220);
  for (let i = 1; i < TICKERS.length; i++) assert.ok(TICKERS[i].rank > TICKERS[i - 1].rank);
  assert.deepEqual(TICKERS[0], {
    id: "btc-bitcoin",
    sym: "BTC",
    name: "Bitcoin",
    rank: 1,
    price: 52262.04681930927,
    vol: 66446157377.106575,
    cap: 1051561560590,
    pc: [0.09000000357627869, -2.990000009536743, -2.640000104904175, -11.890000343322754, -14.789999961853027, -35.470001220703125],
    at: Date.parse("2026-12-04T03:09:05Z"),
  });
  // a row without a price, a cap, an id the logo route accepts or a rank is skipped; too few rows is BadData
  const broken = structuredClone(RAW);
  broken[0].quotes.USD.price = null;
  broken[1].id = "ETH/ethereum";
  broken[2].rank = 0;
  broken[3].quotes = {};
  const parsed = parseTickers(broken);
  assert.equal(parsed.length, 216);
  assert.ok(!parsed.some((t) => t.id === "btc-bitcoin"));
  assert.throws(() => parseTickers(RAW.slice(0, 150)), { name: "BadData" });
  assert.throws(() => parseTickers({ error: "rate limited" }), { name: "BadData" });
  assert.throws(() => parseTagCoins({ id: "stablecoin" }), { name: "BadData" });
  assert.deepEqual(parseTagCoins({ coins: ["usdt-tether", 5, "Bad ID", "dai-dai"] }), ["usdt-tether", "dai-dai"]);
  // names and symbols: control and bidi characters removed, spaces collapsed, capped with an ellipsis
  assert.equal(cleanText("Tron‮ix\u0000 \n Coin", 40), "Tronix Coin");
  assert.equal(cleanText("A".repeat(50), 12), `${"A".repeat(11)}…`);
  assert.equal(cleanText(42, 12), "");
  // a dash the page may not show (en, em, figure dash, minus sign) becomes a hyphen
  assert.equal(cleanText("Wrapped \u2013 Coin \u2014 X\u2212Y\u2012Z", 40), "Wrapped - Coin - X-Y-Z");
  // the real data's one CJK symbol passes through as it is
  assert.ok(TICKERS.some((t) => /[一-鿿]/.test(t.sym)));
});

test("coinTracks: wrapped, staked and bridged copies and dollar pegs track the larger coin; unrelated coins do not", () => {
  assert.deepEqual(TRACK, { lo: 0.95, hi: 1.5, tol: [0.3, 0.5, 0.5, 0.5, 0.6, 1.0] });
  const pairs = [
    ["wbnb-wrapped-bnb", "bnb-binance-coin"],
    ["khype-kinetiq-staked-hype", "hype-hyperliquid"],
    ["jitosol-jito-staked-sol", "sol-solana"],
    ["lbtc-lombard-staked-btc", "btc-bitcoin"],
    ["usdc-usd-coin", "usdt-tether"],
    ["xaut-tether-gold", "paxg-pax-gold"],
  ];
  for (const [copy, of] of pairs) assert.ok(coinTracks(byId(copy), byId(of)), `${copy} tracks ${of}`);
  // the two gold tokens do move together (both track gold), which is why pickMarket never treats one as the other's
  // copy: COMMODITY sets them aside, so PAX Gold and Tether Gold are judged the same way and both stay
  assert.deepEqual([...COMMODITY], ["paxg-pax-gold", "xaut-tether-gold"]);
  for (const [a, b] of [
    ["eth-ethereum", "btc-bitcoin"],
    ["xrp-xrp", "usdt-tether"],
    ["paxg-pax-gold", "btc-bitcoin"],
    ["ltc-litecoin", "bnb-binance-coin"],
  ]) {
    assert.ok(!coinTracks(byId(a), byId(b)), `${a} does not track ${b}`);
  }
});

test("pickMarket: the top 100 after the exclusions, rank order, changes as fractions", () => {
  assert.equal(MARKET_TOP, 100);
  const { coins, excluded } = MARKET;
  assert.equal(coins.length, 100);
  assert.equal(MARKET.total, 220);
  assert.equal(MARKET.updatedAt, Date.parse("2026-12-04T03:09:05Z"));
  assert.deepEqual(coins.slice(0, 8).map((c) => c.sym), ["BTC", "ETH", "BNB", "XRP", "SOL", "TRX", "HYPE", "ZEC"]);
  assert.equal(coins[99].id, "virtual-virtual-protocol");
  assert.equal(coins[99].rank, 150);
  for (let i = 1; i < coins.length; i++) assert.ok(coins[i].rank > coins[i - 1].rank);
  assert.deepEqual(coins[0], {
    id: "btc-bitcoin",
    sym: "BTC",
    name: "Bitcoin",
    rank: 1,
    price: 52262.04681930927,
    vol: 66446157377.106575,
    cap: 1051561560590,
    ch1h: 0.0009000000357627869,
    ch24h: -0.11890000343322754,
    ch7d: -0.1478999996185303,
  });
  // 50 left out above rank 150: by tag, by the hand list, or as a tracker; never kept as well
  assert.equal(excluded.length, 50);
  const kept = new Set(coins.map((c) => c.id));
  for (const e of excluded) assert.ok(!kept.has(e.id), e.id);
  const why = Object.fromEntries(excluded.map((e) => [e.id, e.why]));
  assert.equal(why["usdt-tether"], "stable");
  assert.equal(why["steth-lido-staked-ether"], "copy");
  assert.equal(why["wbtc-wrapped-bitcoin"], "copy");
  assert.equal(why["euroc-euro-coin"], "stable");
  assert.equal(why["reth-rocket-pool-eth"], "copy");
  // found by the data alone (no tag, not on the hand list)
  const tagged = new Set(Object.values(TAGS).flat());
  const tracked = excluded.filter((e) => !tagged.has(e.id) && !Object.hasOwn(LISTED_OUT, e.id)).map((e) => `${e.id}:${e.why}`);
  assert.deepEqual(tracked, [
    "usdc-usd-coin:stable",
    "wbeth-wrapped-beacon-eth:copy",
    "weeth-wrapped-eeth:copy",
    "usdf-falcon-finance:stable",
    "susde-ethena-staked-usde:stable",
    "eth-ethereum-token:copy",
    "khype-kinetiq-staked-hype:copy",
    "jitosol-jito-staked-sol:copy",
    "wbnb-wrapped-bnb:copy",
    "lbtc-lombard-staked-btc:copy",
    "jupsol-jupiter-staked-sol:copy",
    "wtrx-wrapped-trx:copy",
    "stkaave-staked-aave:copy",
    "btcb-bitcoin-avalanche-bridged-btcb:copy",
  ]);
  // gold is a coin of its own: PAX Gold and Tether Gold both stay (neither is the other's copy); no stablecoin or copy
  // symbol is kept
  assert.ok(kept.has("paxg-pax-gold") && kept.has("xaut-tether-gold"));
  assert.ok(!Object.hasOwn(why, "xaut-tether-gold") && !Object.hasOwn(why, "paxg-pax-gold"));
  for (const c of coins) assert.ok(!/^(USD|W(BTC|ETH|BNB|TRX)$|ST(ETH)?$)/.test(c.sym), c.sym);
});

test("pickMarket: without the tags every stablecoin but the dollar pegs found by tracking would stay, so the loader requires them", () => {
  const bare = pickMarket(TICKERS, {});
  assert.ok(bare.coins.some((c) => c.id === "usdt-tether"));
  assert.ok(!bare.coins.some((c) => c.id === "usdc-usd-coin"), "USDC still tracks USDT");
  assert.equal(pickMarket(TICKERS, TAGS, 10).coins.length, 10);
});
