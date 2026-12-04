// The crypto market heatmap's data (Market sentiment section): CoinPaprika's tickers, parsed and filtered to the top
// coins by market cap with stablecoins and wrapped, staked and bridged copies left out. Pure: no run-time imports (the
// tests load it with Node's type stripping). The server-only loader is lib/hub/sources-market.ts; visitors never call
// CoinPaprika (data or logos) themselves.
//
// Read on Dec 4, 2026: GET /v1/tickers answers every coin CoinPaprika ranks (2,000) with 15 USD quote fields each,
// about 1.7 MB; only the fields the panel needs are kept, for the top MARKET_TOP coins after the exclusions (about
// 20 KB). This reads the keyless free API, which allows 20,000 calls a month per IP (its ratelimit-limit header) and,
// per CoinPaprika's pricing page (coinpaprika.com/api/pricing, Dec 4, 2026), is for personal use only: showing the data
// to a site's visitors needs its Enterprise plan. That licence is Jesus's decision before launch; see sources-market.ts.

const API = "https://api.coinpaprika.com/v1";
export const TICKERS_URL = `${API}/tickers?quotes=USD`;

/** CoinPaprika's own tags whose coins are left out: stablecoins, and wrapped, liquid staking and restaking copies. */
export const EXCLUDED_TAGS = {
  stablecoin: "stable",
  "wrapped-token": "copy",
  "liquid-staking-tokens-lst": "copy",
  "liquid-staking-derivatives-lsd": "copy",
  "liquid-restaking-tokens": "copy",
} as const;
export type ExcludedTag = keyof typeof EXCLUDED_TAGS;
export type Why = "stable" | "copy";

export function tagUrl(tag: ExcludedTag): string {
  return `${API}/tags/${tag}?additional_fields=coins`;
}

/** A CoinPaprika coin id as the logo route accepts it ("btc-bitcoin"). */
export const COIN_ID = /^[a-z0-9-]{1,64}$/;

/** The coin's logo on CoinPaprika's fixed image host, read only by the server (the coin-logo route). */
export function coinLogoUrl(id: string): string {
  if (!COIN_ID.test(id)) throw new Error("coin logo: not a coin id");
  return `https://static.coinpaprika.com/coin/${id}/logo.png`;
}

/**
 * How many coins the heatmap shows: the top 100 by market cap after the exclusions. Measured on the Dec 4, 2026 read
 * at the desktop width (1,000 by 390 px of tiles): by volume about 30 tiles are big enough for a symbol and its change
 * and the smallest are a few px (hover and keyboard still reach them); a longer list adds only slivers. On phones the
 * ones too small to tap are merged into one "Other" tile that opens the table.
 */
export const MARKET_TOP = 100;

/**
 * How many of the ranked tickers the cache keeps (hub-market-v1): enough headroom below the 100th kept coin (rank 152
 * on Dec 4, 2026, after 52 left out) for days with more exclusions, at about 60 KB instead of the answer's 1.7 MB.
 */
export const TICKERS_KEPT = 400;

/**
 * Tokens backed by a commodity (gold): each tracks the commodity, not another coin, so two of them moving together is
 * not one copying the other. The tracking rule never names one of these as the coin a copy tracks, so PAX Gold and
 * Tether Gold are both kept (neither is a stablecoin, a wrapped, staked or bridged copy, and gold is not otherwise on the
 * map). Checked against the Dec 4, 2026 read: the only commodity tokens in the top 400.
 */
export const COMMODITY = new Set(["paxg-pax-gold", "xaut-tether-gold"]);

/**
 * Coins the tags and the tracking rule miss (checked against the Dec 4, 2026 read, top 160), each with its reason. Kept
 * tiny on purpose; everything else is decided by CoinPaprika's tags and by the data (coinTracks).
 * - EURC: a euro stablecoin that is not in CoinPaprika's stablecoin tag (and has no larger coin to track).
 * - rETH: staked ETH, untagged, whose quotes lag ETH's by more than the tracking rule allows.
 */
export const LISTED_OUT: Record<string, Why> = {
  "euroc-euro-coin": "stable",
  "reth-rocket-pool-eth": "copy",
};

class BadData extends Error {
  constructor(message: string) {
    super(`coinpaprika: ${message}`);
    this.name = "BadData";
  }
}

/** One ticker as read, with the change windows the tracking rule compares (percent, as CoinPaprika gives them). */
export type Ticker = {
  id: string;
  sym: string;
  name: string;
  rank: number;
  price: number;
  vol: number;
  cap: number;
  /** percent_change_1h, _6h, _12h, _24h, _7d, _30d (null when missing). */
  pc: [h1: number | null, h6: number | null, h12: number | null, h24: number | null, d7: number | null, d30: number | null];
  /** last_updated, ms (null when missing or unreadable). */
  at: number | null;
};

/** A coin as the panel gets it: changes as fractions (0.0123 = +1.23%), USD amounts as read. */
export type MarketCoin = {
  id: string;
  sym: string;
  name: string;
  /** CoinPaprika's rank by market cap (gaps where a coin was left out). */
  rank: number;
  price: number;
  /** 24 hour volume, USD. */
  vol: number;
  cap: number;
  ch1h: number | null;
  ch24h: number | null;
  ch7d: number | null;
};

export type MarketData = {
  /** The kept coins, rank order. */
  coins: MarketCoin[];
  /** The coins left out above the last kept one, rank order, and why. */
  excluded: { id: string; sym: string; why: Why }[];
  /** Coins in CoinPaprika's answer, and the newest last_updated among the kept coins (ms). */
  total: number;
  updatedAt: number | null;
};

const finite = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/**
 * Untrusted text from the API: control and bidi characters removed, figure, en and em dashes, the horizontal bar and
 * the minus sign turned into a hyphen (the page never shows those dashes), spaces collapsed, at most `max` characters.
 */
export function cleanText(x: unknown, max: number): string {
  if (typeof x !== "string") return "";
  const s = x
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "")
    .replace(/[\u2012-\u2015\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(s);
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : s;
}

/**
 * `GET /v1/tickers` -> the tickers we can use, in rank order: an id the logo route accepts, a rank, a positive price
 * and market cap, and a volume. Throws BadData (so the last good entry is served) when the answer is not a list, or
 * fewer than 200 of its rows can be used (a changed format fails the read instead of shrinking the map).
 */
export function parseTickers(raw: unknown): Ticker[] {
  if (!Array.isArray(raw)) throw new BadData("tickers is not a list");
  const out: Ticker[] = [];
  for (const row of raw) {
    const o = typeof row === "object" && row !== null ? (row as Record<string, unknown>) : null;
    if (!o) continue;
    const quotes = typeof o.quotes === "object" && o.quotes !== null ? (o.quotes as Record<string, unknown>) : null;
    const q = quotes && typeof quotes.USD === "object" && quotes.USD !== null ? (quotes.USD as Record<string, unknown>) : null;
    const id = typeof o.id === "string" ? o.id : "";
    const rank = finite(o.rank);
    if (!q || !COIN_ID.test(id) || rank === null || !Number.isInteger(rank) || rank < 1) continue;
    const price = finite(q.price);
    const vol = finite(q.volume_24h);
    const cap = finite(q.market_cap);
    if (price === null || price <= 0 || cap === null || cap <= 0 || vol === null || vol < 0) continue;
    const at = typeof o.last_updated === "string" ? Date.parse(o.last_updated) : NaN;
    const sym = cleanText(o.symbol, 12);
    out.push({
      id,
      sym: sym || id.split("-")[0].toUpperCase(),
      name: cleanText(o.name, 40) || sym || id,
      rank,
      price,
      vol,
      cap,
      pc: [
        finite(q.percent_change_1h),
        finite(q.percent_change_6h),
        finite(q.percent_change_12h),
        finite(q.percent_change_24h),
        finite(q.percent_change_7d),
        finite(q.percent_change_30d),
      ],
      at: Number.isFinite(at) ? at : null,
    });
  }
  if (out.length < 200) throw new BadData(`only ${out.length} usable tickers`);
  return out.sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** `GET /v1/tags/{tag}?additional_fields=coins` -> the tag's coin ids. Throws BadData without a coins list. */
export function parseTagCoins(raw: unknown): string[] {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  if (!o || !Array.isArray(o.coins)) throw new BadData("tag has no coins list");
  return o.coins.filter((c): c is string => typeof c === "string" && COIN_ID.test(c));
}

/**
 * The tracking rule (a copy of a larger coin, or a dollar stablecoin next to USDT): the coin's price is 0.95 to 1.5
 * times the larger coin's (a staked token is worth a little more than what it stakes) AND every change window agrees
 * within a hair, in percentage points: 1H 0.3, 6H 0.5, 12H 0.5, 24H 0.5, 7D 0.6, 30D 1.0. Calibrated on the Dec 4, 2026
 * read: it finds every wrapped, staked, bridged and dollar-pegged coin in the top 200 that the tags miss (USDC, weETH,
 * WBETH, WBNB, JitoSOL, kHYPE, LBTC, BTC.B, ...), and no unrelated pair ranked above 400 once the commodity tokens are
 * set aside (PAX Gold and Tether Gold track gold, not each other: COMMODITY).
 */
export const TRACK = { lo: 0.95, hi: 1.5, tol: [0.3, 0.5, 0.5, 0.5, 0.6, 1.0] } as const;

export function coinTracks(coin: Ticker, larger: Ticker): boolean {
  const r = coin.price / larger.price;
  if (!(r >= TRACK.lo && r <= TRACK.hi)) return false;
  return TRACK.tol.every((tol, k) => {
    const a = coin.pc[k];
    const b = larger.pc[k];
    return a !== null && b !== null && Math.abs(a - b) <= tol;
  });
}

const pct = (x: number | null): number | null => (x === null ? null : x / 100);

/**
 * The heatmap's coins: CoinPaprika's ranking, top down, each coin left out when a tag names it (stablecoin, wrapped,
 * liquid staking, restaking), when LISTED_OUT does, or when it tracks a coin ranked above it (coinTracks; a coin that
 * tracks a stablecoin is a stablecoin; never a commodity token, COMMODITY); the first `top` others are kept. `tags`
 * maps a tag to its coin ids.
 */
export function pickMarket(tickers: Ticker[], tags: Partial<Record<ExcludedTag, string[]>>, top = MARKET_TOP): MarketData {
  const tagged = new Map<string, Why>();
  for (const [tag, why] of Object.entries(EXCLUDED_TAGS) as [ExcludedTag, Why][]) {
    for (const id of tags[tag] || []) if (!tagged.has(id) || why === "stable") tagged.set(id, why);
  }
  const ranked = [...tickers].sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const why = new Map<string, Why>();
  const coins: MarketCoin[] = [];
  const excluded: MarketData["excluded"] = [];
  let updatedAt: number | null = null;
  for (let k = 0; k < ranked.length && coins.length < top; k++) {
    const t = ranked[k];
    let reason: Why | null = tagged.get(t.id) ?? (Object.hasOwn(LISTED_OUT, t.id) ? LISTED_OUT[t.id] : null);
    if (!reason) {
      for (let j = 0; j < k; j++) {
        if (!COMMODITY.has(ranked[j].id) && coinTracks(t, ranked[j])) {
          reason = (tagged.get(ranked[j].id) ?? why.get(ranked[j].id)) === "stable" ? "stable" : "copy";
          break;
        }
      }
    }
    if (reason) {
      why.set(t.id, reason);
      excluded.push({ id: t.id, sym: t.sym, why: reason });
      continue;
    }
    coins.push({ id: t.id, sym: t.sym, name: t.name, rank: t.rank, price: t.price, vol: t.vol, cap: t.cap, ch1h: pct(t.pc[0]), ch24h: pct(t.pc[3]), ch7d: pct(t.pc[4]) });
    if (t.at !== null && (updatedAt === null || t.at > updatedAt)) updatedAt = t.at;
  }
  return { coins, excluded, total: tickers.length, updatedAt };
}
