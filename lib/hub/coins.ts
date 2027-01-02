// The main coins, for joinswarm.ai/crypto (Jesus, Dec 29, 2026: "for people that aren't interested in bittensor we should
// have a more general momentum indicator for looking at normal cryptos and also risk on/ risk off whether you should hold
// or trade them"). Three readings, each a rule that fits in one line:
//   the market   six signs, each on, half on or off: risk on from 4, risk off up to 2 (SIGNS)
//   momentum     six checks of a coin's own price: up from 5, down up to 1 (CHECKS)
//   the score    trade or hold out of 100, as the subnets' (holdScore.ts), half from its price and half from its supply (COIN_PARTS)
// Tried on every coin's daily closes since 2021 before it was built (HUB-NOTES.md "Dec 29, 2026: Crypto"): the signs say
// what the market does now and not what it does next, so the page never says otherwise; the score's readings are the ones
// that did separate the coins worth keeping. Pure: no run-time imports but the hub's own pure modules.
import { AGAINST, MEASURES, type Against } from "./coinRules.ts";
import { HOLD_FROM, MIXED_FROM, levelOf, type Verdict } from "./holdScore.ts";
import { DAY, HOUR, packShape, type SubCandle } from "./subnetCandles.ts";
import type { Tone } from "./subnetFacts.ts";

/** A coin: its ticker, Hyperliquid's name for its perp (a "k" one is 1,000 of the token) and its name. */
export type Coin = { s: string; perp: string; name: string };
const coin = (s: string, name: string, perp = s): Coin => ({ s, perp, name });
/** The largest coins with a year of prices on Hyperliquid, about in order of size; the page puts them in order by their market caps when it knows them. */
export const COINS: readonly Coin[] = [
  coin("BTC", "Bitcoin"), coin("ETH", "Ethereum"), coin("XRP", "XRP"), coin("BNB", "BNB"), coin("SOL", "Solana"), coin("TRX", "TRON"), coin("DOGE", "Dogecoin"), coin("HYPE", "Hyperliquid"),
  coin("ADA", "Cardano"), coin("LINK", "Chainlink"), coin("ZEC", "Zcash"), coin("XMR", "Monero"), coin("XLM", "Stellar"), coin("BCH", "Bitcoin Cash"), coin("LTC", "Litecoin"), coin("SUI", "Sui"),
  coin("AVAX", "Avalanche"), coin("HBAR", "Hedera"), coin("TAO", "Bittensor"), coin("SHIB", "Shiba Inu", "kSHIB"), coin("UNI", "Uniswap"), coin("NEAR", "NEAR Protocol"), coin("AAVE", "Aave"), coin("DOT", "Polkadot"),
  coin("PEPE", "Pepe", "kPEPE"), coin("ONDO", "Ondo"), coin("ICP", "Internet Computer"), coin("ENA", "Ethena"), coin("WLD", "Worldcoin"), coin("RENDER", "Render"), coin("ATOM", "Cosmos"), coin("ARB", "Arbitrum"),
  coin("ALGO", "Algorand"), coin("FIL", "Filecoin"), coin("APT", "Aptos"), coin("INJ", "Injective"), coin("FET", "Fetch.ai"), coin("PUMP", "Pump.fun"), coin("VVV", "Venice"), coin("JUP", "Jupiter"),
];
/** The two markets outside crypto the signs look at, as Hyperliquid's perps: XYZ100, an index of 100 large US companies, and gold. */
export const STOCKS = "xyz:XYZ100";
export const GOLD = "xyz:GOLD";
/** Our own copy of a coin's logo: every coin above has one (tests/hub-coins.test.mjs), so the long list of all the others
 * stays with the Bubbles. */
export const coinLogo = (perp: string): string => `/swarm/coins/v1/${perp}.webp`;
/** What one unit of a perp is in coins. */
export const unitOf = (perp: string): number => (perp.startsWith("k") ? 1000 : 1);

/** Finished days, oldest first, none missing: the last one's UTC day, and [open, high, low, close] of each. */
export type Days = { end: number; bars: (readonly [o: number, h: number, l: number, c: number])[] };

const num = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);
/** Hyperliquid's daily candles as finished days up to and with UTC day `end`; throws when the last one is not there yet. Days nobody
 * traded on are prices it filled in from elsewhere (btcDaily.ts): what is before the last of those is left out. */
export function parseDays(raw: unknown, end: number): Days {
  if (!Array.isArray(raw)) throw new Error("coins: no candles");
  const bars: Days["bars"] = [];
  let next: number | null = null;
  for (const k of raw as Record<string, unknown>[]) {
    const day = num(k?.t) / DAY;
    if (!(day <= end)) continue;
    const [o, h, l, c, v] = [k.o, k.h, k.l, k.c, k.v].map(num);
    if (!(l > 0) || !(h >= l) || !(o > 0) || !(c > 0) || !(v > 0) || (next !== null && day !== next)) bars.length = 0;
    if (l > 0 && h >= l && o > 0 && c > 0 && v > 0) bars.push([o, h, l, c]);
    next = day + 1;
  }
  if (next !== end + 1 || !bars.length) throw new Error("coins: the last day is not there yet");
  return { end, bars };
}

/** A coin's closes with the price now as today's, oldest first. */
export const closesOf = (d: Days, today: number, px: number | null): number[] => {
  const out = d.bars.map((b) => b[3]);
  // a day the reading does not have yet stands at the last one it has
  for (let day = d.end + 1; day < today; day++) out.push(out[out.length - 1]);
  if (d.end < today) out.push(px ?? out[out.length - 1]);
  return out;
};

// ---------- averages and changes over a list of closes

/** Running sums, so an average of any length at any day is one subtraction. */
type Line = { c: readonly number[]; sum: Float64Array };
export function lineOf(c: readonly number[]): Line {
  const sum = new Float64Array(c.length + 1);
  c.forEach((x, i) => (sum[i + 1] = sum[i] + x));
  return { c, sum };
}
/** The average close of the `n` days up to and with day `i`; null without that many. */
const avg = ({ c, sum }: Line, i: number, n: number): number | null => (i < n - 1 || i >= c.length ? null : (sum[i + 1] - sum[i + 1 - n]) / n);
/** How far the price stands from that average, a fraction. */
const from = (l: Line, i: number, n: number): number | null => {
  const a = avg(l, i, n);
  return a === null ? null : l.c[i] / a - 1;
};
/** The change over `n` days up to day `i`, a fraction. `part`: day `i` is not half over, so the close before is nearer to
 * `n` days ago (Jan 1, 2027: just after midnight UTC "7 days" was hardly more than six). */
const change = ({ c }: Line, i: number, n: number, part = false): number | null => (i < n + Number(part) || i >= c.length ? null : c[i] / c[i - n - Number(part)] - 1);

// ---------- momentum: six checks

export const CHECKS = [
  { key: "a20", label: "20-day average", days: 20 },
  { key: "a50", label: "50-day average", days: 50 },
  { key: "a200", label: "200-day average", days: 200 },
  { key: "d7", label: "Past 7 days", days: 7 },
  { key: "d30", label: "Past 30 days", days: 30 },
  { key: "d90", label: "Past 90 days", days: 90 },
] as const;
/** Each check's number, a fraction: over nothing is on. In the order of CHECKS. `part`: as change()'s. */
export function checksOf(l: Line, i = l.c.length - 1, part = false): number[] | null {
  const v = CHECKS.map((k) => (k.key[0] === "a" ? from(l, i, k.days) : change(l, i, k.days, part)));
  return v.some((x) => x === null) ? null : (v as number[]);
}
/** The verdicts in a word, for a row. */
export const HOLD_WORDS: Record<Verdict, string> = { hold: "Hold", mixed: "In between", trade: "Trade", high: "High risk" };
const onOf = (v: readonly number[]): number => v.filter((x) => x > 0).length;
export const momTone = (on: number): Tone => (on >= 5 ? "good" : on >= 2 ? "mid" : "risk");
export const momWord = (on: number): string => (on >= 5 ? "Up" : on >= 2 ? "Mixed" : "Down");

// ---------- trade or hold: half the price, half the supply. A coin's size and its daily swings take nothing off; inflation counts,
// and so does what a coin does against it (Jesus, Dec 29, 2026)

export type CoinPart = "high" | "trend" | "grew" | "against" | "supply";
export const COIN_PARTS: readonly { key: CoinPart; label: string; max: number; rule: string }[] = [
  { key: "high", label: "From 1-year high", max: 35, rule: "How far it stands below its highest close of the past year. Full points within 10%. Down 60% or more is never a hold." },
  { key: "trend", label: "200-day average", max: 15, rule: "Where the price stands next to its average of the past 200 days. Full points from 40% over it, none from 40% under it." },
  { key: "grew", label: "Inflation a year", max: 25, rule: "How many more coins are out than a year ago, after burns. Coins that were locked count when they come out. Full points at 2% or less, none from 15%." },
  { key: "against", label: "Against inflation", max: 15, rule: "A supply cap, cuts to new coins, burns and buybacks. Full points for two or more." },
  { key: "supply", label: "Coins already out", max: 10, rule: "How many of all the coins there will be are out already. The rest can still be sold into the market." },
];
/** No coin that lost more than this from its year's high is a hold (Jesus, Dec 28, 2026: "Really ugly charts should not be holds"). */
export const UGLY = -0.6;
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const pct = (x: number, d = 0): string => `${x > 0 ? "+" : x < 0 ? "-" : ""}${Math.abs(x * 100).toFixed(d)}%`;

/** What CoinMarketCap says about a coin: how many are out, and how many there are or will be. `grew`: how many more than a year before. */
export type Supply = { out: number; all: number | null; grew?: number | null };
/** One reading as the page shows it: its words, its color, its bar of five. */
export type CoinCell = { w: string; tone?: Tone; level: number | null };
export type CoinScore = { score: number; verdict: Verdict; parts: CoinCell[] };

/** A year's inflation in color: on past prices coins that grew 2% or less did best and those over 15% worst (HUB-NOTES.md). */
export const growTone = (x: number): Tone => (x <= 0.04 ? "good" : x <= 0.1 ? "mid" : "risk");
export const growWords = (x: number): string => (Math.abs(x) < 0.0005 ? "0%" : pct(x, Math.abs(x) >= 0.1 ? 0 : 1));

/** A reading that is not known takes its points out of the count: it neither helps nor hurts. Null: under 200 days of prices. */
export function coinScore(l: Line, supply: Supply | null, against: Against | null = null): CoinScore | null {
  const px = l.c[l.c.length - 1];
  const trend = from(l, l.c.length - 1, 200);
  if (trend === null) return null;
  const high = px / Math.max(...l.c.slice(-366)) - 1;
  const grew = supply?.grew ?? null;
  const does = against && MEASURES.filter((m) => against[m.key]?.on).length;
  const share = supply?.all ? Math.min(1, supply.out / supply.all) : null;
  const by: Record<CoinPart, { got: number; tone: Tone; w: string } | null> = {
    high: { got: clamp((high + 0.8) / 0.7), tone: high > -0.35 ? "good" : high > UGLY ? "mid" : "risk", w: high > -0.005 ? "At its high" : pct(high) },
    trend: { got: clamp(0.5 + trend / 0.8), tone: trend > 0 ? "good" : trend > -0.2 ? "mid" : "risk", w: pct(trend) },
    grew: grew === null ? null : { got: clamp((0.15 - grew) / 0.13), tone: growTone(grew), w: growWords(grew) },
    against: does === null ? null : { got: clamp(does / 2), tone: does > 1 ? "good" : does ? "mid" : "risk", w: `${does} of ${MEASURES.length}` },
    supply: share === null ? null : { got: clamp((share - 0.2) / 0.7), tone: share >= 0.85 ? "good" : share >= 0.5 ? "mid" : "risk", w: `${Math.round(share * 100)}%` },
  };
  let got = 0;
  let of = 0;
  for (const p of COIN_PARTS) {
    const x = by[p.key];
    if (!x) continue;
    got += x.got * p.max;
    of += p.max;
  }
  const score = Math.min(high <= UGLY ? HOLD_FROM - 1 : 100, Math.round((got / of) * 100));
  return {
    score,
    verdict: score >= HOLD_FROM ? "hold" : score >= MIXED_FROM ? "mixed" : "trade",
    parts: COIN_PARTS.map((p) => {
      const x = by[p.key];
      return x ? { w: x.w, tone: x.tone, level: levelOf(x.tone, x.got) } : { w: "Not known", level: null };
    }),
  };
}

// ---------- the market: six signs

export const SIGNS = [
  { key: "btc", label: "Bitcoin trend", rule: "Its price next to its 50-day and 200-day averages. Over both is on, over one is half on." },
  { key: "wide", label: "Coins going up", rule: "How many coins stand over their own 50-day average. On from 60%, off under 40%." },
  { key: "alts", label: "Altcoins vs BTC", rule: "How many coins did better than Bitcoin over the past 90 days. On from 60%, off under 40%." },
  { key: "eth", label: "ETH vs BTC", rule: "Ethereum\u2019s past 30 days next to Bitcoin\u2019s. On when it is over 2% ahead, off when it is over 2% behind." },
  { key: "stocks", label: "Stock market", rule: "An index of 100 large US companies (XYZ100), next to its own 50-day and 200-day averages." },
  { key: "gold", label: "Stocks vs gold", rule: "The past 30 days of those stocks next to gold\u2019s, where money goes to be safe. On when stocks are over 2% ahead, off when gold is." },
] as const;
export type SignKey = (typeof SIGNS)[number]["key"];
/** One sign: 1 on, 0.5 half on, 0 off; its words. */
export type Sign = { got: 0 | 0.5 | 1; w: string };
export const signTone = (got: number): Tone => (got === 1 ? "good" : got === 0 ? "risk" : "mid");

export type Mood = "on" | "mixed" | "off";
export const MOODS: Record<Mood, { word: string; tone: Tone }> = { on: { word: "Risk on", tone: "good" }, mixed: { word: "Mixed", tone: "mid" }, off: { word: "Risk off", tone: "risk" } };
/** Out of six: on from 4, off up to 2. */
export const moodOf = (lit: number): Mood => (lit >= 4 ? "on" : lit <= 2 ? "off" : "mixed");

export type MarketLines = { btc: Line; eth: Line; stocks: Line | null; gold: Line | null; /** Every coin but Bitcoin. */ alts: readonly Line[] };
const trio = (x: number, on: number, off: number): 0 | 0.5 | 1 => (x >= on ? 1 : x <= off ? 0 : 0.5);

/** The signs `back` days ago (0: now), in the order of SIGNS; null: its prices don't go back that far. */
export function signsOf(m: MarketLines, back = 0): (Sign | null)[] {
  const at = (l: Line) => l.c.length - 1 - back;
  const trend = (l: Line | null): Sign | null => {
    if (!l) return null;
    const over = [from(l, at(l), 50), from(l, at(l), 200)].filter((x) => x !== null);
    if (!over.length) return null;
    const n = over.filter((x) => x > 0).length / over.length;
    return { got: n === 1 ? 1 : n === 0 ? 0 : 0.5, w: n === 1 ? "Up" : n === 0 ? "Down" : "Mixed" };
  };
  const share = (test: (l: Line) => boolean | null): Sign | null => {
    const all = m.alts.map(test).filter((x) => x !== null);
    if (all.length < 8) return null;
    const n = all.filter(Boolean).length;
    return { got: trio(n / all.length, 0.6, 0.4), w: `${n} of ${all.length}` };
  };
  const ahead = (a: Line | null, b: Line | null): Sign | null => {
    const [x, y] = [a && change(a, at(a), 30), b && change(b, at(b), 30)];
    if (x === null || y === null) return null;
    return { got: trio(x - y, 0.02, -0.02), w: pct(x - y, 1) };
  };
  const btc90 = change(m.btc, at(m.btc), 90);
  return [
    trend(m.btc),
    share((l) => { const x = from(l, at(l), 50); return x === null ? null : x > 0; }),
    btc90 === null ? null : share((l) => { const x = change(l, at(l), 90); return x === null ? null : x > btc90; }),
    ahead(m.eth, m.btc),
    trend(m.stocks),
    ahead(m.stocks, m.gold),
  ];
}
/** How many of six are on; signs that are not known are left out of the count. */
export function litOf(signs: readonly (Sign | null)[]): number {
  const known = signs.filter((x) => x !== null);
  return known.length ? (known.reduce((a, x) => a + x.got, 0) / known.length) * SIGNS.length : 3;
}

/** The mood of each of the last `n` days, the oldest first, today last: over the average of three days, and it ends only
 * half a sign past the line it began at, so a day on the line does not turn it back and forth. */
export function moodsOf(m: MarketLines, n: number): Mood[] {
  const lit = Array.from({ length: n + 2 }, (_, i) => litOf(signsOf(m, n + 1 - i)));
  let was: Mood = "mixed";
  return Array.from({ length: n }, (_, i) => {
    const x = (lit[i] + lit[i + 1] + lit[i + 2]) / 3;
    const now = moodOf(x);
    if (now === "mixed" && ((was === "on" && x > 3.5) || (was === "off" && x < 2.5))) return was;
    return (was = now);
  });
}
/** How many days the last mood has held, today counted. */
export function heldFor(moods: readonly Mood[]): number {
  const now = moods[moods.length - 1];
  let n = 1;
  while (n < moods.length && moods[moods.length - 1 - n] === now) n++;
  return n;
}

// ---------- the page

export type CoinRow = Coin & {
  /** Its price now, 24 hours ago, 7 and 30 days ago, dollars a coin. */
  px: number;
  was: [d1: number | null, d7: number | null, d30: number | null];
  /** The last 30 days as candles (subnetCandles.ts packShape). */
  shape: string;
  /** The six checks, and how many were on a week ago. */
  mom: number[] | null;
  before: number | null;
  score: CoinScore | null;
  /** How many of its coins are out: times the price, its market cap. */
  out: number | null;
  /** How much that grew in a year, a fraction. */
  grew: number | null;
};
export type CoinsView = {
  /** When the prices were read (ms). */
  at: number;
  rows: CoinRow[];
  signs: (Sign | null)[];
  mood: Mood;
  /** The day it turned to that (ms, UTC); null: longer ago than the chart goes. */
  since: number | null;
  /** Each day's mood, one letter (o, m, f), the last one today. */
  moods: string;
  /** Bitcoin's daily candles over those days. */
  btc: SubCandle[];
};
export const MOOD_LETTER: Record<Mood, string> = { on: "o", mixed: "m", off: "f" };
export const LETTER_MOOD: Record<string, Mood> = { o: "on", m: "mixed", f: "off" };

export type CoinRead = { coin: Coin; days: Days; /** Dollars a unit of the perp, now and 24 hours ago. */ px: number; prev: number | null; supply: Supply | null };
/** How many days of moods the page draws. */
export const MOOD_DAYS = 365;

/** Everything the page shows, from every coin's finished days and the prices now. */
export function coinsView({ at, reads, stocks, gold }: { at: number; reads: readonly CoinRead[]; stocks: Days | null; gold: Days | null }): CoinsView | null {
  const today = Math.floor(at / DAY);
  // the day is not half over: what was so many days ago is nearer to the close before
  const early = at - today * DAY < DAY / 2;
  const lines = reads.map((r) => lineOf(closesOf(r.days, today, r.px)));
  const of = (s: string) => lines[reads.findIndex((r) => r.coin.s === s)];
  const [btc, eth] = [of("BTC"), of("ETH")];
  if (!btc || !eth) return null;
  const other = (d: Days | null) => (d ? lineOf(closesOf(d, today, null)) : null);
  const market: MarketLines = { btc, eth, stocks: other(stocks), gold: other(gold), alts: lines.filter((l) => l !== btc) };
  const signs = signsOf(market);
  const n = Math.min(MOOD_DAYS, btc.c.length - 200);
  const moods = moodsOf(market, n);
  const held = heldFor(moods);
  const first = reads.find((r) => r.coin.s === "BTC")!.days;
  // today so far: from where the last day closed to the price now
  const upTo = (d: Days, n: number, px: number): SubCandle[] => {
    const c = barsOf(d).slice(-n);
    const o = c[c.length - 1][4];
    return [...c, [today * DAY, o, Math.max(o, px), Math.min(o, px), px, null]];
  };
  const rows = reads.map(({ coin: c, days, px, prev, supply }, i): CoinRow => {
    const l = lines[i];
    const k = unitOf(c.perp);
    const ago = (d: number) => (l.c.length > d + Number(early) ? l.c[l.c.length - 1 - d - Number(early)] / k : null);
    const week = checksOf(l, l.c.length - 8);
    // a perp's candles are of 1,000 coins where its name says so
    const own = supply && { ...supply, out: supply.out / k, all: supply.all && supply.all / k };
    return {
      ...c,
      px: px / k,
      was: [prev === null ? null : prev / k, ago(7), ago(30)],
      // begun at the midnight its 30 days are counted from (ago)
      shape: packShape(upTo(days, 29 + Number(early), px), DAY, 30 + Number(early), at),
      mom: checksOf(l, undefined, early)?.map((x) => Number(x.toFixed(4))) ?? null,
      before: week && onOf(week),
      score: coinScore(l, own, AGAINST[c.s] ?? null),
      out: supply?.out ?? null,
      grew: supply?.grew ?? null,
    };
  });
  return { at, rows, signs, mood: moods[moods.length - 1], since: held < moods.length ? (today - held + 1) * DAY : null, moods: moods.map((x) => MOOD_LETTER[x]).join(""), btc: upTo(first, n - 1, btc.c[btc.c.length - 1]) };
}
export const litChecks = (r: Pick<CoinRow, "mom">): number | null => r.mom && onOf(r.mom);

/** Finished days as candles. */
export const barsOf = ({ end, bars }: Days): SubCandle[] => bars.map((b, i) => [(end - bars.length + 1 + i) * DAY, b[0], b[1], b[2], b[3], null]);

export type CoinSort = "size" | "mom" | "score";
/** The rows in the order asked for; the largest first among equals. */
export function sortCoins(rows: readonly CoinRow[], by: CoinSort): CoinRow[] {
  const cap = (r: CoinRow) => (r.out === null ? 0 : r.out * r.px);
  const size = rows.some((r) => r.out !== null) ? [...rows].sort((a, b) => cap(b) - cap(a)) : [...rows];
  if (by === "size") return size;
  // the same number of checks: the one that rose more over the past month is first
  const key = by === "mom" ? (r: CoinRow) => (r.mom ? onOf(r.mom) * 10 + Math.max(-5, Math.min(5, r.mom[4])) : -99) : (r: CoinRow) => r.score?.score ?? -1;
  return size.sort((a, b) => key(b) - key(a));
}

// ---------- which of them to show (Jesus, Dec 31, 2026: "I should be able to filter coins on crypto section")

/** How a coin stands now: its score, its momentum, its past day. */
export const STANDS = [
  { key: "hold", label: "Holds", is: (r: CoinRow) => r.score?.verdict === "hold" },
  { key: "mom", label: "Momentum up", is: (r: CoinRow) => r.mom !== null && momTone(onOf(r.mom)) === "good" },
  { key: "day", label: "Up today", is: (r: CoinRow) => r.was[0] !== null && r.px > r.was[0] },
] as const;
/** What a coin is for. By hand, beside CoinMarketCap's own categories (Dec 31, 2026): a coin can be of two kinds, and none is of no kind (tests/hub-coins.test.mjs). */
export const KINDS = [
  { key: "ai", label: "AI", of: ["TAO", "NEAR", "ICP", "RENDER", "FET", "WLD", "VVV", "FIL"] },
  { key: "chain", label: "Layer 1 and 2", of: ["ETH", "BNB", "SOL", "TRX", "HYPE", "ADA", "SUI", "AVAX", "HBAR", "NEAR", "DOT", "ICP", "ATOM", "ARB", "ALGO", "APT", "INJ"] },
  { key: "defi", label: "DeFi", of: ["HYPE", "LINK", "UNI", "AAVE", "ONDO", "ENA", "INJ", "JUP"] },
  { key: "meme", label: "Memes", of: ["DOGE", "SHIB", "PEPE", "PUMP"] },
  { key: "pay", label: "Payments", of: ["BTC", "XRP", "ZEC", "XMR", "XLM", "BCH", "LTC"] },
] as const satisfies readonly { key: string; label: string; of: readonly string[] }[];
/** One of each at most: AI coins that are holds. Null: any. */
export type CoinShow = { stand: (typeof STANDS)[number]["key"] | null; kind: (typeof KINDS)[number]["key"] | null };
export const EVERY_COIN: CoinShow = { stand: null, kind: null };
export function isCoinShow(x: unknown): x is CoinShow {
  const s = x as CoinShow | null;
  return !!s && (s.stand === null || STANDS.some((k) => k.key === s.stand)) && (s.kind === null || KINDS.some((k) => k.key === s.kind));
}
/** The rows of what was picked, in the order they came. */
export function coinsIn(rows: readonly CoinRow[], show: CoinShow): CoinRow[] {
  const stand = STANDS.find((k) => k.key === show.stand);
  const of: readonly string[] | undefined = KINDS.find((k) => k.key === show.kind)?.of;
  return rows.filter((r) => (!stand || stand.is(r)) && (!of || of.includes(r.s)));
}

// ---------- one coin's chart

export type CoinRange = "7d" | "30d" | "90d" | "1y" | "all";
export const COIN_RANGES: readonly { key: CoinRange; label: string; step: number; span: number; each: string; words: string; every: number }[] = [
  { key: "7d", label: "7D", step: 4 * HOUR, span: 7 * DAY, each: "4 hours", words: "the last 7 days", every: 12 },
  { key: "30d", label: "30D", step: 12 * HOUR, span: 30 * DAY, each: "12 hours", words: "the last 30 days", every: 14 },
  { key: "90d", label: "90D", step: DAY, span: 90 * DAY, each: "1 day", words: "the last 90 days", every: 21 },
  { key: "1y", label: "1Y", step: 3 * DAY, span: 365 * DAY, each: "3 days", words: "the last year", every: 30 },
  { key: "all", label: "All", step: 7 * DAY, span: Infinity, each: "1 week", words: "since its first price", every: 52 },
];
/** What the browser is sent for a coin: each range's candles, dollars a coin. `part`: only the ranges that were at hand. */
export type CoinChart = Record<CoinRange, SubCandle[]> & { part?: boolean };

/** Shorter candles as longer ones; weeks begin on Monday. */
export function foldBars(bars: readonly SubCandle[], step: number, since: number): SubCandle[] {
  const shift = step === 7 * DAY ? 3 * DAY : 0;
  const out: SubCandle[] = [];
  for (const [t, o, h, l, c, v] of bars) {
    const at = Math.floor((t + shift) / step) * step - shift;
    if (at < since) continue;
    const last = out[out.length - 1];
    if (!last || last[0] !== at) out.push([at, o, h, l, c, v]);
    else {
      last[2] = Math.max(last[2], h);
      last[3] = Math.min(last[3], l);
      last[4] = c;
      last[5] = last[5] === null || v === null ? null : last[5] + v;
    }
  }
  return out;
}

/** Hyperliquid's candles as they are drawn, only those anybody traded in, in dollars: for one coin where the perp is of 1,000, with what was traded at each one's last price. */
export function parseBars(raw: unknown, unit: number): SubCandle[] {
  if (!Array.isArray(raw)) throw new Error("coins: no candles");
  const out: SubCandle[] = [];
  for (const k of raw as Record<string, unknown>[]) {
    const [t, o, h, l, c, v] = [k?.t, k?.o, k?.h, k?.l, k?.c, k?.v].map(num);
    if (!(l > 0) || !(h >= l) || !(o > 0) || !(c > 0) || !(v > 0) || !Number.isInteger(t)) out.length = 0;
    else out.push([t, o / unit, h / unit, l / unit, c / unit, v * c]);
  }
  return out;
}
/** Every range from the daily candles and the past month's 4 hour ones. A young coin has the ranges it fills. */
export function chartOfCoin(days: readonly SubCandle[], quarters: readonly SubCandle[], now: number): CoinChart {
  const sig = (x: number) => Number(x.toPrecision(6));
  return Object.fromEntries(
    COIN_RANGES.map((r) => {
      const c = foldBars(r.step < DAY ? quarters : days, r.step, r.span === Infinity ? -Infinity : now - r.span);
      return [r.key, c.length < 6 ? [] : c.map((k): SubCandle => [k[0], sig(k[1]), sig(k[2]), sig(k[3]), sig(k[4]), k[5] === null ? null : sig(k[5])])];
    }),
  ) as Record<CoinRange, SubCandle[]>;
}

// ---------- CoinMarketCap's list

/** Its largest coins by ticker: how many are out, how many there are or will be, and its price, to know the coin by. Two
 * coins can share a ticker: the larger one is first in the list and stays. */
export type Listing = Record<string, Supply & { px: number }>;
export function parseListing(raw: unknown): Listing {
  const data = (raw as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) throw new Error("coins: CoinMarketCap sent no list");
  const want = new Set(COINS.map((c) => c.s));
  const out: Listing = {};
  for (const c of data as Record<string, unknown>[]) {
    const s = String(c?.symbol ?? "");
    if (!want.has(s) || out[s]) continue;
    const px = num((c.quote as { USD?: { price?: unknown } } | undefined)?.USD?.price);
    const [free, total, most] = [c.circulating_supply, c.total_supply, c.max_supply].map(num);
    if (!(px > 0) || !(free > 0)) continue;
    // no most there will ever be: as many as there are now
    const all = most > 0 ? most : total > 0 ? total : null;
    out[s] = { px, out: Math.round(free), all: all === null ? null : Math.round(all) };
  }
  if (Object.keys(out).length < COINS.length / 2) throw new Error(`coins: only ${Object.keys(out).length} of them on CoinMarketCap's list`);
  return out;
}
/** A coin's own line of it, or null: a price this far from ours is another coin's of the same name. (The committed list has no prices.) */
export const supplyOf = (list: Listing | null, s: string, px: number): Supply | null => {
  const x = list?.[s];
  return x && (!x.px || Math.abs(x.px / px - 1) < 0.35) ? { out: x.out, all: x.all } : null;
};

/** How many of each coin were out on some days of the past year, and what a coin whose count can't be trusted makes in a year. */
export type YearSeed = { days: readonly string[]; out: Record<string, readonly (number | null)[]>; made: Record<string, number> };
/** How much a coin's supply grew in a year, a fraction: from the reading closest to a year before, or the oldest there is, as
 * a rate a year. Null: nothing old enough. */
export function grewOf(seed: YearSeed, s: string, out: number, today: number): number | null {
  const made = seed.made[s];
  if (made) return made / (out - made);
  const was = seed.days.flatMap((d, i) => {
    const x = seed.out[s]?.[i];
    return x ? [{ ago: today - Date.parse(d) / DAY, x }] : [];
  });
  const then = was.filter((w) => w.ago >= 350).at(-1) ?? was[0];
  return then && then.ago >= 85 ? (out / then.x) ** (365 / then.ago) - 1 : null;
}
