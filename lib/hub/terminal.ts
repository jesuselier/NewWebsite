// The members' terminal (joinswarm.ai/terminal; Jesus, Dec 28, 2026: "It would be cool if you could build a modular
// terminal section in the paid part where people can add and organize the different subnets, metrics they're looking at or
// for"): the kinds of tiles, the numbers a watchlist can show, a layout as it is kept in the member's own browser, and the
// sums behind the TAO tiles. Pure; the screen is app/(swarm)/swarm/terminal, the readings sources-subnet-pages.ts getTerminal.
import { parseInds, type IndKey } from "./chartTools.ts";
import { frameKept, type FrameKey } from "./frames.ts";
import type { LinkRow } from "./glance.ts";
import type { Verdict } from "./holdScore.ts";
import type { Near, Since, SinceTao } from "./pastChart.ts";
import type { SubCandle } from "./subnetCandles.ts";
import type { Tone } from "./subnetFacts.ts";
import { SIZES, type SizeKey } from "./tape.ts";
import { movedAt } from "./trending.ts";

// ---------- what the screen is given

/** How far back a change is counted. The hour is in `TermRow.hour`, the others are in `TermRow.was`, in this order. */
export const BACKS = [
  { key: "h1", label: "1 hour", short: "1H" },
  { key: "d1", label: "24 hours", short: "24H" },
  { key: "d7", label: "7 days", short: "7D" },
  { key: "d30", label: "30 days", short: "30D" },
  { key: "d90", label: "90 days", short: "90D" },
] as const;
export type Back = (typeof BACKS)[number]["key"];
/** The hour before the page was read, in steps: the page may be a while old when the price now is a minute old, and an
 * hour's change must still be an hour's. */
export const HOUR_STEPS = 6;
export const STEP_MS = 600_000;

/** The six readings of the score a watchlist can show, in the order of `TermRow.marks`. */
export const MARKS = ["revenue", "inflation", "team", "holders", "pool", "removal"] as const;
export type Mark = { /** To sort by. */ x: number | null; tone?: Tone; /** As the score has it. */ text: string };

export type TermRow = {
  n: number;
  name: string;
  slug: string;
  logo: string | null;
  /** What it does in two words (subnetTags.ts). */
  tag?: string;
  /** Price, market cap, traded in 24 hours and what went in minus out over a day and a week, in TAO. */
  px: number | null;
  cap: number | null;
  vol: number | null;
  in1: number | null;
  in7: number | null;
  /** The day's volume as so many normal days, and what people bought and sold in it (marketDay.ts). */
  busy: number | null;
  side: [bought: number, sold: number] | null;
  /** Its price a day, a week, 30 and 90 days before, in TAO and in dollars; null: not known, or it did not exist yet. */
  was: { tao: (number | null)[]; usd: (number | null)[] };
  /** Its price in TAO an hour before the page was read, and every STEP_MS since. */
  hour: (number | null)[];
  score: number | null;
  verdict: Verdict | null;
  /** What makes a red score red. */
  why?: string;
  marks: Mark[] | null;
  /** The TAO in its pool: what everyone could sell into. */
  pool: number;
  /** The tokens in it and what a trade pays (parts of 65,535): with them the Terminal says what a trade would get (tradeCost.ts). */
  deep: [tokens: number, fee: number] | null;
  /** The wallets with at least one of its tokens, and the part of them all the ten biggest hold; null: not read. */
  own: [holders: number, top10: number] | null;
  /** Its website, code, X and Discord. */
  links: LinkRow;
};

/** What a quick look at a subnet shows (whale watch's window). */
export type NetRow = Pick<TermRow, "n" | "px" | "cap" | "vol" | "busy" | "side" | "in1" | "was" | "score" | "verdict" | "why">;
export const netRow = ({ n, px, cap, vol, busy, side, in1, was, score, verdict, why }: TermRow): NetRow => ({ n, px, cap, vol, busy, side, in1, was, score, verdict, why });

/** TAO against its 20 weeks: the average of the last 20 weekly closes and their 21 week EMA. */
export type Trend = { weeks: [t: number, close: number, avg: number | null, ema: number | null][]; avg: number; ema: number };
/** TAO's change month by month, a row a year, January first; null: no trading, or still to come. */
export type Months = { year: number; by: (number | null)[]; /** The whole year's. */ all: number | null }[];

export type TermView = {
  at: number;
  taoUsd: number | null;
  /** TAO's own, in dollars, as a row has them. */
  taoWas: (number | null)[];
  taoHour: (number | null)[];
  rows: TermRow[];
  trend: Trend | null;
  months: Months;
  /** The closes the running month and the running year are counted from. */
  from: { month: number | null; year: number | null };
};

/** One chart's candles, from the terminal's own route: TAO (n 0) in dollars only, a subnet in both. */
export type ChartRange = { key: string; label: string; step: number; each: string; words: string; every: number };
export type ChartData = { n: number; at: number; ranges: ChartRange[]; usd: Record<string, SubCandle[] | null>; tao: Record<string, SubCandle[] | null> | null; /** The closes before each range (subnetCandles.ts closesBefore). */ lead?: { usd: Record<string, number[]>; tao: Record<string, number[]> }; opens: { usd: Record<string, number | null>; tao: Record<string, number | null> }; /** What joins these candles to the older ones a browser fetches when it goes back (pastChart.ts). */ since?: Since; near?: Near; sinceTao?: SinceTao };

// ---------- the numbers a watchlist can show

export type Live = { /** A subnet's price now in TAO, and TAO's in dollars. */ px: number | null; usd: number | null; unit: "usd" | "tao"; /** When that price is from. */ at: number };
export type ColKind = "price" | "change" | "amount" | "signed" | "score" | "mark";
export type ColKey = "price" | Back | "cap" | "vol" | "in1" | "in7" | "score" | (typeof MARKS)[number];
export const COLS: readonly { key: ColKey; label: string; short: string; kind: ColKind }[] = [
  { key: "price", label: "Price", short: "Price", kind: "price" },
  ...BACKS.map((b) => ({ key: b.key, label: `${b.label} change`, short: b.short, kind: "change" as const })),
  { key: "cap", label: "Market cap", short: "Mkt cap", kind: "amount" },
  { key: "vol", label: "Volume, 24 hours", short: "Volume", kind: "amount" },
  { key: "in1", label: "Token inflows, 24 hours", short: "Inflow 24H", kind: "signed" },
  { key: "in7", label: "Token inflows, 7 days", short: "Inflow 7D", kind: "signed" },
  { key: "score", label: "Trade or Hold score", short: "Score", kind: "score" },
  { key: "revenue", label: "Revenue a year", short: "Revenue", kind: "mark" },
  { key: "inflation", label: "Inflation a year", short: "Inflation", kind: "mark" },
  { key: "team", label: "Team tokens locked", short: "Team lock", kind: "mark" },
  { key: "holders", label: "If biggest whale sells", short: "Whale sells", kind: "mark" },
  { key: "pool", label: "Pool liquidity a year", short: "Pool", kind: "mark" },
  { key: "removal", label: "Removal risk", short: "Removal", kind: "mark" },
];
const COL_KEYS = new Set<string>(COLS.map((c) => c.key));
export const colOf = (key: ColKey) => COLS.find((c) => c.key === key)!;

/** Which of the hour's prices is an hour old by now; null: the page is older than the hour it has. */
export function hourStep(readAt: number, now: number): number | null {
  const i = Math.floor((now - readAt) / STEP_MS + 0.5);
  return i > HOUR_STEPS ? null : Math.max(0, i);
}

/** Which of the hour's prices a change is measured from at the price now. A reading that did not come through left every
 * subnet's hour blank for ten minutes: the one next to it stands in. */
function hourFrom(r: Pick<TermRow, "hour">, live: Pick<Live, "unit" | "at">, view: Pick<TermView, "at" | "taoHour">): number | undefined {
  const s = hourStep(view.at, live.at);
  return s === null ? undefined : [s, s + 1, s - 1].find((x) => r.hour[x] && (live.unit === "tao" || view.taoHour[x]));
}
/** When a price that is up or down by `ch` over the past hour, in TAO, got there (trending.ts movedAt); null: just now. */
export function hourMoved(r: Pick<TermRow, "hour">, ch: number, at: number, view: Pick<TermView, "at" | "taoHour">): number | null {
  const i = hourFrom(r, { unit: "tao", at }, view);
  return i === undefined ? null : movedAt(r.hour[i]!, ch, r.hour.slice(i + 1).map((p, k) => [view.at - (HOUR_STEPS - i - 1 - k) * STEP_MS, p] as const));
}

/** A row's change over one of BACKS, at the price now, in the chosen unit. */
export function changeOf(r: Pick<TermRow, "hour" | "was">, back: Back, live: Live, view: Pick<TermView, "at" | "taoHour">): number | null {
  let was: number | null = null;
  if (back === "h1") {
    const i = hourFrom(r, live, view);
    was = i === undefined ? null : live.unit === "usd" ? r.hour[i]! * view.taoHour[i]! : r.hour[i];
  } else was = (live.unit === "usd" ? r.was.usd : r.was.tao)[BACKS.findIndex((b) => b.key === back) - 1];
  const now = live.px === null ? null : live.unit === "usd" ? (live.usd === null ? null : live.px * live.usd) : live.px;
  return was && now !== null ? now / was - 1 : null;
}

/** What stands in for a change that is not known: a subnet that was there over a longer time is not new, its price of then just was not read. */
export function noChange(r: Pick<TermRow, "was">, back: Back): "New" | "" {
  return r.was.tao.slice(BACKS.findIndex((b) => b.key === back)).some((x) => x !== null) ? "" : "New";
}

/** The number a column sorts by. */
export function sortValue(r: TermRow, key: ColKey, live: Live, view: Pick<TermView, "at" | "taoHour">): number | null {
  const kind = colOf(key).kind;
  if (kind === "change") return changeOf(r, key as Back, live, view);
  if (kind === "mark") return r.marks?.[MARKS.indexOf(key as (typeof MARKS)[number])]?.x ?? null;
  if (key === "price") return live.px;
  if (key === "cap") return r.cap === null || !r.px || live.px === null ? r.cap : (r.cap * live.px) / r.px;
  return key === "score" ? r.score : r[key as "vol" | "in1" | "in7"];
}

/** Rows in a column's order, what is not known always last. */
export function sortRows(rows: readonly TermRow[], key: ColKey, up: boolean, live: (r: TermRow) => Live, view: Pick<TermView, "at" | "taoHour">): TermRow[] {
  return rows
    .map((r) => [r, sortValue(r, key, live(r), view)] as const)
    .sort((a, b) => (a[1] === null ? (b[1] === null ? 0 : 1) : b[1] === null ? -1 : up ? a[1] - b[1] : b[1] - a[1]))
    .map(([r]) => r);
}

/** How many subnets rose more than TAO did: their price in TAO is higher than it was. */
export function seasonOf(rows: readonly TermRow[], back: Exclude<Back, "h1">, px: (r: TermRow) => number | null): { beat: number; of: number } {
  const i = BACKS.findIndex((b) => b.key === back) - 1;
  let beat = 0;
  let of = 0;
  for (const r of rows) {
    const was = r.was.tao[i];
    const now = px(r);
    if (!was || now === null) continue;
    of++;
    if (now > was) beat++;
  }
  return { beat, of };
}
/** What that share is called: three quarters either way, the usual line for an altcoin season. */
export const seasonWord = (share: number): string => (share >= 0.75 ? "Subnet season" : share <= 0.25 ? "TAO season" : "No clear winner");

// ---------- TAO's weeks and months

const DAY = 86_400_000;
/** The week a day belongs to, by the Monday it starts on (UTC; Jan 1, 1970 was a Thursday). */
const weekOf = (t: number): number => Math.floor((t / DAY + 3) / 7);

/** Weekly closes with their 20 week average and 21 week EMA. `days`: [start of the UTC day, close], oldest first; the last one may still be running. */
export function trendOf(days: readonly (readonly [t: number, close: number])[], keep = 104): Trend | null {
  const weeks: [number, number][] = [];
  for (const [t, c] of days) {
    const last = weeks.at(-1);
    if (last && weekOf(last[0]) === weekOf(t)) last[1] = c;
    else weeks.push([(weekOf(t) * 7 - 3) * DAY, c]);
  }
  if (weeks.length < 42) return null;
  // an EMA begins as the average of its first 21 weeks
  let ema = 0;
  let sum = 0;
  const out: Trend["weeks"] = weeks.map(([t, c], i) => {
    sum += c - (i >= 20 ? weeks[i - 20][1] : 0);
    if (i < 21) ema += c / 21;
    else ema += (c - ema) * (2 / 22);
    return [t, c, i >= 19 ? sum / 20 : null, i >= 20 ? ema : null];
  });
  const end = out[out.length - 1];
  return { weeks: out.slice(-keep).map(([t, c, a, e]) => [t, r2(c), a && r2(a), e && r2(e)]), avg: r2(end[2]!), ema: r2(end[3]!) };
}
const r2 = (x: number): number => Number(x.toPrecision(5));

/** Where the price stands against its band. */
export const trendState = (usd: number, t: Pick<Trend, "avg" | "ema">): "above" | "inside" | "below" => (usd > Math.max(t.avg, t.ema) ? "above" : usd < Math.min(t.avg, t.ema) ? "below" : "inside");

/** Each month's change, from one month's last close to the next one's (UTC). The first month has nothing to count from. */
export function monthsOf(days: readonly (readonly [t: number, close: number])[]): { months: Months; from: TermView["from"] } {
  const ends: [year: number, month: number, close: number][] = [];
  for (const [t, c] of days) {
    const d = new Date(t);
    const [y, m] = [d.getUTCFullYear(), d.getUTCMonth()];
    const last = ends.at(-1);
    if (last && last[0] === y && last[1] === m) last[2] = c;
    else ends.push([y, m, c]);
  }
  const years = new Map<number, (number | null)[]>();
  ends.forEach(([y, m, c], i) => {
    const by = years.get(y) ?? years.set(y, Array<number | null>(12).fill(null)).get(y)!;
    by[m] = i ? c / ends[i - 1][2] - 1 : null;
  });
  const lastOf = (y: number) => ends.filter((e) => e[0] === y).at(-1)?.[2] ?? null;
  const months = [...years].map(([year, by]) => {
    const [from, to] = [lastOf(year - 1), lastOf(year)];
    return { year, by, all: from && to ? to / from - 1 : null };
  });
  const now = ends.at(-1)?.[0] ?? 0;
  return { months: months.reverse(), from: { month: ends.at(-2)?.[2] ?? null, year: lastOf(now - 1) } };
}

// ---------- the tiles

export type TileKind = "chart" | "board" | "list" | "stats" | "holders" | "tape" | "feed" | "trending" | "fresh" | "movers" | "moves" | "flow" | "whales" | "teams" | "wallet" | "alerts" | "news" | "signals" | "swap" | "trend" | "months" | "season";
/** A tile's size: columns out of 12, and rows. `min`: the least it still reads well at. */
export type Spec = { name: string; line: string; w: number; h: number; minW: number; minH: number };
export const TILES: Readonly<Record<TileKind, Spec>> = {
  chart: { name: "Price chart", line: "Candlesticks for TAO or any subnet", w: 7, h: 5, minW: 4, minH: 4 },
  board: { name: "Subnets", line: "Trending, most holders, top and starred", w: 3, h: 10, minW: 2, minH: 4 },
  list: { name: "Watchlist", line: "The subnets and wallets you star", w: 5, h: 5, minW: 3, minH: 3 },
  stats: { name: "One subnet", line: "Its key numbers in color", w: 4, h: 5, minW: 3, minH: 3 },
  holders: { name: "Biggest wallets", line: "Who owns the subnet you tap", w: 4, h: 5, minW: 2, minH: 3 },
  tape: { name: "Live trades", line: "Every trade as its block arrives", w: 4, h: 5, minW: 2, minH: 3 },
  feed: { name: "Activity", line: "Trades, moves and new subnets together", w: 4, h: 6, minW: 3, minH: 3 },
  trending: { name: "Trending", line: "Moves over 5%, the newest on top", w: 4, h: 6, minW: 3, minH: 3 },
  fresh: { name: "New subnets", line: "The last ones registered", w: 4, h: 6, minW: 3, minH: 3 },
  movers: { name: "Movers", line: "The biggest gains and falls", w: 4, h: 5, minW: 3, minH: 3 },
  moves: { name: "Whale moves", line: "Every move over $100,000", w: 5, h: 5, minW: 2, minH: 3 },
  flow: { name: "Money flow", line: "Which subnets TAO leaves and enters", w: 3, h: 5, minW: 2, minH: 3 },
  whales: { name: "Biggest whales", line: "What each one holds and does", w: 6, h: 5, minW: 4, minH: 3 },
  teams: { name: "Team wallets", line: "Which teams moved tokens out", w: 4, h: 5, minW: 3, minH: 3 },
  wallet: { name: "Portfolio", line: "What you hold and what it made", w: 5, h: 8, minW: 2, minH: 3 },
  alerts: { name: "Alerts", line: "Big moves in what you hold", w: 4, h: 5, minW: 3, minH: 3 },
  news: { name: "News", line: "Announcements, posts and the big trades", w: 4, h: 6, minW: 3, minH: 3 },
  signals: { name: "Signals", line: "New posts from the Swarm Discord", w: 4, h: 5, minW: 2, minH: 3 },
  swap: { name: "Buy and sell", line: "What a trade would get you", w: 3, h: 3, minW: 2, minH: 3 },
  trend: { name: "TAO trend", line: "Above or below its 20-week band", w: 4, h: 4, minW: 3, minH: 3 },
  months: { name: "TAO by month", line: "What it gained or lost each month", w: 6, h: 4, minW: 5, minH: 3 },
  season: { name: "Subnet season", line: "How many subnets beat TAO", w: 4, h: 3, minW: 3, minH: 2 },
};
export const KINDS = Object.keys(TILES) as TileKind[];
/** What a tile's tab says on a phone, where one tile shows at a time. */
export const TABS: Readonly<Record<TileKind, string>> = {
  chart: "Chart", board: "Subnets", list: "Watchlist", stats: "Numbers", holders: "Wallets", tape: "Trades", feed: "Activity", trending: "Trending", fresh: "New",
  movers: "Movers", moves: "Moves", flow: "Flow", whales: "Whales", teams: "Teams", wallet: "Portfolio", alerts: "Alerts", news: "News", signals: "Signals", swap: "Buy/Sell", trend: "TAO trend", months: "Months", season: "Season",
};
export const COLUMNS = 12;
/** More than the ten rows of one screen: a tile may grow where the others have nothing to give (tiling.ts). */
export const MAX_H = 16;
export const MAX_TILES = 24;

/** A list's filters (Jesus, Dec 28, 2026: "Take inspiration from pump fun, other terminals like FOMO"): each names one of CUTS. */
export type Cut = { cap?: string; vol?: string; score?: Verdict };
/** In dollars, from and up to. */
export const CUTS = {
  cap: [
    { key: "s", label: "Under $1M", lo: 0, hi: 1e6 },
    { key: "m", label: "$1M to $5M", lo: 1e6, hi: 5e6 },
    { key: "l", label: "Over $5M", lo: 5e6, hi: Infinity },
  ],
  vol: [
    { key: "s", label: "Over $10K", lo: 1e4, hi: Infinity },
    { key: "m", label: "Over $50K", lo: 5e4, hi: Infinity },
    { key: "l", label: "Over $250K", lo: 25e4, hi: Infinity },
  ],
} as const;
export const CUT_SCORES = ["hold", "mixed", "trade", "high"] as const satisfies readonly Verdict[];
/** The tiles that list subnets by their numbers. */
export const CUTTABLE: readonly TileKind[] = ["list", "trending", "movers"];

function parseCut(raw: unknown): Cut | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { cap, vol, score } = raw as Record<string, unknown>;
  const cut: Cut = {
    ...(CUTS.cap.some((c) => c.key === cap) ? { cap: cap as string } : {}),
    ...(CUTS.vol.some((c) => c.key === vol) ? { vol: vol as string } : {}),
    ...(CUT_SCORES.some((s) => s === score) ? { score: score as Verdict } : {}),
  };
  return Object.keys(cut).length ? cut : null;
}

/** Whether a subnet passes a list's filters at the prices now; a number nobody knows passes none. */
export function keeps(r: Pick<TermRow, "cap" | "px" | "vol" | "verdict">, cut: Cut | undefined, live: Pick<Live, "px" | "usd">): boolean {
  if (!cut) return true;
  const fits = (tao: number | null, of: { lo: number; hi: number } | undefined) => !of || (tao !== null && live.usd !== null && tao * live.usd >= of.lo && tao * live.usd < of.hi);
  const cap = r.cap !== null && r.px && live.px !== null ? (r.cap * live.px) / r.px : r.cap;
  return fits(cap, CUTS.cap.find((c) => c.key === cut.cap)) && fits(r.vol, CUTS.vol.find((c) => c.key === cut.vol)) && (!cut.score || r.verdict === cut.score);
}

export type TileState = {
  id: string;
  kind: TileKind;
  w: number;
  h: number;
  /** The subnet of a chart, a card or the trades; 0 is TAO, left out: all of them. */
  n?: number;
  /** A chart or a card that stays on its subnet when another is tapped in a list. */
  pin?: true;
  /** Trades or whale moves that go to the subnet tapped, as a chart does. */
  go?: true;
  /** News of the starred subnets only; of one, `n` says which. */
  stars?: true;
  /** One subnet's numbers, turned to its biggest wallets; the watchlist, turned to the starred wallets; the list of subnets, by one of BOARDS. */
  tab?: "holders" | "wallets" | "top" | "stars" | "sell";
  /** The smallest trade a subnet's own trades show; left out: the first of SIZES (tape.ts). */
  min?: SizeKey;
  /** What a list leaves out (keeps below). */
  cut?: Cut;
  /** A watchlist that opens on every subnet, not on the ones the member starred. */
  all?: boolean;
  /** A watchlist's numbers, and its order. */
  cols?: ColKey[];
  sort?: ColKey;
  up?: true;
  back?: Back;
  /** What a chart's candles cover (frames.ts), and what is drawn over them (chartTools.ts INDICATORS). */
  range?: FrameKey;
  ind?: IndKey[];
};
export type Layout = { v: 1; tiles: TileState[] };
/** What the list of subnets can be (Jesus, Dec 30, 2026: "u should be able to choose between trending, most holders, top subnets there"). */
export const BOARDS = [
  { key: "trending", label: "Trending" },
  { key: "holders", label: "Holders" },
  { key: "top", label: "Top" },
  { key: "stars", label: "Starred" },
] as const;
export type Board = (typeof BOARDS)[number]["key"];

const between = (x: unknown, lo: number, hi: number, other: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : other);
const isNet = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x < 10_000;

/** A layout as it was kept, made safe: what this version doesn't know is dropped, never guessed. Null: nothing usable. */
export function parseLayout(raw: unknown): Layout | null {
  const list = (raw as { v?: unknown; tiles?: unknown } | null)?.tiles;
  if ((raw as { v?: unknown } | null)?.v !== 1 || !Array.isArray(list)) return null;
  const seen = new Set<string>();
  const tiles = list.slice(0, MAX_TILES).flatMap((x: Record<string, unknown> | null): TileState[] => {
    const kind = x?.kind as TileKind;
    if (!x || !Object.hasOwn(TILES, kind)) return [];
    const spec = TILES[kind];
    let id = typeof x.id === "string" && /^[a-z0-9]{1,12}$/.test(x.id) ? x.id : "";
    if (!id || seen.has(id)) id = freeId(seen);
    seen.add(id);
    const cut = CUTTABLE.includes(kind) ? parseCut(x.cut) : null;
    const range = frameKept(x.range);
    const cols = Array.isArray(x.cols) ? [...new Set(x.cols.filter((c): c is ColKey => COL_KEYS.has(c as string)))] : [];
    const ind = kind === "chart" ? parseInds(x.ind) : [];
    return [{
      id,
      kind,
      w: between(x.w, spec.minW, COLUMNS, spec.w),
      h: between(x.h, spec.minH, MAX_H, spec.h),
      ...(isNet(x.n) ? { n: x.n } : {}),
      ...(x.pin === true ? { pin: true as const } : {}),
      ...(x.go === true ? { go: true as const } : {}),
      ...(kind === "news" && x.stars === true ? { stars: true as const } : {}),
      ...((kind === "stats" && x.tab === "holders") || (kind === "list" && x.tab === "wallets") || (kind === "swap" && x.tab === "sell") || (kind === "board" && BOARDS.slice(1).some((b) => b.key === x.tab)) ? { tab: x.tab as TileState["tab"] } : {}),
      ...(kind === "tape" && SIZES.slice(1).some((s) => s.key === x.min) ? { min: x.min as SizeKey } : {}),
      ...(cut ? { cut } : {}),
      ...(kind === "list" && typeof x.all === "boolean" ? { all: x.all } : {}),
      ...(cols.length ? { cols } : {}),
      ...(COL_KEYS.has(x.sort as string) ? { sort: x.sort as ColKey } : {}),
      ...(x.up === true ? { up: true as const } : {}),
      ...(BACKS.some((b) => b.key === x.back) ? { back: x.back as Back } : {}),
      ...(range ? { range } : {}),
      ...(ind.length ? { ind } : {}),
    }];
  });
  return { v: 1, tiles };
}

function freeId(taken: ReadonlySet<string>): string {
  for (let i = 1; ; i++) if (!taken.has(`t${i}`)) return `t${i}`;
}

const make = (tiles: Omit<TileState, "id">[]): Layout => ({ v: 1, tiles: tiles.map((t, i) => ({ id: `t${i + 1}`, ...t })) });
export const WATCH_COLS: readonly ColKey[] = ["price", "d1", "d7", "vol"];
/** It fills one computer screen (Jesus, Dec 29, 2026: "ways to optimize the site so people can get the information they
 * need on one screen for the terminal"): ten rows with no hole, and the grid makes the rows as tall as the window allows. */
export const FIT = 10;
/**
 * What a member starts with, theirs to change (Jesus, Dec 30, 2026, with a picture of FOMO's terminal: "Trader terminal
 * should also look like this ... live trades under the trader section / about btc can be whale moves / your position can be
 * portfolio, what you have open / and buy/sell you can have a coming soon teaser"): the subnets to pick from on the left,
 * the one that is picked in the middle with its own trades beside it, the news on the right (Dec 30: "take off whale moves
 * from terminal tab and instead put news on where the buy and sell is / it needs more space"). One screen: the
 * four others said what Trending, Whale watch, Portfolio and Scores in the bar over it say ("the tabs on terminal seem to
 * repeat themselves?").
 */
export const START: Layout = make([
  { kind: "board", w: 2, h: 10 },
  { kind: "chart", w: 5, h: 7, n: 64 },
  { kind: "tape", w: 2, h: 7, n: 64, go: true },
  { kind: "news", w: 3, h: 7 },
  { kind: "swap", w: 2, h: 3 },
  { kind: "signals", w: 3, h: 3 },
  { kind: "holders", w: 2, h: 3, n: 64 },
  { kind: "wallet", w: 3, h: 3 },
]);

/** What is kept in the browser: the layout, null when it is the start; and the one the member had before. */
export type Saved = { v: 2; layout: Layout | null; old?: Layout; /** Wallets and subnets once typed into a tile, until the browser has put them where they are now (_components/store.ts moveIn). */ typed?: { addr: string[]; ns: number[] } };
export const FRESH: Saved = { v: 2, layout: null };
const isStart = (l: Layout): boolean => l.tiles.length === START.tiles.length && l.tiles.every((t, i) => Object.entries({ ...START.tiles[i], ...t }).every(([k, x]) => START.tiles[i][k as keyof TileState] === x && t[k as keyof TileState] === x));
const shape = (l: Layout): string => l.tiles.map((t) => `${t.kind}${t.w}x${t.h}`).join();
/** How the first of five screens started until Dec 30, 2026. A tap on a subnet was enough to keep one, so one with these tiles at these sizes was never arranged by anybody. */
const BEFORE: ReadonlySet<string> = new Set([
  "chart7x6,list5x6,tape4x6,holders4x6,trending4x6",
  "list3x10,chart6x6,trending3x5,tape3x5,stats3x4,holders3x4",
  "list3x10,chart6x6,trending3x5,tape3x5,stats3x4,tape3x4",
  "news3x7,chart6x6,trending3x5,tape3x5,stats3x4,tape3x4,list3x3",
]);
/** And how the one screen started. */
const BEFORE_ONE: ReadonlySet<string> = new Set(["board2x10,chart6x7,tape2x7,swap2x3,moves2x3,wallet2x4,holders2x3,news3x3,signals3x3"]);
/** The start of now for a layout nobody arranged, with what was chosen in its tiles. */
function renewed(l: Layout | null): Layout | null {
  if (!l || !BEFORE_ONE.has(shape(l))) return l;
  const tiles = START.tiles.map((t) => ({ ...(l.tiles.find((x) => x.kind === t.kind) ?? t), id: t.id, w: t.w, h: t.h }));
  return isStart({ v: 1, tiles }) ? null : { v: 1, tiles };
}

/** Everybody gets the new start once, on the subnet they were on, with their range and lines; what somebody arranged stays theirs to go back to. */
function fromFive(screens: Record<string, unknown>): Saved {
  const was = parseLayout(screens.trader);
  const [chart, news] = (["chart", "news"] as const).map((k) => was?.tiles.find((t) => t.kind === k));
  const tiles = START.tiles.map((t) => (t.kind === "chart" && chart ? { ...t, ...(chart.range ? { range: chart.range } : {}), ...(chart.ind ? { ind: chart.ind } : {}) } : t.kind === "news" && news?.stars ? { ...t, stars: true as const } : t));
  const next = chart ? lookAt({ v: 1, tiles }, chart.n ?? 0) : START;
  const all = Object.values(screens).flatMap((s) => (s as { tiles?: Record<string, unknown>[] } | null)?.tiles ?? []);
  const addr = [...new Set(all.flatMap((t) => (typeof t?.addr === "string" && /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(t.addr) ? [t.addr] : [])))];
  const ns = [...new Set(all.flatMap((t) => (Array.isArray(t?.ns) ? t.ns.filter((n): n is number => isNet(n) && n > 0) : [])))].slice(0, 200);
  return {
    v: 2,
    layout: isStart(next) ? null : next,
    ...(was?.tiles.length && !BEFORE.has(shape(was)) ? { old: was } : {}),
    ...(addr.length || ns.length ? { typed: { addr, ns } } : {}),
  };
}

export function parseSaved(text: string | null): Saved {
  try {
    const raw = JSON.parse(text ?? "null") as { v?: unknown; layout?: unknown; old?: unknown; screens?: Record<string, unknown> } | null;
    if (raw?.v === 1) return fromFive(raw.screens ?? {});
    if (raw?.v !== 2) return FRESH;
    const old = parseLayout(raw.old);
    return { v: 2, layout: renewed(parseLayout(raw.layout)), ...(old ? { old } : {}) };
  } catch {
    return FRESH;
  }
}

// ---------- changing a layout

export const addTile = (l: Layout, kind: TileKind): Layout => {
  if (l.tiles.length >= MAX_TILES) return l;
  const { w, h } = TILES[kind];
  // another chart is on the time frame of the one that is there
  const range = l.tiles.find((t) => t.kind === "chart")?.range;
  return { v: 1, tiles: [...l.tiles, { id: freeId(new Set(l.tiles.map((t) => t.id))), kind, w, h, ...(kind === "chart" ? { n: 0, ...(range ? { range } : {}) } : kind === "stats" || kind === "holders" ? { n: 64 } : kind === "list" ? { all: false } : {}) }] };
};
/** `next`: undefined takes an option away. */
export const setTile = (l: Layout, id: string, next: Partial<TileState>): Layout =>
  parseLayout({ v: 1, tiles: l.tiles.map((t) => (t.id === id ? { ...t, ...next, id } : t)) }) ?? l;
/** The next layout with every tile that is as it was the same object as before. */
export function settled(was: Layout, next: Layout): Layout {
  const by = new Map(was.tiles.map((t) => [t.id, t]));
  const tiles = next.tiles.map((t) => {
    const old = by.get(t.id);
    return old && (old === t || JSON.stringify(old) === JSON.stringify(t)) ? old : t;
  });
  return { ...next, tiles };
}
/** A tile taken out and put where another one is. */
export function moveTile(l: Layout, id: string, to: number): Layout {
  const from = l.tiles.findIndex((t) => t.id === id);
  const at = Math.min(l.tiles.length - 1, Math.max(0, to));
  if (from < 0 || from === at) return l;
  const tiles = [...l.tiles];
  tiles.splice(at, 0, ...tiles.splice(from, 1));
  return { v: 1, tiles };
}
/** The tiles that show one subnet. */
export const isOne = (kind: TileKind): boolean => kind === "chart" || kind === "stats" || kind === "holders";
/** A subnet tapped in a list: every tile of one subnet that is not pinned goes to it, and the trades that follow it.
 * TAO (0) has a chart and nothing else: the rest stays on the subnet it had. */
export const lookAt = (l: Layout, n: number): Layout => ({
  v: 1,
  tiles: l.tiles.map((t) => {
    if (n === 0 && t.kind !== "chart") return t;
    return isOne(t.kind) ? (t.pin ? t : { ...t, n }) : t.go ? { ...t, n } : t;
  }),
});
