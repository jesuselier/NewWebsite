// The crypto Bubbles by market cap (Jesus, Dec 17, 2026: "put top 100 coins by market cap only on crypto bubblemaps",
// "I should see the biggest losers and biggest gainers there"; CoinGecko approved as the source). On a real answer of
// CoinGecko's /coins/markets (tests/fixtures/hub/cg-markets-2026-12-17.json.gz: the 250 largest by market cap in US
// dollars, fetched Dec 17, 2026 at 16:17:55 UTC with the request lib/hub/coingecko.ts makes): the parse, every coin the
// rule leaves out and why, the pool of 100 real coins, its biggest gainers and losers, the tiles, the set each tier
// draws (the 10 movers on phones too), the first packing at the hub's plot widths with the ad bubble, the logos, the How
// to read this text, and the page's side (the size switch, the source line, the fallback to the perps).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  CG_COPIES,
  CG_LEFT_OUT,
  CG_MARKETS_URL,
  CG_MOVERS,
  CG_POOL,
  cgAsOf,
  cgField,
  cgKey,
  cgMovers,
  cgPool,
  cgTiles,
  dollarPeg,
  fixedPrice,
  leftOut,
  parseMarkets,
  realCoins,
} from "../lib/hub/coingecko.ts";
import {
  BUBBLE_AD_HOW,
  BUBBLE_TIERS,
  COIN_AD_HOW,
  COIN_DOWN_HOW,
  COIN_MOVER_WORDS,
  COIN_MOVERS,
  COIN_POOL,
  bubbleHow,
  bubbleTier,
  coinBubbleHow,
  coinHow,
} from "../lib/hub/charts/bubbleView.ts";
import {
  bubbleAnswer,
  bubbleRadius,
  bubbleSet,
  coinMark,
  isSettled,
  makeBody,
  ruleWeight,
  seedPack,
  shownMove,
  sizeRule,
  solveScale,
  step,
  worstOverlap,
} from "../lib/hub/charts/bubbles.ts";
import { MOVER_ROWS } from "../lib/hub/charts/heatmap.ts";
import { CG_LOGOS, COIN_LOGOS, COIN_LOGO_DIR } from "../lib/hub/coinLogos.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const C = `${HUB}_components/charts/`;

const RAW = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/cg-markets-2026-12-17.json.gz", import.meta.url))).toString("utf8"));
const ARRIVED = Date.parse("2026-12-17T16:17:55Z");
const COINS = parseMarkets(RAW);
const POOL = cgPool(COINS);
const FIELD = cgField(RAW, ARRIVED);

/** Every coin of the 250 the rule leaves out, in market cap order, and why (reviewed by hand on Dec 17, 2026). */
const LEFT_OUT_DEC17 = {
  tether: "stable",
  "usd-coin": "stable",
  "figure-heloc": "asset",
  usds: "stable",
  "ethena-usde": "stable",
  dai: "stable",
  "tether-gold": "asset",
  "ripple-usd": "stable",
  "global-dollar": "stable",
  "paypal-usd": "stable",
  "hashnote-usyc": "asset",
  "ondo-us-dollar-yield": "asset",
  "spiko-amundi-overnight-swap-fund-eur": "asset",
  "blackrock-usd-institutional-digital-liquidity-fund": "asset",
  "usd1-wlfi": "stable",
  "united-stables": "stable",
  "pax-gold": "asset",
  "open-usd": "stable",
  "falcon-finance": "stable",
  usdd: "stable",
  bfusd: "stable",
  usdgo: "stable",
  "superstate-short-duration-us-government-securities-fund-ustb": "asset",
  gho: "stable",
  sofiusd: "stable",
  "janus-henderson-anemoy-aaa-clo-fund": "asset",
  "usual-usd": "stable",
  "euro-coin": "stable",
  "true-usd": "stable",
  eutbl: "asset",
  "kinesis-gold": "asset",
  ousg: "asset",
  safo: "asset",
  apxusd: "stable",
  onyc: "asset",
  "first-digital-usd": "stable",
  "midas-fasanara-global-open": "asset",
  "tradable-na-rent-financing-platform-sstn": "asset",
  frax: "stable",
  usa: "stable",
  usx: "stable",
  "societe-generale-forge-eurcv": "stable",
  "spiko-us-t-bills-money-market-fund": "asset",
  "nvidia-bstocks": "asset",
  ylds: "stable",
  "nest-blackopal-liquidstone-ii-vault": "asset",
  "tradable-apac-diversified-finance-provider-sstn": "asset",
  "re-protocol-reusd": "stable",
  "kinesis-silver": "asset",
  gusd: "stable",
  "nvidia-xstock": "asset",
  "cash-4": "stable",
  "tradable-latam-fintech-sstn": "asset",
  crvusd: "stable",
  jpysc: "stable",
  "spacex-bstocks-tokenized-stock": "asset",
  "astherus-usdf": "stable",
  apyusd: "stable",
  "circle-internet-group-bstock": "asset",
  "theo-short-duration-us-treasury-fund": "asset",
  "tradable-singapore-fintech-ssl-2": "asset",
  "alpha-bulgaria-warrants": "asset",
  "tradable-latam-middle-market-lender-sstl": "asset",
  "agora-dollar": "stable",
  "3jane-usd3": "stable",
  "securitize-tokenized-aaa-clo-fund": "asset",
  "tradable-na-third-party-online-merchant-sstn": "asset",
  "circle-xstock": "asset",
  "tradable-singapore-fintech-ssl": "asset",
  "unity-usd": "stable",
  usdai: "stable",
  "strategy-pp-variable-xstock": "asset",
  "allunity-chf": "stable",
  "avant-usd": "stable",
  "microstrategy-xstock": "asset",
};

// ---------- the request and the parse

test("the request: one GET of CoinGecko's markets, by market cap in US dollars, 250 rows, with the 1H, 24H and 7D changes", () => {
  const u = new URL(CG_MARKETS_URL);
  assert.equal(u.protocol, "https:");
  assert.equal(u.host, "api.coingecko.com");
  assert.equal(u.pathname, "/api/v3/coins/markets");
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    vs_currency: "usd",
    order: "market_cap_desc",
    per_page: "250",
    page: "1",
    sparkline: "false",
    price_change_percentage: "1h,24h,7d",
  });
  assert.ok(!/key|token/i.test(CG_MARKETS_URL), "no key");
  // the fixture is that request's answer: 250 rows, the largest first
  assert.equal(RAW.length, 250);
  assert.equal(RAW[0].id, "bitcoin");
});

test("parseMarkets: the 250 coins, largest market cap first, fractions, symbols in capitals, no image URL", () => {
  assert.equal(COINS.length, 250);
  for (let i = 1; i < COINS.length; i++) assert.ok(COINS[i - 1].mcap >= COINS[i].mcap, `${COINS[i].id} out of order`);
  assert.deepEqual(Object.keys(COINS[0]).sort(), ["at", "d7", "h1", "h24", "id", "mcap", "name", "price", "sym", "vol"]);
  const btc = COINS[0];
  assert.deepEqual([btc.id, btc.sym, btc.name], ["bitcoin", "BTC", "Bitcoin"]);
  const row = RAW[0];
  assert.equal(btc.price, row.current_price);
  assert.equal(btc.mcap, row.market_cap);
  assert.ok(Math.abs(btc.h24 - row.price_change_percentage_24h_in_currency / 100) < 1e-12);
  assert.ok(Math.abs(btc.h1 - row.price_change_percentage_1h_in_currency / 100) < 1e-12);
  assert.ok(Math.abs(btc.d7 - row.price_change_percentage_7d_in_currency / 100) < 1e-12);
  assert.equal(btc.at, Date.parse(row.last_updated));
  for (const c of COINS) {
    assert.equal(c.sym, c.sym.toUpperCase(), c.id);
    assert.ok(!/[\p{Cc}\p{Cf}]/u.test(c.sym + c.name), `${c.id}: a format character`);
  }
  assert.ok(!JSON.stringify(COINS).includes("coingecko.com"), "the image URLs are dropped");
});

test("parseMarkets: an error, a 429's body, a changed format or junk throws (the browser keeps its coins or shows the perps)", () => {
  assert.throws(() => parseMarkets({ status: { error_code: 429, error_message: "You've exceeded the Rate Limit." } }));
  assert.throws(() => parseMarkets({ error: "coin not found" }));
  assert.throws(() => parseMarkets(null));
  assert.throws(() => parseMarkets("Throttled"));
  assert.throws(() => parseMarkets([]));
  assert.throws(() => parseMarkets([{ id: "bitcoin" }, 1, "x"]));
  // fewer than half readable: a changed format
  assert.throws(() => parseMarkets(RAW.map((r, i) => (i % 3 ? { ...r, market_cap: String(r.market_cap) } : r))));
  assert.throws(() => cgField({ status: { error_code: 429 } }, ARRIVED));
  // a bad row is left out, never guessed; a repeated id counted once
  const rows = [RAW[0], { ...RAW[1], current_price: 0 }, { ...RAW[2], market_cap: null }, { ...RAW[3], id: "Bad Id" }, RAW[0], RAW[4], RAW[5], RAW[6]];
  assert.deepEqual(parseMarkets(rows).map((c) => c.id), ["bitcoin", RAW[4].id, RAW[5].id, RAW[6].id]);
  // a missing change is null, not 0
  const [c] = parseMarkets([{ ...RAW[0], price_change_percentage_1h_in_currency: null, price_change_percentage_7d_in_currency: undefined }]);
  assert.deepEqual([c.h1, c.d7], [null, null]);
});

// ---------- what is left out

test("left out of the 250 of Dec 17, 2026: 40 stablecoins and 35 tokenized assets, exactly these; no copy in CoinGecko's list", () => {
  const out = Object.fromEntries(COINS.map((c) => [c.id, leftOut(c)]).filter(([, w]) => w));
  assert.deepEqual(out, LEFT_OUT_DEC17);
  const n = (w) => Object.values(out).filter((x) => x === w).length;
  assert.deepEqual([n("stable"), n("asset"), n("copy")], [40, 35, 0]);
  // Jesus's examples, as CoinGecko lists them that day
  for (const id of ["tether", "usd-coin", "tether-gold", "pax-gold", "blackrock-usd-institutional-digital-liquidity-fund", "hashnote-usyc", "ondo-us-dollar-yield", "figure-heloc"]) {
    assert.ok(out[id], id);
  }
  // the curated list is small, and each of its ids was in the answer (none is dead weight)
  assert.ok(Object.keys(CG_LEFT_OUT).length <= 20);
  for (const id of Object.keys(CG_LEFT_OUT)) assert.ok(COINS.some((c) => c.id === id), id);
});

test("the real coins kept: exchange tokens, meme coins and a Chinese-named coin are coins; 175 of 250", () => {
  const real = realCoins(COINS);
  assert.equal(real.length, 175);
  const ids = new Set(real.map((c) => c.id));
  for (const id of ["bitcoin", "ethereum", "binancecoin", "ripple", "solana", "tron", "hyperliquid", "dogecoin", "leo-token", "whitebit", "okb", "bitget-token", "bianrensheng", "pepe", "olympus"]) {
    assert.ok(ids.has(id), id);
  }
  // nothing in the field reads as a dollar: no USD in a symbol, no price at a peg with a flat week
  for (const c of real) {
    assert.ok(!/USD/.test(c.sym), c.id);
    assert.ok(!dollarPeg(c), c.id);
  }
});

test("the rule on rows CoinGecko may list another day: wrapped, bridged and staked copies, pegs, gold, funds", () => {
  const row = (id, sym, name, price = 50, h1 = 0.004, h24 = -0.021, d7 = 0.05) => ({ id, sym, name, price, h1, h24, d7 });
  for (const [sym, name] of [
    ["WBTC", "Wrapped Bitcoin"],
    ["WETH", "WETH"],
    ["STETH", "Lido Staked Ether"],
    ["WSTETH", "Wrapped stETH"],
    ["WEETH", "Wrapped eETH"],
    ["CBBTC", "Coinbase Wrapped BTC"],
    ["JITOSOL", "Jito Staked SOL"],
    ["DOGE", "Binance-Peg Dogecoin"],
    ["XYZ", "Bridged XYZ"],
    ["ABC", "Restaked ABC"],
  ]) {
    assert.equal(leftOut(row(sym.toLowerCase(), sym, name)), "copy", name);
  }
  assert.ok(CG_COPIES.has("WBTC") && CG_COPIES.has("WSTETH") && CG_COPIES.has("JITOSOL"));
  // a stablecoin by its name or by its peg alone; a euro peg by its symbol
  assert.equal(leftOut(row("x-usd", "XUSD", "X Dollar", 1, 0, 0.0001, 0.0002)), "stable");
  assert.equal(leftOut(row("peg", "PEG", "Plain", 0.999, 0.0002, -0.0004, 0.0011)), "stable");
  assert.equal(leftOut(row("eurx", "EURX", "Plain", 1.17, 0, 0.0001, 0.003)), "stable");
  // a coin at a dollar that moves is a coin: 24H 3%
  assert.equal(leftOut(row("onedollar", "ONE", "One", 1.004, 0.002, 0.03, 0.08)), null);
  // tokenized assets: words in the name, or a price that never moves
  assert.equal(leftOut(row("g", "GLD", "Some Gold Token", 4300, 0.001, 0.004, 0.01)), "asset");
  assert.equal(leftOut(row("f", "TBL", "Short Treasury Fund", 105)), "asset");
  assert.equal(leftOut(row("s", "NVDAX", "NVIDIA xStock", 180)), "asset");
  assert.equal(leftOut(row("n", "NOTE", "Plain", 3.2, 0, 0.0001, 0.0009)), "asset");
  assert.ok(fixedPrice({ h1: null, h24: 0.0002, d7: -0.0012 }));
  assert.ok(!fixedPrice({ h1: 0, h24: 0, d7: null }), "a week unread is not a fixed price");
  assert.ok(!dollarPeg({ price: 1, h1: null, h24: null, d7: null }), "no reading, no peg");
  // a real coin is never caught by a word inside another word (the words are whole: "Fundamental" is not a fund)
  assert.equal(leftOut(row("fundx", "FDX", "Fundamental Protocol")), null);
  assert.equal(leftOut(row("goldfinch", "GFI", "Goldfinch")), null);
});

// ---------- the pool, the movers, the tiles

test("the pool: the 100 largest real coins, Bitcoin first and Ethereum second, the 100th Olympus (rank 140 of 250)", () => {
  assert.equal(CG_POOL, 100);
  assert.equal(COIN_POOL, BUBBLE_TIERS[0].n, "the desktop tier's count");
  assert.equal(POOL.length, 100);
  assert.deepEqual(POOL.slice(0, 2).map((c) => c.sym), ["BTC", "ETH"]);
  assert.equal(POOL.at(-1).id, "olympus");
  assert.deepEqual(
    POOL.slice(0, 20).map((c) => c.sym),
    ["BTC", "ETH", "BNB", "XRP", "SOL", "TRX", "HYPE", "ZEC", "LEO", "DOGE", "XMR", "LINK", "WBT", "ADA", "XLM", "BCH", "LTC", "NEAR", "CC", "AVAX"],
  );
  for (const c of POOL) {
    assert.equal(leftOut(c), null, c.id);
    assert.ok(typeof c.h24 === "number", `${c.id}: no 24H`);
  }
  assert.equal(new Set(POOL.map((c) => c.id)).size, 100);
  // a coin without a 24H reading gives its place to the next real coin
  const noRead = COINS.map((c) => (c.id === "ripple" ? { ...c, h24: null } : c));
  const p = cgPool(noRead);
  assert.equal(p.length, 100);
  assert.ok(!p.some((c) => c.id === "ripple"));
  assert.equal(p.at(-1).id, realCoins(COINS)[100].id);
});

test("the movers: the 5 biggest 24H gainers and the 5 biggest losers of the 100, the panel's list length", () => {
  assert.equal(CG_MOVERS, 5);
  assert.equal(COIN_MOVERS, MOVER_ROWS);
  assert.deepEqual(cgMovers(POOL), {
    up: ["cg:worldcoin-wld", "cg:lighter", "cg:ethena", "cg:morpho", "cg:fetch-ai"],
    down: ["cg:pieverse", "cg:leo-token", "cg:hash-2", "cg:mantle", "cg:bitway"],
  });
  const by = new Map(POOL.map((c) => [cgKey(c.id), c]));
  const m = cgMovers(POOL);
  for (const k of m.up) assert.ok(by.get(k).h24 > 0, k);
  for (const k of m.down) assert.ok(by.get(k).h24 < 0, k);
  // the gainers are the 5 largest rises of the pool, the losers the 5 largest falls
  const rises = POOL.filter((c) => c.h24 > 0).map((c) => c.h24).sort((a, b) => b - a);
  assert.equal(by.get(m.up[4]).h24, rises[4]);
  const falls = POOL.filter((c) => c.h24 < 0).map((c) => c.h24).sort((a, b) => a - b);
  assert.equal(by.get(m.down[4]).h24, falls[4]);
  // a 0.00% at 2 decimals is on neither side; a short side is a short list
  const flat = POOL.slice(0, 8).map((c, i) => ({ ...c, h24: i < 2 ? 0.03 * (i + 1) : 0.00004 }));
  assert.deepEqual(cgMovers(flat), { up: [cgKey(POOL[1].id), cgKey(POOL[0].id)], down: [] });
  assert.deepEqual(FIELD.must, [...m.up, ...m.down]);
});

test("the tiles: key cg:<id>, the symbol, size the market cap, change the 24H move; the tooltip's price and rows", () => {
  assert.equal(FIELD.n, 100);
  assert.equal(FIELD.tiles.length, 100);
  assert.deepEqual(FIELD.tiles[0], {
    key: "cg:bitcoin",
    label: "BTC",
    size: 915955804951,
    change: 0.0653295,
    logo: false,
    tip: {
      value: "BTC $45,514",
      name: "Bitcoin",
      rows: [
        { a: "24H", b: "+6.53%" },
        { a: "Market cap", b: "$916B" },
        { a: "Volume 24H", b: "$33.2B" },
      ],
    },
  });
  assert.deepEqual(cgTiles(POOL), FIELD.tiles);
  // a name that is the symbol is not repeated
  const t = cgTiles([{ ...POOL[0], name: "btc" }])[0];
  assert.ok(!("name" in t.tip));
  // no perp key: a perp's name never has a colon, a coin's key always has one
  for (const x of FIELD.tiles) assert.match(x.key, /^cg:[a-z0-9][a-z0-9_-]*$/);
});

test("the time: the newest last_updated of the coins shown, never after the answer arrived", () => {
  assert.equal(new Date(FIELD.asOf).toISOString(), "2026-12-17T16:16:57.000Z");
  assert.equal(cgAsOf(POOL, ARRIVED), FIELD.asOf);
  assert.equal(cgAsOf([{ at: ARRIVED + 60_000 }], ARRIVED), ARRIVED, "a clock ahead is not believed");
  assert.equal(cgAsOf([{ at: null }], ARRIVED), ARRIVED);
});

// ---------- the field each tier draws

/** BubbleField's path at a plot width for the coins: the tier, the set, the rule, the radii and the first packing. */
function coinField(W) {
  const tier = bubbleTier(W);
  const H = tier.h;
  const set = bubbleSet(FIELD.tiles, tier.n, FIELD.must);
  const adArea = Math.PI * tier.adR ** 2;
  const moves = set.map((t) => shownMove(t.change));
  const rule = sizeRule(moves, tier, W, H, adArea);
  const ws = set.map((t) => ruleWeight(t.change, rule));
  const k = solveScale(ws, tier, W, H, adArea);
  const rs = ws.map((w) => bubbleRadius(w, k, tier));
  return { tier, H, set, rs };
}

/** The plot widths at 1920, 1576 and 1440 by 900, a desktop's edge, a tablet, a 440 px phone. */
const PLOTS = [1518, 1174, 1038, 880, 760, 374];

test("each tier: 100 on desktop, 45 on tablets, 30 on phones; the 10 movers always in, then the largest by market cap", () => {
  const must = new Set(FIELD.must);
  for (const W of PLOTS) {
    const { tier, set } = coinField(W);
    const keys = set.map((t) => t.key);
    assert.equal(set.length, W >= 880 ? 100 : W >= 600 ? 45 : 30, `@${W}`);
    assert.equal(set.length, tier.n);
    for (const k of FIELD.must) assert.ok(keys.includes(k), `@${W}: ${k} missing`);
    assert.ok(keys.includes("cg:bitcoin") && keys.includes("cg:ethereum"), `@${W}`);
    // the rest: the largest by market cap that are not movers
    const rest = FIELD.tiles.filter((t) => !must.has(t.key)).slice(0, tier.n - must.size).map((t) => t.key);
    assert.deepEqual(keys.filter((k) => !must.has(k)).sort(), rest.sort(), `@${W}`);
  }
  // on a phone: the 10 movers and the 20 largest other coins (LEO is a loser, so AVAX's place is taken by the next)
  const phone = coinField(374).set.map((t) => t.label);
  for (const s of ["WLD", "LIT", "ENA", "MORPHO", "FET", "PIEVERSE", "LEO", "HASH", "MNT", "BTW", "BTC", "ETH", "BNB", "XRP", "SOL", "DOGE"]) {
    assert.ok(phone.includes(s), s);
  }
});

test("the first packing: no overlap, inside the walls with the ad's circle, still with reduced motion, quick", () => {
  for (const W of PLOTS) {
    const id = `coins @${W}`;
    const { tier, H, set, rs } = coinField(W);
    const keys = [...set.map((t) => t.key), "ad"];
    const radii = [...rs, tier.adR];
    const t0 = performance.now();
    const pos = seedPack(radii, keys, W, H, "mkt");
    const ms = performance.now() - t0;
    assert.ok(ms < 250, `${id}: ${ms.toFixed(0)} ms`);
    const bodies = pos.map((p, i) => makeBody(keys[i], p.x, p.y, radii[i], keys[i] === "ad"));
    assert.ok(worstOverlap(bodies) <= 0.5, `${id}: overlap ${worstOverlap(bodies)}`);
    for (const b of bodies) assert.ok(b.x >= b.r - 1e-6 && b.x <= W - b.r + 1e-6 && b.y >= b.r - 1e-6 && b.y <= H - b.r + 1e-6, `${id}: ${b.key} outside`);
    // the largest move is the largest bubble (WLD +28.39%)
    const top = set.reduce((a, t, i) => (Math.abs(t.change) > Math.abs(set[a].change) ? i : a), 0);
    assert.equal(set[top].label, "WLD");
    assert.equal(rs[top], Math.max(...rs));
    const w = { W, H, t: 0, bodies, reduced: true };
    for (let i = 0; i < 120; i++) step(w);
    assert.ok(isSettled(w), `${id}: not still after a second`);
    assert.ok(worstOverlap(w.bodies) <= 0.5, `${id}: overlap after a second ${worstOverlap(w.bodies)}`);
  }
});

// ---------- the logos

test("logos: every coin of the pool has a file of this site's own; a perp's when the same asset, else CoinGecko's image", () => {
  for (const c of POOL) {
    const file = CG_LOGOS.get(c.id);
    assert.ok(file, `${c.id}: no logo`);
    assert.ok(existsSync(new URL(`../public${COIN_LOGO_DIR}/${file}.webp`, import.meta.url)), `${c.id}: ${file}.webp missing`);
  }
  // the same asset shares the perp's file (k perps included); a coin of its own has cg-<id>
  assert.equal(CG_LOGOS.get("bitcoin"), "BTC");
  assert.equal(CG_LOGOS.get("ethereum"), "ETH");
  assert.equal(CG_LOGOS.get("pepe"), "kPEPE");
  assert.equal(CG_LOGOS.get("shiba-inu"), "kSHIB");
  assert.equal(CG_LOGOS.get("leo-token"), "cg-leo-token");
  assert.equal(CG_LOGOS.get("bianrensheng"), "cg-bianrensheng");
  // no symbol collision: a perp's file is shared only by the coin it is (the perps' files stay theirs)
  const shared = [...CG_LOGOS].filter(([, f]) => COIN_LOGOS.has(f));
  assert.equal(new Set(shared.map(([, f]) => f)).size, shared.length, "one coin per perp file");
  assert.ok(shared.length >= 80);
});

test("coinMark for a coin: its file, else the monogram of its symbol (a coin newer than the files never breaks)", () => {
  assert.deepEqual(coinMark("cg:bitcoin", "BTC"), { src: `${COIN_LOGO_DIR}/BTC.webp`, letter: "B" });
  assert.deepEqual(coinMark("cg:pepe", "PEPE"), { src: `${COIN_LOGO_DIR}/kPEPE.webp`, letter: "P" });
  assert.deepEqual(coinMark("cg:leo-token", "LEO"), { src: `${COIN_LOGO_DIR}/cg-leo-token.webp`, letter: "L" });
  assert.deepEqual(coinMark("cg:not-yet-listed", "NEW"), { src: null, letter: "N" });
  assert.equal(coinMark("cg:bianrensheng", "币安人生").letter, "币");
  // a perp keeps its own path
  assert.deepEqual(coinMark("BTC"), { src: `${COIN_LOGO_DIR}/BTC.webp`, letter: "B" });
});

// ---------- the text

const TEXTS = () => [coinBubbleHow(), ...coinHow(FIELD.asOf).flatMap((x) => [x.term, x.text]), COIN_AD_HOW, COIN_DOWN_HOW, COIN_MOVER_WORDS];

test("How to read this: CoinGecko and its time, the coins, the movers, what stays Hyperliquid's; site rules kept", () => {
  assert.equal(
    coinBubbleHow(),
    "the 5 biggest gainers and the 5 biggest losers over 24H among the 100 coins, then the largest by market cap, 100 in all (45 on tablets, 30 on phones); size by the 24H move, a bigger move never a smaller bubble; small moves are scaled up so the field stays full and most bubbles stay readable; a floor, and only the largest ever at the cap; rim in the tiles' colour; drag or fling them, they float back",
  );
  const how = coinHow(FIELD.asOf);
  assert.deepEqual(how.map((x) => x.term), ["Coins", "24H", "Logos", "Bubbles source"]);
  assert.ok(how[3].text.startsWith("CoinGecko's public API") && how[3].text.includes("last at Dec 17, 16:16 UTC"));
  assert.ok(how[0].text.includes("stablecoins") && how[0].text.includes("wrapped, bridged or staked"));
  // the perps' lines stay as they were for the perps' field
  assert.ok(bubbleHow("mkt").includes("perps"));
  assert.ok(BUBBLE_AD_HOW.includes("not a perp") && COIN_AD_HOW.includes("not a coin"));
  for (const s of TEXTS()) {
    assert.ok(!/[\u2013\u2014]/.test(s), `a dash: ${s}`);
    assert.ok(!/\bn\/a\b|locked in|forever|for life|lifetime|coming soon/i.test(s), s);
    // never the refresh cadence
    assert.ok(!/\bevery\b|\d+\s*(?:s|sec|seconds?|min|minutes?)\b|refresh/i.test(s), `a cadence: ${s}`);
  }
});

test("the field's summary names the coins and the movers", () => {
  const { set } = coinField(1518);
  const a = bubbleAnswer(set, { many: "coins", by: "market cap", win: "24H", movers: true, moverWords: COIN_MOVER_WORDS });
  assert.equal(a, `Bubbles for 100 coins: the biggest 24H gainers and losers and the largest by market cap. Largest 24H move: WLD +28.4%. ${set.filter((t) => t.change >= 0.00005).length} of 100 rose.`);
  // the perps' summary is as it was
  assert.ok(bubbleAnswer(set, { many: "perps", by: "24H volume", win: "24H", movers: true }).includes("the Top mover, the Gainers and Losers and the largest by 24H volume"));
});

// ---------- the page's side (the TSX cannot be loaded by Node's type stripping, so it is read)

test("the page: CoinGecko only while Bubbles is shown, the tiles until it answers, the perps while it cannot be read", () => {
  const hm = read(`${C}Heatmap.tsx`);
  assert.ok(hm.includes('const cg = useCoinGecko(view === "bubbles");'));
  assert.ok(hm.includes('const coinField = view === "bubbles" && cg.status === "ok" ? cg.field : null;'));
  assert.ok(hm.includes('const coinsOn = view === "bubbles" && cg.status !== "down";'));
  assert.ok(hm.includes("bubblesWait={coinsOn && !coinField}"));
  assert.ok(
    hm.includes(
      '? { tiles: coinField.tiles, many: "coins", by: "market cap", scaleKey: "mkt|cg", must: coinField.must, moverWords: COIN_MOVER_WORDS }',
    ),
  );
  assert.ok(hm.includes(': { tiles, many: "perps", by: by === "vol" ? "24H volume" : "open interest", scaleKey: `mkt|${by}`, must }'));
  // the size switch has no part in the coins' field: not shown while they are on or on their way; the perps' field and
  // the tiles keep it
  assert.ok(hm.includes('{coinsOn ? null : <Seg label={view === "bubbles" ? "Bubbles: largest by" : "Tile size"} options={MARKET_SIZES} value={by} onChange={setBy} />}'));
  // the subnet heatmap is untouched: one useCoinGecko, in the crypto heatmap's body
  assert.equal(hm.match(/useCoinGecko\(/g)?.length, 1);
  // the source line: CoinGecko and its time while its coins are shown, else Hyperliquid's perps as the server renders
  const src = read(`${HUB}_components/MarketSource.tsx`);
  assert.ok(src.includes('if (view === "bubbles" && cg.status === "ok" && cg.field) return <>CoinGecko, {utcClock(cg.field.asOf)}</>;'));
  assert.ok(src.includes('Hyperliquid perps, <LiveClock source="marks" at={at} />'));
  assert.ok(read(`${HUB}_components/MarketHeatmap.tsx`).includes('<p className="p-meta hm-src">\n            <MarketSource at={m.asOf} />') || /<p className="p-meta hm-src">\s*<MarketSource at=\{m\.asOf\} \/>\s*<\/p>/.test(read(`${HUB}_components/MarketHeatmap.tsx`)));
  // the store: the module and its URL load with the first request, never in the page's first chunk
  const store = read(`${HUB}_components/coinStore.ts`);
  assert.ok(store.startsWith('"use client";'));
  assert.ok(store.includes('import type { CgField } from "@/lib/hub/coingecko";'));
  assert.ok(!/^import\s+(?!type\b)[^;]*coingecko/m.test(store));
  assert.ok(store.includes("if (!state.field) publish({ status: \"down\", field: null });"), "a failure keeps the last good coins");
  assert.ok(store.includes('if (res.status !== 200) throw new Error(`HTTP ${res.status}`);'));
  assert.ok(store.includes('document.visibilityState === "visible"'));
});

test("the server is unchanged: no CoinGecko read in the page, its routes or the marks cache", () => {
  for (const f of [`${HUB}page.tsx`, "lib/hub/market.ts", "lib/hub/hyperliquid.ts", "lib/hub/live.ts"]) {
    assert.ok(!/coingecko/i.test(read(f)), f);
  }
});
