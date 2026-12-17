// The crypto heatmap's Bubbles view by market cap (Jesus, Dec 17, 2026: "put top 100 coins by market cap only on crypto
// bubblemaps", "I should see the biggest losers and biggest gainers there"; CoinGecko approved as the market cap
// source): CoinGecko's public markets list, read in the visitor's browser when the Bubbles view is shown
// (app/(swarm)/swarm/hub/_components/coinStore.ts), never on the server, so the page's cache entries do not change.
// This module is the pure part: the request's URL, the answer's parse (trimmed to the fields the field uses; the image
// URLs are dropped, the browser never loads a third party's image), which coins are left out and why, the pool of the
// top 100 real coins, its biggest gainers and losers, and the tiles the Bubbles field draws. No fetch, no DOM, no clock;
// run-time imports only from the hub's pure modules by .ts path (the tests load it with Node's type stripping).
// tests/hub-coingecko.test.mjs pins it on a real answer of Dec 17, 2026, 16:17 UTC (fixtures/hub/cg-markets-2026-12-17).
import { compactUsd, direction, signedPct, usdPrice } from "./format.ts";
import { COIN_MOVERS, COIN_POOL } from "./charts/bubbleView.ts";
import type { HeatTile } from "./charts/heatmap.ts";

/**
 * One GET, no key: the 250 largest coins by market cap in US dollars (one page, CoinGecko's most), with the 1H, 24H and
 * 7D price changes. 250 because about a third of the largest are stablecoins, tokenized funds and other coins the
 * field leaves out (75 of 250 on Dec 17, 2026), and the pool needs 100 real coins after them on any day. About 47 KB
 * compressed. CoinGecko's own coins list leaves wrapped and staked copies out by default; the rules below catch them
 * anyway, should that change.
 */
export const CG_MARKETS_URL =
  "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false&price_change_percentage=1h%2C24h%2C7d";

/** The pool: this many real coins, the largest by market cap (the desktop tier's 100, bubbleView.ts COIN_POOL). */
export const CG_POOL = COIN_POOL;

/** The biggest gainers and the biggest losers each side that always get a bubble (the panel's lists' 5 rows, COIN_MOVERS). */
export const CG_MOVERS = COIN_MOVERS;

/** A coin as the field uses it: CoinGecko's own id, symbol and name, its price, sizes and changes (fractions). */
export type CgCoin = {
  /** CoinGecko's id ("bitcoin"): unique, the bubble's key with "cg:" before it. */
  id: string;
  /** The symbol in capitals ("BTC"): the bubble's label. */
  sym: string;
  /** The name ("Bitcoin"), format characters removed. */
  name: string;
  /** USD. */
  price: number;
  /** Market cap, USD. */
  mcap: number;
  /** 24 hour volume, USD, or null. */
  vol: number | null;
  /** Price changes as fractions (0.0123 = +1.23%), null when CoinGecko has no reading for the window. */
  h1: number | null;
  h24: number | null;
  d7: number | null;
  /** CoinGecko's last_updated for the coin (ms), or null. */
  at: number | null;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fin = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pct = (v: unknown): number | null => {
  const x = fin(v);
  return x === null ? null : x / 100;
};

/** An id as CoinGecko writes them: lower case letters, digits, hyphens and underscores. */
const CG_ID = /^[a-z0-9][a-z0-9_-]{0,99}$/;

/** A label or a name: format and control characters out (CoinGecko's "\u200b\u200bStable" starts with two zero-width spaces). */
const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();

/**
 * CoinGecko's `/coins/markets` answer -> the coins, largest market cap first (ties by rank, then id), at most one row per
 * id. A row without an id, a symbol, a positive price or a positive market cap is left out (never guessed). Throws when
 * the answer is not an array, or fewer than half of its rows can be read (an error object, a 429's body, a changed
 * format), so the browser keeps its last good list or falls back to the perps.
 */
export function parseMarkets(raw: unknown): CgCoin[] {
  if (!Array.isArray(raw)) throw new Error("coingecko: markets is not a list");
  const out: (CgCoin & { rank: number })[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!isObj(r) || typeof r.id !== "string" || !CG_ID.test(r.id) || seen.has(r.id)) continue;
    if (typeof r.symbol !== "string" || typeof r.name !== "string") continue;
    const sym = clean(r.symbol).toUpperCase().slice(0, 24);
    const name = clean(r.name).slice(0, 80) || sym;
    const price = fin(r.current_price);
    const mcap = fin(r.market_cap);
    if (!sym || price === null || !(price > 0) || mcap === null || !(mcap > 0)) continue;
    const vol = fin(r.total_volume);
    const t = typeof r.last_updated === "string" ? Date.parse(r.last_updated) : NaN;
    seen.add(r.id);
    out.push({
      id: r.id,
      sym,
      name,
      price,
      mcap,
      vol: vol !== null && vol >= 0 ? vol : null,
      h1: pct(r.price_change_percentage_1h_in_currency),
      h24: pct(r.price_change_percentage_24h_in_currency ?? r.price_change_percentage_24h),
      d7: pct(r.price_change_percentage_7d_in_currency),
      at: Number.isFinite(t) ? t : null,
      rank: fin(r.market_cap_rank) ?? Infinity,
    });
  }
  if (!out.length || out.length < raw.length / 2) throw new Error(`coingecko: only ${out.length} of ${raw.length} rows can be read`);
  out.sort((a, b) => b.mcap - a.mcap || a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out.map((c) => ({ id: c.id, sym: c.sym, name: c.name, price: c.price, mcap: c.mcap, vol: c.vol, h1: c.h1, h24: c.h24, d7: c.d7, at: c.at }));
}

// ---------- which coins are left out

/** Why a coin is not a real coin for the field: a stablecoin, a tokenized real-world asset, or a wrapped, bridged or staked copy. */
export type LeftOut = "stable" | "asset" | "copy";

/**
 * The small curated list, by CoinGecko id: the ones the words and the peg below miss (a gold token, a fund's share
 * price above 1, a peg in another currency), the examples Jesus's request names, and the largest stablecoins, so the
 * biggest are never left to a rule. Checked on the answer of Dec 17, 2026 (the test lists every coin left out of it).
 */
export const CG_LEFT_OUT: Readonly<Record<string, LeftOut>> = {
  tether: "stable",
  "usd-coin": "stable",
  dai: "stable",
  usds: "stable",
  "ethena-usde": "stable",
  "euro-coin": "stable",
  "societe-generale-forge-eurcv": "stable",
  jpysc: "stable",
  "allunity-chf": "stable",
  "tether-gold": "asset",
  "pax-gold": "asset",
  "kinesis-gold": "asset",
  "kinesis-silver": "asset",
  "figure-heloc": "asset",
  "hashnote-usyc": "asset",
  "ondo-us-dollar-yield": "asset",
  "blackrock-usd-institutional-digital-liquidity-fund": "asset",
  "midas-fasanara-global-open": "asset",
};

/**
 * Wrapped, bridged and staked copies by symbol (Jesus's examples and their like): the same coin again, counted in its
 * own coin's market cap. CoinGecko's list leaves them out on its own (none in the 250 of Dec 17, 2026); kept so a change
 * there never doubles BTC, ETH or SOL in the field.
 */
export const CG_COPIES: ReadonlySet<string> = new Set([
  "WBTC", "WETH", "STETH", "WSTETH", "WEETH", "EETH", "CBBTC", "CBETH", "RETH", "METH", "CMETH", "EZETH", "RSETH",
  "SFRXETH", "FRXETH", "OSETH", "ETHX", "WBETH", "LSETH", "SWETH", "JITOSOL", "MSOL", "BNSOL", "JUPSOL", "BBSOL",
  "JSOL", "LBTC", "SOLVBTC", "BTCB", "TBTC", "FBTC", "UNIBTC", "PUMPBTC", "WBNB", "WAVAX", "WSOL", "WHYPE", "STHYPE",
  "KHYPE", "WTRX", "STX.B", "SAVAX", "STS",
]);

/** Name words of a stablecoin: a dollar, a euro, a yen or a franc in its name or symbol ("SoFiUSD", "Global Dollar"). */
const STABLE_WORDS = /usd|\b(?:dollar|euro|yen|franc)\b/i;
/** Name words of a tokenized real-world asset: metals, stocks, funds, bonds, credit notes ("SSTN"). */
const ASSET_WORDS = /\b(?:gold|silver|xstock|bstocks|tokenized|treasury|t-bills?|fund|bond|securities|clo|heloc|reinsurance|warrants?|vault|sst[nl]|ssl)\b/i;
/** Name words of a copy (an exchange's pegged copy is named "... Peg ..."). */
const COPY_WORDS = /\b(?:wrapped|bridged|staked|restaked)\b|-peg\b/i;

/** A size in percent, or null. */
const size = (x: number | null) => (x === null ? null : Math.abs(x) * 100);

/**
 * A dollar peg: a price within 1.5% of $1 and tiny moves in every window CoinGecko has (1H under 1%, 24H under 0.5%,
 * 7D under 1%), at least one of them read. The stablecoins near $1 in the 250 of Dec 17, 2026 (16:17 and 17:15 UTC)
 * moved at most 0.56% in an hour (CASH), 0.44% in a day and 0.28% in a week; the ones only this rule catches (GHO, CASH,
 * USX, YLDS) under 0.1% in a day. A real coin that happens to sit near $1 on a quiet day (+0.8% in a day, +1.5% in a
 * week) stays in.
 */
export function dollarPeg(c: Pick<CgCoin, "price" | "h1" | "h24" | "d7">): boolean {
  if (Math.abs(c.price - 1) > 0.015) return false;
  const w: [number | null, number][] = [
    [size(c.h1), 1],
    [size(c.h24), 0.5],
    [size(c.d7), 1],
  ];
  return w.some(([m]) => m !== null) && w.every(([m, max]) => m === null || m < max);
}

/**
 * A fixed price: no move in any window (1H and 24H under 0.05%, 7D under 0.25%, 24H and 7D read): a fund's share or a
 * note at its book value, whatever the price (Midas's MGLO at $1.017, Alpha Bulgaria Warrants at $3.20).
 */
export function fixedPrice(c: Pick<CgCoin, "h1" | "h24" | "d7">): boolean {
  const h1 = size(c.h1);
  const h24 = size(c.h24);
  const d7 = size(c.d7);
  return h24 !== null && d7 !== null && h24 < 0.05 && d7 < 0.25 && (h1 === null || h1 < 0.05);
}

/**
 * Real coins whose names hold one of the words below (a fork named "Gold" is a coin, not a gold token): never left out
 * by a word. None is in the 250 of Dec 17, 2026; the test pins the override.
 */
export const CG_REAL: ReadonlySet<string> = new Set(["bitcoin-gold"]);

/** Why a coin is left out of the field, or null for a real coin: the curated list, then the words (a fund named in dollars
 * is an asset), then the peg and the fixed price. */
export function leftOut(c: Pick<CgCoin, "id" | "sym" | "name" | "price" | "h1" | "h24" | "d7">): LeftOut | null {
  if (CG_REAL.has(c.id)) return null;
  const listed = CG_LEFT_OUT[c.id];
  if (listed) return listed;
  if (CG_COPIES.has(c.sym) || COPY_WORDS.test(c.name)) return "copy";
  if (ASSET_WORDS.test(c.name)) return "asset";
  if (STABLE_WORDS.test(c.sym) || STABLE_WORDS.test(c.name) || /^EUR/.test(c.sym)) return "stable";
  if (dollarPeg(c)) return "stable";
  if (fixedPrice(c)) return "asset";
  return null;
}

/** The real coins, in the answer's order (largest market cap first), the first `n`. */
export function realCoins(coins: CgCoin[], n = Infinity): CgCoin[] {
  const out: CgCoin[] = [];
  for (const c of coins) {
    if (out.length >= n) break;
    if (!leftOut(c)) out.push(c);
  }
  return out;
}

/**
 * The field's pool: the CG_POOL largest real coins with a 24H reading (a coin without one has no move to size its
 * bubble by, so the next by market cap takes its place, as a stablecoin's).
 */
export function cgPool(coins: CgCoin[], n = CG_POOL): CgCoin[] {
  return realCoins(coins).filter((c) => c.h24 !== null).slice(0, n);
}

/**
 * The pool's biggest gainers and biggest losers over 24H, CG_MOVERS each: the largest rises (largest first) and the
 * largest falls, each counted only on its own side as the tooltip shows it at 2 decimals (a change that reads 0.00% is
 * on neither, as the panel's lists), ties by the larger market cap. A short side gives a short list.
 */
export function cgMovers(pool: CgCoin[], rows = CG_MOVERS): { up: string[]; down: string[] } {
  const side = (dir: "up" | "down") =>
    pool
      .filter((c) => direction(c.h24, 2) === dir)
      .sort((a, b) => (dir === "up" ? (b.h24 as number) - (a.h24 as number) : (a.h24 as number) - (b.h24 as number)) || b.mcap - a.mcap)
      .slice(0, rows)
      .map((c) => cgKey(c.id));
  return { up: side("up"), down: side("down") };
}

/** A coin's bubble key: "cg:" and CoinGecko's id (never a perp's name: a perp name has no colon). */
export const cgKey = (id: string) => `cg:${id}`;

/** The pool as the Bubbles field's tiles: size the market cap (what picks the largest), change the 24H move. */
export function cgTiles(pool: CgCoin[]): HeatTile[] {
  return pool.map((c) => ({
    key: cgKey(c.id),
    label: c.sym,
    size: c.mcap,
    change: c.h24,
    logo: false,
    tip: {
      value: `${c.sym} ${usdPrice(c.price)}`,
      ...(c.name && c.name.toUpperCase() !== c.sym ? { name: c.name } : {}),
      rows: [
        { a: "24H", b: signedPct(c.h24, 2) },
        { a: "Market cap", b: compactUsd(c.mcap) },
        ...(c.vol !== null ? [{ a: "Volume 24H", b: compactUsd(c.vol) }] : []),
      ],
    },
  }));
}

/**
 * When the numbers are from: the newest last_updated of the pool's coins, never after the answer arrived (a clock ahead
 * of the browser's is not believed); the answer's arrival when no coin has one.
 */
export function cgAsOf(pool: Pick<CgCoin, "at">[], arrived: number): number {
  let t = -Infinity;
  for (const c of pool) if (c.at !== null && c.at > t) t = c.at;
  return Number.isFinite(t) ? Math.min(t, arrived) : arrived;
}

/**
 * What the field gets from one answer: its tiles, the gainers and losers that always get a bubble (`up` of them rose,
 * `down` fell: a short side on a day when fewer than CG_MOVERS moved that way), the pool's size `n` (below CG_POOL when
 * too few rows can be used) and the time. How to read this states these counts, never fixed ones.
 */
export type CgField = { tiles: HeatTile[]; must: string[]; up: number; down: number; asOf: number; n: number };

/** One answer (the parsed JSON) and when it arrived -> the field's tiles, its must list and time; throws as parseMarkets does. */
export function cgField(raw: unknown, arrived: number): CgField {
  const pool = cgPool(parseMarkets(raw));
  if (!pool.length) throw new Error("coingecko: no real coin with a 24H reading");
  const m = cgMovers(pool);
  return { tiles: cgTiles(pool), must: [...m.up, ...m.down], up: m.up.length, down: m.down.length, asOf: cgAsOf(pool, arrived), n: pool.length };
}
