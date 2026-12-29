// The members' terminal (joinswarm.ai/terminal; Jesus, Dec 28, 2026: "It would be cool if you could build a modular
// terminal section in the paid part where people can add and organize the different subnets, metrics they're looking at or
// for"): the kinds of tiles, the numbers a watchlist can show, a layout as it is kept in the member's own browser, and the
// sums behind the TAO tiles. Pure; the screen is app/(swarm)/swarm/terminal, the readings sources-terminal.ts.
import { parseInds, type IndKey } from "./chartTools.ts";
import type { Verdict } from "./holdScore.ts";
import type { Since, SinceTao } from "./pastChart.ts";
import type { SubCandle } from "./subnetCandles.ts";
import type { Tone } from "./subnetFacts.ts";
import { SIZES, type SizeKey } from "./tape.ts";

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
export type ChartData = { n: number; at: number; ranges: ChartRange[]; usd: Record<string, SubCandle[] | null>; tao: Record<string, SubCandle[] | null> | null; /** The closes before each range (subnetCandles.ts closesBefore). */ lead?: { usd: Record<string, number[]>; tao: Record<string, number[]> }; opens: { usd: Record<string, number | null>; tao: Record<string, number | null> }; /** What joins these candles to the older ones a browser fetches when it goes back (pastChart.ts). */ since?: Since; sinceTao?: SinceTao };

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
  { key: "score", label: "Trade or hold score", short: "Score", kind: "score" },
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

/** A row's change over one of BACKS, at the price now, in the chosen unit. */
export function changeOf(r: Pick<TermRow, "hour" | "was">, back: Back, live: Live, view: Pick<TermView, "at" | "taoHour">): number | null {
  let was: number | null = null;
  if (back === "h1") {
    // a reading that did not come through left every subnet's hour blank for ten minutes: the one next to it stands in
    const s = hourStep(view.at, live.at);
    const i = s === null ? undefined : [s, s + 1, s - 1].find((x) => r.hour[x] && (live.unit === "tao" || view.taoHour[x]));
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

export type TileKind = "chart" | "list" | "stats" | "holders" | "tape" | "feed" | "trending" | "fresh" | "movers" | "moves" | "whales" | "teams" | "wallet" | "alerts" | "news" | "trend" | "months" | "season";
/** A tile's size: columns out of 12, and rows. `min`: the least it still reads well at. */
export type Spec = { name: string; line: string; w: number; h: number; minW: number; minH: number };
export const TILES: Readonly<Record<TileKind, Spec>> = {
  chart: { name: "Price chart", line: "Candlesticks for TAO or any subnet", w: 7, h: 5, minW: 4, minH: 4 },
  list: { name: "Watchlist", line: "The subnets and wallets you star", w: 5, h: 5, minW: 3, minH: 3 },
  stats: { name: "One subnet", line: "Its key numbers in color", w: 4, h: 5, minW: 3, minH: 3 },
  holders: { name: "Biggest wallets", line: "Who owns the subnet you tap", w: 4, h: 5, minW: 3, minH: 3 },
  tape: { name: "Live trades", line: "Every trade as its block arrives", w: 4, h: 5, minW: 3, minH: 3 },
  feed: { name: "Activity", line: "Trades, moves and new subnets together", w: 4, h: 6, minW: 3, minH: 3 },
  trending: { name: "Trending", line: "Moves over 5%, the newest on top", w: 4, h: 6, minW: 3, minH: 3 },
  fresh: { name: "New subnets", line: "The last ones registered", w: 4, h: 6, minW: 3, minH: 3 },
  movers: { name: "Movers", line: "The biggest gains and falls", w: 4, h: 5, minW: 3, minH: 3 },
  moves: { name: "Whale moves", line: "Every move over $100,000", w: 5, h: 5, minW: 4, minH: 3 },
  whales: { name: "Biggest whales", line: "What each one holds and does", w: 6, h: 5, minW: 4, minH: 3 },
  teams: { name: "Team wallets", line: "Which teams moved tokens out", w: 4, h: 5, minW: 3, minH: 3 },
  wallet: { name: "Portfolio", line: "What you hold and what it made", w: 5, h: 8, minW: 3, minH: 3 },
  alerts: { name: "Alerts", line: "Big moves in what you hold", w: 4, h: 5, minW: 3, minH: 3 },
  news: { name: "News", line: "Announcements, posts and the big trades", w: 4, h: 6, minW: 3, minH: 3 },
  trend: { name: "TAO trend", line: "Above or below its 20-week band", w: 4, h: 4, minW: 3, minH: 3 },
  months: { name: "TAO by month", line: "What it gained or lost each month", w: 6, h: 4, minW: 5, minH: 3 },
  season: { name: "Subnet season", line: "How many subnets beat TAO", w: 4, h: 3, minW: 3, minH: 2 },
};
export const KINDS = Object.keys(TILES) as TileKind[];
/** What a tile's tab says on a phone, where one tile shows at a time. */
export const TABS: Readonly<Record<TileKind, string>> = {
  chart: "Chart", list: "Watchlist", stats: "Numbers", holders: "Wallets", tape: "Trades", feed: "Activity", trending: "Trending", fresh: "New",
  movers: "Movers", moves: "Moves", whales: "Whales", teams: "Teams", wallet: "Portfolio", alerts: "Alerts", news: "News", trend: "TAO trend", months: "Months", season: "Season",
};
export const COLUMNS = 12;
export const MAX_H = 10;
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
  /** One subnet's numbers, turned to its biggest wallets; the watchlist, turned to the starred wallets. */
  tab?: "holders" | "wallets";
  /** The smallest trade a subnet's own trades show; left out: the first of SIZES (tape.ts). */
  min?: SizeKey;
  /** What a list leaves out (keeps below). */
  cut?: Cut;
  /** A watchlist that opens on every subnet, not on the ones the member starred. */
  all?: boolean;
  /** The subnets picked for one list, until Dec 29, 2026: they become stars (_components/store.ts ownToStars). */
  ns?: number[];
  /** A watchlist's numbers, and its order. */
  cols?: ColKey[];
  sort?: ColKey;
  up?: true;
  back?: Back;
  /** The wallet of one tile, until Dec 29, 2026: it joins the member's portfolio (_components/store.ts ownToBags). */
  addr?: string;
  /** How far back a chart or the portfolio goes, and what is drawn over it (chartTools.ts INDICATORS). */
  range?: string;
  ind?: IndKey[];
};
export type Layout = { v: 1; tiles: TileState[] };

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
    const cols = Array.isArray(x.cols) ? [...new Set(x.cols.filter((c): c is ColKey => COL_KEYS.has(c as string)))] : [];
    const ind = kind === "chart" ? parseInds(x.ind) : [];
    const ns = Array.isArray(x.ns) ? [...new Set(x.ns.filter((n): n is number => isNet(n) && n > 0))].slice(0, 200) : [];
    return [{
      id,
      kind,
      w: between(x.w, spec.minW, COLUMNS, spec.w),
      h: between(x.h, spec.minH, MAX_H, spec.h),
      ...(isNet(x.n) ? { n: x.n } : {}),
      ...(x.pin === true ? { pin: true as const } : {}),
      ...(x.go === true ? { go: true as const } : {}),
      ...(kind === "news" && x.stars === true ? { stars: true as const } : {}),
      ...(kind === "stats" && x.tab === "holders" ? { tab: "holders" as const } : kind === "list" && x.tab === "wallets" ? { tab: "wallets" as const } : {}),
      ...(kind === "tape" && SIZES.slice(1).some((s) => s.key === x.min) ? { min: x.min as SizeKey } : {}),
      ...(cut ? { cut } : {}),
      ...(kind === "list" && typeof x.all === "boolean" ? { all: x.all } : {}),
      ...(ns.length ? { ns } : {}),
      ...(cols.length ? { cols } : {}),
      ...(COL_KEYS.has(x.sort as string) ? { sort: x.sort as ColKey } : {}),
      ...(x.up === true ? { up: true as const } : {}),
      ...(BACKS.some((b) => b.key === x.back) ? { back: x.back as Back } : {}),
      ...(typeof x.addr === "string" && /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(x.addr) ? { addr: x.addr } : {}),
      ...(typeof x.range === "string" && /^(1d|7d|30d|90d|1y|all)$/.test(x.range) ? { range: x.range } : {}),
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
/** The screens a member starts with: each one is theirs to change, and is kept as they leave it. */
export const SCREENS = [
  { key: "trader", label: "Trader" },
  { key: "radar", label: "Radar" },
  { key: "whales", label: "Whales" },
  { key: "holder", label: "Long term", short: "Long" },
  { key: "portfolio", label: "Portfolio" },
] as const;
export type ScreenKey = (typeof SCREENS)[number]["key"];
/** Each fills one computer screen (Jesus, Dec 29, 2026: "ways to optimize the site so people can get the information they
 * need on one screen for the terminal"): ten rows with no hole, and the grid makes the rows as tall as the window allows. */
export const FIT = 10;
export const STARTS: Readonly<Record<ScreenKey, Layout>> = {
  // one subnet in the middle, with its numbers and its own trades under its chart (Jesus, Dec 29, 2026: "a recent trades tab
  // for the subnet that's loaded", its owners "a holders tab on the left side"); what to look at on both sides
  // and the news where a tall watchlist was, that one small under it (Jesus, the same day: "for terminal I'd much rather a
  // news flow than watchlist tbh or make watchlist much smaller")
  trader: make([
    { kind: "news", w: 3, h: 7 },
    { kind: "chart", w: 6, h: 6, n: 64 },
    { kind: "trending", w: 3, h: 5 },
    { kind: "tape", w: 3, h: 5 },
    { kind: "stats", w: 3, h: 4, n: 64 },
    { kind: "tape", w: 3, h: 4, n: 64, go: true },
    { kind: "list", w: 3, h: 3, cols: ["price", "d1", "vol"] },
  ]),
  radar: make([
    { kind: "fresh", w: 4, h: 10 },
    { kind: "trending", w: 4, h: 10 },
    { kind: "feed", w: 4, h: 10 },
  ]),
  whales: make([
    { kind: "moves", w: 7, h: 5 },
    { kind: "tape", w: 5, h: 5 },
    { kind: "whales", w: 7, h: 5 },
    { kind: "teams", w: 5, h: 5 },
  ]),
  holder: make([
    { kind: "list", w: 6, h: 6, all: true, cols: ["score", "d90", "revenue", "inflation", "team"], sort: "score" },
    { kind: "stats", w: 3, h: 6, n: 64 },
    { kind: "wallet", w: 3, h: 6 },
    { kind: "trend", w: 3, h: 4 },
    { kind: "months", w: 6, h: 4 },
    { kind: "season", w: 3, h: 4 },
  ]),
  // what the member holds (Jesus, Dec 29, 2026: "My own should be portfolio"): the same wallets as their Portfolio page
  portfolio: make([
    { kind: "wallet", w: 5, h: 10 },
    { kind: "chart", w: 7, h: 6, n: 64 },
    { kind: "alerts", w: 4, h: 4 },
    { kind: "stats", w: 3, h: 4, n: 64 },
  ]),
};
/** The radar has what happens on the chain already: the teams' own posts are its fourth thing where there are any (Jesus,
 * Dec 29, 2026: "a consistent news feed of x news onto the terminal"; sources-news.ts newsOn). */
const NEWS: Partial<Record<ScreenKey, Layout>> = {
  radar: make([
    { kind: "fresh", w: 3, h: 10 },
    { kind: "trending", w: 3, h: 10 },
    { kind: "feed", w: 3, h: 10 },
    { kind: "news", w: 3, h: 10 },
  ]),
};
export const startOf = (key: ScreenKey, news: boolean): Layout => (news && NEWS[key]) || STARTS[key];
/** The screens as they once started: until Dec 29, 2026, when two of them were taller than any window, and for that day. A tap
 * on a subnet was enough to keep one, so a kept screen that still has these tiles at these sizes was never arranged by anybody. */
const BEFORE: Partial<Record<ScreenKey, Layout[]>> = {
  trader: [make([
    { kind: "chart", w: 7, h: 6, n: 64 },
    { kind: "list", w: 5, h: 6, cols: ["price", "h1", "d1", "vol"] },
    { kind: "tape", w: 4, h: 6 },
    { kind: "holders", w: 4, h: 6, n: 64 },
    { kind: "trending", w: 4, h: 6 },
  ]), make([
    { kind: "list", w: 3, h: 10, cols: ["price", "d1", "vol"] },
    { kind: "chart", w: 6, h: 6, n: 64 },
    { kind: "trending", w: 3, h: 5 },
    { kind: "tape", w: 3, h: 5 },
    { kind: "stats", w: 3, h: 4, n: 64 },
    { kind: "holders", w: 3, h: 4, n: 64 },
  ]), make([
    { kind: "list", w: 3, h: 10, cols: ["price", "d1", "vol"] },
    { kind: "chart", w: 6, h: 6, n: 64 },
    { kind: "trending", w: 3, h: 5 },
    { kind: "tape", w: 3, h: 5 },
    { kind: "stats", w: 3, h: 4, n: 64 },
    { kind: "tape", w: 3, h: 4, n: 64, go: true },
  ])],
  radar: [make([
    { kind: "fresh", w: 4, h: 9 },
    { kind: "trending", w: 4, h: 9 },
    { kind: "feed", w: 4, h: 9 },
  ])],
  whales: [make([
    { kind: "moves", w: 7, h: 6 },
    { kind: "tape", w: 5, h: 6 },
    { kind: "whales", w: 7, h: 6 },
    { kind: "teams", w: 5, h: 6 },
  ])],
  holder: [make([
    { kind: "list", w: 8, h: 6, cols: ["score", "d90", "revenue", "inflation", "team"], sort: "score" },
    { kind: "stats", w: 4, h: 6, n: 64 },
    { kind: "trend", w: 5, h: 5 },
    { kind: "months", w: 7, h: 5 },
    { kind: "season", w: 5, h: 4 },
    { kind: "wallet", w: 7, h: 4 },
  ])],
};
const shape = (l: Layout): string => l.tiles.map((t) => `${t.kind}${t.w}x${t.h}`).join();
/** A kept screen nobody arranged gets the new start, with everything that was chosen in it: the subnet, the range, the lines, the wallet. */
function renewed(key: ScreenKey, kept: Layout): Layout {
  const old = BEFORE[key]?.find((l) => shape(l) === shape(kept));
  return old ? carried(old, STARTS[key], kept) : kept;
}
function carried(old: Layout, next: Layout, kept: Layout): Layout {
  const n = kept.tiles.find((t) => t.kind === "chart")?.n;
  return {
    v: 1,
    tiles: next.tiles.map((t, at, all) => {
      // the second tile of a kind is the second there was, or new
      const nth = all.slice(0, at).filter((x) => x.kind === t.kind).length;
      const i = old.tiles.findIndex((x, j) => x.kind === t.kind && old.tiles.slice(0, j).filter((y) => y.kind === t.kind).length === nth);
      if (i < 0) return n && t.n !== undefined ? { ...t, n } : t;
      const was = old.tiles[i];
      const own = Object.entries(kept.tiles[i]).filter(([k, v]) => !["id", "kind", "w", "h"].includes(k) && JSON.stringify(v) !== JSON.stringify(was[k as keyof TileState]));
      return { ...t, ...Object.fromEntries(own) };
    }),
  };
}
/** What is kept in the browser: the screen that is open, and every screen that was changed. */
export type Saved = { v: 1; on: ScreenKey; screens: Partial<Record<ScreenKey, Layout>>; /** The kept screens have had the news offered (withNews). */ news?: true };
export const FRESH: Saved = { v: 1, on: "trader", screens: {} };
export function parseSaved(text: string | null): Saved {
  try {
    const raw = JSON.parse(text ?? "null") as { v?: unknown; on?: unknown; news?: unknown; screens?: Record<string, unknown> } | null;
    if (raw?.v !== 1) return FRESH;
    const screens: Saved["screens"] = {};
    for (const { key } of SCREENS) {
      const l = parseLayout(raw.screens?.[key]);
      if (!l) continue;
      const now = renewed(key, l);
      // the long term list is every subnet by its score; one kept before a list could say so still is
      screens[key] = key === "holder" ? { v: 1, tiles: now.tiles.map((t) => (t.kind === "list" && t.all === undefined && !t.ns ? { ...t, all: true } : t)) } : now;
    }
    // the portfolio was an empty screen called "My own" until Dec 29, 2026: what a member put there stands under it
    const own = parseLayout(raw.screens?.own)?.tiles.filter((t) => t.kind !== "wallet" || t.addr) ?? [];
    if (own.length && !screens.portfolio) screens.portfolio = parseLayout({ v: 1, tiles: [...STARTS.portfolio.tiles, ...own] })!;
    return { v: 1, on: raw.on === "own" ? "portfolio" : (SCREENS.find((x) => x.key === raw.on)?.key ?? "trader"), screens, ...(raw.news === true ? { news: true as const } : {}) };
  } catch {
    return FRESH;
  }
}

/** Once, when the teams' posts begin: a kept screen nobody arranged gets it, with everything that was chosen there. One that takes it off again is left alone. */
export function withNews(saved: Saved): Saved {
  if (saved.news) return saved;
  const screens = { ...saved.screens };
  for (const { key } of SCREENS) {
    const [kept, next] = [screens[key], NEWS[key]];
    if (kept && next && shape(kept) === shape(STARTS[key])) screens[key] = carried(STARTS[key], next, kept);
  }
  return { ...saved, screens, news: true };
}
/** A screen as it stands: the member's own, or its start. */
export const layoutOf = (saved: Saved, key: ScreenKey, news: boolean): Layout => saved.screens[key] ?? startOf(key, news);

// ---------- changing a layout

export const addTile = (l: Layout, kind: TileKind): Layout => {
  if (l.tiles.length >= MAX_TILES) return l;
  const { w, h } = TILES[kind];
  return { v: 1, tiles: [...l.tiles, { id: freeId(new Set(l.tiles.map((t) => t.id))), kind, w, h, ...(kind === "chart" ? { n: 0 } : kind === "stats" || kind === "holders" ? { n: 64 } : kind === "list" ? { all: false } : {}) }] };
};
export const dropTile = (l: Layout, id: string): Layout => ({ v: 1, tiles: l.tiles.filter((t) => t.id !== id) });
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
